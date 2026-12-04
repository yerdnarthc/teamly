import datetime
import hashlib
import logging
import re
from dataclasses import dataclass
from typing import Any, Callable

from django.conf import settings
from django.db import transaction
from django.db.models import Case, IntegerField, Q, Value, When
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.module_loading import import_string

from apps.academic.models import AcademicTerm, Subject
from apps.ai_assistant.models import DeadlineHistory
from apps.assignments.models import Assignment, Attachment, Priority, Status
from apps.notifications.models import NotificationPreference
from apps.notifications.services import (
    record_new_assignment_notification,
    schedule_deadline_reminder,
)
from .models import AssignmentEvent, SyncCursor, SyncRun
from .notification_parser import parse_teams_notification

logger = logging.getLogger(__name__)

EVENT_CREATED = "ASSIGNMENT_CREATED"
EVENT_UPDATED = "ASSIGNMENT_UPDATED"
EVENT_DEADLINE_CHANGED = "DEADLINE_CHANGED"
EVENT_NOTIFICATION_CAPTURED = "NOTIFICATION_CAPTURED"
DEADLINE_SOURCE_GRAPH = "GRAPH"
DEADLINE_SOURCE_NOTIF = "NOTIF"

_NOTIF_TEAMS_ID_MARKER = Q(teams_id__startswith="notif:") | Q(teams_id__startswith="notif-")


@dataclass(frozen=True)
class NormalizedResource:
    label: str
    url_or_drive_id: str
    kind: str


@dataclass(frozen=True)
class SyncReport:
    """
    Structured, immutable summary of an assignment ingestion run.
    """
    created_count: int = 0
    updated_count: int = 0
    unchanged_count: int = 0
    events_emitted: int = 0
    errors: tuple[str, ...] = ()


@dataclass(frozen=True)
class NotificationIngestReport:
    status: str
    assignment_id: int
    subject_id: int
    subject_name: str
    title: str
    due_at: datetime.datetime | None
    intent: str
    event_kind: str | None = None
    deadline_changed: bool = False
    graph_authoritative: bool = False
    deduplicated: bool = False


def _extract_instructions(raw_instructions) -> str:
    """Extracts clean text content from instructions (string or Microsoft Graph dict)."""
    if isinstance(raw_instructions, dict):
        raw_instructions = raw_instructions.get("content", "")
    if not raw_instructions:
        return ""
    # Strip HTML tags if content is HTML-formatted
    cleaned = re.sub(r"<[^>]+>", "", str(raw_instructions)).strip()
    return cleaned or str(raw_instructions).strip()


def _parse_due_date(raw_due) -> datetime.datetime | None:
    """Parses an ISO format datetime string into a timezone-aware datetime."""
    if not raw_due:
        return None
    if isinstance(raw_due, datetime.datetime):
        dt = raw_due
    else:
        dt = parse_datetime(str(raw_due))
    if dt and timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return dt


def _find_notification_captured_assignment(user, subject, title: str):
    """
    ADR-0012 Graph-authoritative precedence: locate an existing notification-captured
    Assignment for `user` matching the same title (preferring the same subject, then
    a provisional notif-subj: Subject with the same class name) so live Graph ingestion
    can upgrade its External Source Data in-place without duplicating the record or
    hijacking manual student assignments.
    """
    cleaned_title = title.strip()
    if not cleaned_title:
        return None
    notif_marker = (
        _NOTIF_TEAMS_ID_MARKER
        | (Q(source=Assignment.Source.TEAMS) & (Q(teams_id__isnull=True) | Q(teams_id="")))
    )
    subject_filter = Q(subject=subject) | Q(subject__isnull=True)
    priority_cases = [When(subject=subject, then=Value(0))]
    subject_name = (subject.name or "").strip() if subject is not None else ""
    if subject_name:
        provisional_match = Q(
            subject__teams_group_id__startswith="notif-subj:",
            subject__name__iexact=subject_name,
        )
        subject_filter |= provisional_match
        priority_cases.append(When(provisional_match, then=Value(1)))
        default_priority = Value(2)
    else:
        default_priority = Value(1)

    return (
        Assignment.objects.filter(
            user=user,
            title__iexact=cleaned_title,
        )
        .filter(subject_filter)
        .filter(notif_marker)
        .annotate(
            subject_priority=Case(
                *priority_cases,
                default=default_priority,
                output_field=IntegerField(),
            )
        )
        .order_by("subject_priority", "id")
        .first()
    )


def normalize_graph_resource(raw_wrapper: dict[str, Any]) -> NormalizedResource | None:
    """
    Polymorphically extracts attachment metadata from a Microsoft Graph
    educationAssignmentResource payload (or unwrapped resource dict).
    """
    if not isinstance(raw_wrapper, dict):
        return None
    resource = (
        raw_wrapper.get("resource")
        if isinstance(raw_wrapper.get("resource"), dict)
        else raw_wrapper
    )
    odata_type = str(resource.get("@odata.type") or "").lower()

    if "linkresource" in odata_type:
        raw_url = resource.get("link") or resource.get("webUrl") or ""
    else:
        raw_url = (
            resource.get("fileUrl")
            or resource.get("link")
            or resource.get("webUrl")
            or ""
        )

    url = str(raw_url).strip()
    if not url:
        return None

    label = (
        str(resource.get("displayName") or raw_wrapper.get("displayName") or url)
        .strip()[:120]
        or url[:120]
    )
    lower_label = label.lower()

    if "linkresource" in odata_type:
        kind = Attachment.Kind.LINK
    elif "rubric" in lower_label:
        kind = Attachment.Kind.RUBRIC
    elif "template" in lower_label:
        kind = Attachment.Kind.TEMPLATE
    elif any(
        token in odata_type
        for token in ("file", "media", "word", "excel", "powerpoint")
    ) or any(
        token in lower_label
        for token in ("spec", "instruction", "guideline", "brief")
    ):
        kind = Attachment.Kind.SPEC
    else:
        kind = Attachment.Kind.LINK

    return NormalizedResource(
        label=label,
        url_or_drive_id=url,
        kind=kind,
    )


def _sync_teams_attachments(
    assignment: Assignment, raw_resources: list[dict] | None
) -> bool:
    """
    Idempotently upserts Teams-sourced Attachments (added_by=TEAMS) from Graph
    assignment resources while never touching student-added Attachments (added_by=USER).
    """
    if raw_resources is None:
        return False

    changed = False
    seen_urls: set[str] = set()
    prefetched = getattr(assignment, "_prefetched_objects_cache", {})
    existing_by_url: dict[str, Attachment] | None = None
    if "attachments" in prefetched:
        existing_by_url = {
            att.url_or_drive_id: att
            for att in assignment.attachments.all()
            if att.added_by == Attachment.AddedBy.TEAMS
        }

    for raw in raw_resources:
        normalized = normalize_graph_resource(raw)
        if normalized is None:
            continue
        if normalized.url_or_drive_id in seen_urls:
            continue
        seen_urls.add(normalized.url_or_drive_id)

        if existing_by_url is not None:
            existing = existing_by_url.get(normalized.url_or_drive_id)
        else:
            existing = Attachment.objects.filter(
                assignment=assignment,
                added_by=Attachment.AddedBy.TEAMS,
                url_or_drive_id=normalized.url_or_drive_id,
            ).first()
        if existing is None:
            created = Attachment.objects.create(
                assignment=assignment,
                label=normalized.label,
                url_or_drive_id=normalized.url_or_drive_id,
                kind=normalized.kind,
                added_by=Attachment.AddedBy.TEAMS,
            )
            if existing_by_url is not None:
                existing_by_url[normalized.url_or_drive_id] = created
            changed = True
        elif existing.label != normalized.label or existing.kind != normalized.kind:
            existing.label = normalized.label
            existing.kind = normalized.kind
            existing.save(update_fields=["label", "kind"])
            changed = True

    stale_qs = Attachment.objects.filter(
        assignment=assignment,
        added_by=Attachment.AddedBy.TEAMS,
    ).exclude(url_or_drive_id__in=seen_urls)
    deleted_count, _ = stale_qs.delete()
    if deleted_count:
        changed = True

    return changed


def _enqueue_stale_ai_reanalysis(assignment_ids: list[int]) -> None:
    """Dispatches async AI re-analysis for assignments whose synced content changed."""
    if not assignment_ids:
        return
    try:
        from apps.ai_assistant.tasks import generate_assignment_ai_summary

        for assignment_id in assignment_ids:
            generate_assignment_ai_summary.delay(assignment_id)
    except Exception:
        logger.warning(
            "Failed to enqueue AI re-analysis for assignment_ids=%s",
            assignment_ids,
            exc_info=True,
        )


def _invoke_post_ingestion_ai_hook(
    assignment_ids: list[int],
    *,
    hook: Callable[[list[int]], Any] | None = None,
) -> None:
    """
    Optional, non-blocking hook to enqueue downstream AI analysis for newly
    ingested assignments. Failures are logged and never break sync.
    """
    if not assignment_ids:
        return

    resolved = hook if hook is not None else getattr(settings, "SYNC_POST_INGESTION_AI_HOOK", None)
    if not resolved:
        return

    try:
        if isinstance(resolved, str):
            resolved = import_string(resolved)
        if callable(resolved):
            resolved(list(assignment_ids))
    except Exception:
        logger.warning(
            "Post-ingestion AI hook failed for assignment_ids=%s",
            assignment_ids,
            exc_info=True,
        )


def ingest_subject_assignments(
    user,
    subject,
    raw_assignments: list[dict],
    delta_token: str = "",
    now: datetime.datetime | None = None,
    *,
    record_sync_run: bool = True,
    resources_by_assignment: dict[str, list[dict]] | None = None,
    post_ingestion_hook: Callable[[list[int]], Any] | None = None,
) -> SyncReport:
    """
    Ingests external Microsoft Teams assignment payloads for an academic subject.
    
    Invariants enforced:
    1. Deduplication via `(user, teams_id)`.
    2. External source data is updated, but student-managed state (status, priority,
       personal notes, subtasks, tags) is strictly preserved.
    3. Deadline changes automatically re-align scheduled notification reminders.
    4. Updates SyncCursor and logs a completed SyncRun atomically.
    """
    if now is None:
        now = timezone.now()

    created_count = 0
    updated_count = 0
    unchanged_count = 0
    events_emitted = 0
    errors: list[str] = []
    created_assignment_ids: list[int] = []
    stale_ai_assignment_ids: list[int] = []

    # Ensure default status and priority exist
    default_status, _ = Status.objects.get_or_create(
        code="NOT_STARTED", defaults={"label": "Not Started"}
    )
    default_priority, _ = Priority.objects.get_or_create(
        code="MEDIUM", defaults={"rank": 2}
    )
    notif_pref, _ = NotificationPreference.objects.get_or_create(user=user)
    incoming_teams_ids = [
        str(item.get("id")).strip()[:64]
        for item in raw_assignments
        if item.get("id") and str(item.get("id")).strip()
    ]
    existing_by_teams_id = {
        a.teams_id: a
        for a in Assignment.objects.filter(user=user, teams_id__in=incoming_teams_ids)
        .select_related("status", "user", "ai_summary")
        .prefetch_related("attachments")
    }

    with transaction.atomic():
        for item in raw_assignments:
            raw_teams_id = item.get("id")
            if not raw_teams_id or not str(raw_teams_id).strip():
                errors.append(f"Assignment item missing 'id': {item}")
                continue

            teams_id = str(raw_teams_id).strip()[:64]
            title = (
                str(item.get("displayName") or item.get("title") or "Untitled Assignment")
                .strip()[:200]
                or "Untitled Assignment"
            )
            instructions = _extract_instructions(item.get("instructions", ""))
            due_at = _parse_due_date(item.get("dueDateTime") or item.get("due_at"))
            teams_url = str(item.get("webUrl") or item.get("teams_url") or "").strip()

            assignment = existing_by_teams_id.get(teams_id)
            if assignment is None:
                assignment = _find_notification_captured_assignment(user, subject, title)

            if assignment is None:
                # 1. New Assignment detected
                assignment = Assignment.objects.create(
                    user=user,
                    subject=subject,
                    title=title,
                    instructions=instructions,
                    due_at=due_at,
                    source=Assignment.Source.TEAMS,
                    teams_id=teams_id,
                    teams_url=teams_url,
                    status=default_status,
                    priority=default_priority,
                )
                existing_by_teams_id[teams_id] = assignment
                created_count += 1

                AssignmentEvent.objects.create(
                    user=user,
                    assignment=assignment,
                    kind=EVENT_CREATED,
                )
                events_emitted += 1

                # Schedule initial deadline reminder and emit new-assignment notification
                schedule_deadline_reminder(assignment, pref=notif_pref)
                record_new_assignment_notification(
                    assignment, pref=notif_pref, dispatch_push=True
                )
                created_assignment_ids.append(assignment.id)
                raw_resources = (
                    resources_by_assignment.get(teams_id)
                    if resources_by_assignment is not None
                    else item.get("resources")
                )
                _sync_teams_attachments(assignment, raw_resources)

            else:
                # 2. Existing Assignment: reconcile external source data
                changed = False
                content_changed = False
                deadline_shifted = False
                previous_due = assignment.due_at

                if assignment.teams_id != teams_id:
                    assignment.teams_id = teams_id
                    changed = True

                if assignment.source != Assignment.Source.TEAMS:
                    assignment.source = Assignment.Source.TEAMS
                    changed = True

                if assignment.title != title:
                    assignment.title = title
                    changed = True
                    content_changed = True

                if assignment.instructions != instructions:
                    assignment.instructions = instructions
                    changed = True
                    content_changed = True

                if assignment.due_at != due_at:
                    assignment.due_at = due_at
                    changed = True
                    deadline_shifted = True

                if assignment.teams_url != teams_url:
                    assignment.teams_url = teams_url
                    changed = True

                if assignment.subject_id != subject.id:
                    assignment.subject = subject
                    changed = True

                raw_resources = (
                    resources_by_assignment.get(teams_id)
                    if resources_by_assignment is not None
                    else item.get("resources")
                )
                attachments_changed = _sync_teams_attachments(
                    assignment, raw_resources
                )

                if changed or attachments_changed:
                    if changed:
                        # Note: status, priority, subtasks, notes, tags are UNTOUCHED
                        assignment.save(
                            update_fields=[
                                "teams_id",
                                "source",
                                "title",
                                "instructions",
                                "due_at",
                                "teams_url",
                                "subject",
                                "updated_at",
                            ]
                        )
                    if content_changed:
                        from apps.ai_assistant.advisor import queue_reanalysis_if_stale

                        if queue_reanalysis_if_stale(assignment):
                            stale_ai_assignment_ids.append(assignment.id)
                    updated_count += 1

                    if deadline_shifted:
                        DeadlineHistory.objects.create(
                            assignment=assignment,
                            old_due=previous_due,
                            new_due=due_at,
                            source=DEADLINE_SOURCE_GRAPH,
                        )
                        AssignmentEvent.objects.create(
                            user=user,
                            assignment=assignment,
                            kind=EVENT_DEADLINE_CHANGED,
                        )
                        schedule_deadline_reminder(assignment, pref=notif_pref)
                    else:
                        AssignmentEvent.objects.create(
                            user=user,
                            assignment=assignment,
                            kind=EVENT_UPDATED,
                        )
                    events_emitted += 1
                else:
                    unchanged_count += 1

        # 3. Update SyncCursor for subject
        cursor, _ = SyncCursor.objects.get_or_create(subject=subject)
        cursor.last_ok_at = now
        if delta_token:
            cursor.delta_link_ref = delta_token
        cursor.last_error = ""
        cursor.save()

        # 4. Record SyncRun (optional when orchestrated across multiple subjects)
        if record_sync_run:
            SyncRun.objects.create(
                user=user,
                started_at=now,
                finished_at=now,
                new_count=created_count,
                updated_count=updated_count,
                result=SyncRun.Result.SUCCESS,
            )

        if stale_ai_assignment_ids:
            queued_ids = list(stale_ai_assignment_ids)
            transaction.on_commit(lambda ids=queued_ids: _enqueue_stale_ai_reanalysis(ids))

    _invoke_post_ingestion_ai_hook(created_assignment_ids, hook=post_ingestion_hook)

    return SyncReport(
        created_count=created_count,
        updated_count=updated_count,
        unchanged_count=unchanged_count,
        events_emitted=events_emitted,
        errors=tuple(errors),
    )


def resolve_active_academic_term(now: datetime.datetime) -> AcademicTerm:
    active_term = (
        AcademicTerm.objects.filter(is_active=True)
        .order_by("-starts_on", "-id")
        .first()
    )
    if active_term is not None:
        return active_term

    default_term, _ = AcademicTerm.objects.get_or_create(
        name=f"Default Term {now.year}",
        defaults={
            "starts_on": datetime.date(now.year, 1, 1),
            "ends_on": datetime.date(now.year, 12, 31),
            "is_active": True,
        },
    )
    return default_term


def _normalized_digest(prefix: str, *parts: str, length: int = 40) -> str:
    joined = "|".join(re.sub(r"\s+", " ", part.strip().lower()) for part in parts)
    digest = hashlib.sha256(joined.encode("utf-8")).hexdigest()[:length]
    return f"{prefix}{digest}"


def _resolve_or_create_notification_subject(
    user, subject_name: str, *, now: datetime.datetime
) -> Subject:
    existing = (
        Subject.objects.filter(user=user, name__iexact=subject_name)
        .order_by("id")
        .first()
    )
    if existing is not None:
        return existing

    term = resolve_active_academic_term(now)
    teams_group_id = _normalized_digest("notif-subj:", subject_name, length=32)
    subject, _ = Subject.objects.get_or_create(
        user=user,
        teams_group_id=teams_group_id,
        defaults={
            "name": subject_name[:120],
            "term": term,
        },
    )
    return subject


def _find_graph_authoritative_assignment(user, subject: Subject, title: str):
    return (
        Assignment.objects.filter(
            user=user,
            subject=subject,
            source=Assignment.Source.TEAMS,
            title__iexact=title.strip(),
        )
        .exclude(teams_id__isnull=True)
        .exclude(teams_id="")
        .exclude(_NOTIF_TEAMS_ID_MARKER)
        .order_by("id")
        .first()
    )


def ingest_teams_notification(
    user,
    *,
    title: str,
    body: str,
    posted_at: datetime.datetime,
    sub_text: str = "",
    channel_id: str = "",
    package_name: str = "",
    now: datetime.datetime | None = None,
    post_ingestion_hook: Callable[[list[int]], Any] | None = None,
) -> NotificationIngestReport:
    """
    Parses and idempotently ingests a captured Android Microsoft Teams assignment
    notification for `user` with strict Graph-authoritative precedence (ADR-0012).
    """
    parsed = parse_teams_notification(
        title=title,
        body=body,
        posted_at=posted_at,
        sub_text=sub_text,
        channel_id=channel_id,
        package_name=package_name,
    )
    current_now = now or timezone.now()
    notif_teams_id = _normalized_digest(
        "notif:", parsed.subject_name, parsed.assignment_title, length=40
    )

    created_assignment_ids: list[int] = []
    report: NotificationIngestReport

    with transaction.atomic():
        subject = _resolve_or_create_notification_subject(
            user, parsed.subject_name, now=current_now
        )

        graph_asg = _find_graph_authoritative_assignment(
            user, subject, parsed.assignment_title
        )
        if graph_asg is not None:
            return NotificationIngestReport(
                status="ignored_graph_precedence",
                assignment_id=graph_asg.id,
                subject_id=subject.id,
                subject_name=subject.name,
                title=graph_asg.title,
                due_at=graph_asg.due_at,
                intent=parsed.intent,
                event_kind=None,
                deadline_changed=False,
                graph_authoritative=True,
                deduplicated=False,
            )

        assignment = Assignment.objects.filter(
            user=user, teams_id=notif_teams_id
        ).first()
        if assignment is None:
            assignment = _find_notification_captured_assignment(
                user, subject, parsed.assignment_title
            )

        if assignment is None:
            default_status, _ = Status.objects.get_or_create(
                code="NOT_STARTED", defaults={"label": "Not Started"}
            )
            default_priority, _ = Priority.objects.get_or_create(
                code="MEDIUM", defaults={"rank": 2}
            )
            assignment = Assignment.objects.create(
                user=user,
                subject=subject,
                title=parsed.assignment_title,
                instructions=parsed.preview_text,
                due_at=parsed.due_at,
                source=Assignment.Source.TEAMS,
                teams_id=notif_teams_id,
                teams_url="",
                status=default_status,
                priority=default_priority,
            )
            AssignmentEvent.objects.create(
                user=user,
                assignment=assignment,
                kind=EVENT_NOTIFICATION_CAPTURED,
            )
            schedule_deadline_reminder(assignment)
            record_new_assignment_notification(assignment)
            created_assignment_ids.append(assignment.id)
            report = NotificationIngestReport(
                status="created",
                assignment_id=assignment.id,
                subject_id=subject.id,
                subject_name=subject.name,
                title=assignment.title,
                due_at=assignment.due_at,
                intent=parsed.intent,
                event_kind=EVENT_NOTIFICATION_CAPTURED,
                deadline_changed=False,
                graph_authoritative=False,
                deduplicated=False,
            )
        elif parsed.due_at is not None and assignment.due_at != parsed.due_at:
            previous_due = assignment.due_at
            assignment.due_at = parsed.due_at
            update_fields = ["due_at", "updated_at"]
            if parsed.preview_text and assignment.instructions != parsed.preview_text:
                assignment.instructions = parsed.preview_text
                update_fields.append("instructions")
            assignment.save(update_fields=update_fields)

            DeadlineHistory.objects.create(
                assignment=assignment,
                old_due=previous_due,
                new_due=parsed.due_at,
                source=DEADLINE_SOURCE_NOTIF,
            )
            AssignmentEvent.objects.create(
                user=user,
                assignment=assignment,
                kind=EVENT_DEADLINE_CHANGED,
            )
            schedule_deadline_reminder(assignment)
            report = NotificationIngestReport(
                status="updated",
                assignment_id=assignment.id,
                subject_id=subject.id,
                subject_name=subject.name,
                title=assignment.title,
                due_at=assignment.due_at,
                intent=parsed.intent,
                event_kind=EVENT_DEADLINE_CHANGED,
                deadline_changed=True,
                graph_authoritative=False,
                deduplicated=False,
            )
        else:
            report = NotificationIngestReport(
                status="deduplicated",
                assignment_id=assignment.id,
                subject_id=subject.id,
                subject_name=subject.name,
                title=assignment.title,
                due_at=assignment.due_at,
                intent=parsed.intent,
                event_kind=None,
                deadline_changed=False,
                graph_authoritative=False,
                deduplicated=True,
            )

    _invoke_post_ingestion_ai_hook(created_assignment_ids, hook=post_ingestion_hook)
    return report
