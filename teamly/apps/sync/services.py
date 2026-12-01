import datetime

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_date

from apps.academic.models import AcademicTerm, Subject
from apps.accounts.models import MicrosoftAccount
from apps.assignments.querysets import serialize_assignment_brief
from .graph_client import (
    GraphApiError,
    GraphDeltaExpiredError,
    MicrosoftAccountNotConnectedError,
    MicrosoftGraphClient,
    MicrosoftReconnectRequiredError,
)
from .ingestion import ingest_subject_assignments
from .microsoft_oauth import HttpTransport, serialize_microsoft_account_status
from .models import AssignmentEvent, SyncCursor, SyncRun


def _resolve_academic_term(
    raw_term: dict | None, *, now: datetime.datetime
) -> AcademicTerm:
    if isinstance(raw_term, dict):
        term_name = str(raw_term.get("displayName") or "").strip()[:40]
        if term_name:
            starts_on = parse_date(str(raw_term.get("startDate") or "")) or now.date()
            ends_on = parse_date(str(raw_term.get("endDate") or "")) or (
                starts_on + datetime.timedelta(days=120)
            )
            term, _ = AcademicTerm.objects.get_or_create(
                name=term_name,
                defaults={
                    "starts_on": starts_on,
                    "ends_on": ends_on,
                    "is_active": True,
                },
            )
            return term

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


def _upsert_subject_from_graph(
    user, raw_class: dict, *, now: datetime.datetime
) -> Subject | None:
    class_id = str(raw_class.get("id") or "").strip()[:64]
    if not class_id:
        return None
    name = str(raw_class.get("displayName") or "Untitled Class").strip()[:120] or "Untitled Class"
    term = _resolve_academic_term(raw_class.get("term"), now=now)
    subject, _ = Subject.objects.update_or_create(
        user=user,
        teams_group_id=class_id,
        defaults={
            "name": name,
            "term": term,
        },
    )
    return subject


def sync_teams_for_user(
    user,
    *,
    subject_id: int | None = None,
    http_transport: HttpTransport | None = None,
    now: datetime.datetime | None = None,
) -> dict:
    """
    Shared live Microsoft Graph Education sync service for API and SSR triggers.
    Falls back to demo ingestion only when TEAMS_DEMO_FALLBACK=True is explicitly enabled.
    """
    current_now = now or timezone.now()
    account = MicrosoftAccount.objects.filter(user=user).first()
    if account is None:
        if getattr(settings, "TEAMS_DEMO_FALLBACK", False):
            return sync_demo_teams_for_user(user, subject_id=subject_id, now=current_now)
        raise MicrosoftAccountNotConnectedError(
            "No Microsoft account is connected. Connect your school Microsoft account before syncing."
        )

    if account.needs_reconnect:
        raise MicrosoftReconnectRequiredError(
            code="needs_reconnect",
            message="Your Microsoft account requires reconnection before syncing.",
        )

    client = MicrosoftGraphClient(
        account,
        http_transport=http_transport,
        now_fn=lambda: current_now,
    )

    if subject_id is None:
        try:
            raw_classes = client.list_enrolled_classes()
        except GraphApiError:
            SyncRun.objects.create(
                user=user,
                started_at=current_now,
                finished_at=timezone.now(),
                new_count=0,
                updated_count=0,
                result=SyncRun.Result.FAILED,
            )
            raise
        target_subjects = [
            subj
            for raw_cls in raw_classes
            for subj in [_upsert_subject_from_graph(user, raw_cls, now=current_now)]
            if subj is not None
        ]
    else:
        target_subjects = list(Subject.objects.filter(user=user, pk=subject_id))

    total_created = 0
    total_updated = 0
    total_unchanged = 0
    total_events = 0
    succeeded_count = 0
    failed_count = 0

    for subj in target_subjects:
        cursor = SyncCursor.objects.filter(subject=subj).first()
        delta_link = cursor.delta_link_ref if cursor else ""

        try:
            try:
                raw_assignments, new_delta_link = client.fetch_class_assignments_delta(
                    subj.teams_group_id, delta_link=delta_link
                )
            except GraphDeltaExpiredError:
                if cursor is not None and cursor.delta_link_ref:
                    cursor.delta_link_ref = ""
                    cursor.save(update_fields=["delta_link_ref"])
                raw_assignments, new_delta_link = client.fetch_class_assignments_delta(
                    subj.teams_group_id, delta_link=""
                )
        except MicrosoftReconnectRequiredError:
            SyncRun.objects.create(
                user=user,
                started_at=current_now,
                finished_at=timezone.now(),
                new_count=total_created,
                updated_count=total_updated,
                result=(
                    SyncRun.Result.PARTIAL
                    if succeeded_count > 0
                    else SyncRun.Result.FAILED
                ),
            )
            raise
        except GraphApiError as exc:
            err_cursor, _ = SyncCursor.objects.get_or_create(subject=subj)
            err_cursor.last_error = str(exc)[:1000]
            err_cursor.save(update_fields=["last_error"])
            failed_count += 1
            continue

        resources_by_assignment: dict[str, list[dict]] = {}
        for item in raw_assignments:
            asg_id = str(item.get("id") or "").strip()[:64]
            if not asg_id:
                continue
            if "resources" in item and isinstance(item["resources"], list):
                resources_by_assignment[asg_id] = item["resources"]
                continue
            try:
                resources_by_assignment[asg_id] = client.fetch_assignment_resources(
                    subj.teams_group_id, asg_id
                )
            except GraphApiError:
                # Preserve assignment sync even if a single assignment's resources call fails.
                pass

        report = ingest_subject_assignments(
            user=user,
            subject=subj,
            raw_assignments=raw_assignments,
            delta_token=new_delta_link,
            now=current_now,
            record_sync_run=False,
            resources_by_assignment=resources_by_assignment,
        )
        total_created += report.created_count
        total_updated += report.updated_count
        total_unchanged += report.unchanged_count
        total_events += report.events_emitted
        succeeded_count += 1

    if failed_count == 0:
        result = SyncRun.Result.SUCCESS
    elif succeeded_count > 0:
        result = SyncRun.Result.PARTIAL
    else:
        result = SyncRun.Result.FAILED

    SyncRun.objects.create(
        user=user,
        started_at=current_now,
        finished_at=timezone.now(),
        new_count=total_created,
        updated_count=total_updated,
        result=result,
    )

    if failed_count > 0:
        message = (
            f"Synced {succeeded_count}/{len(target_subjects)} class(es) "
            f"({failed_count} failed): {total_created} new, "
            f"{total_updated} updated, {total_unchanged} up-to-date."
        )
    else:
        message = (
            f"Synced {len(target_subjects)} class(es): {total_created} new, "
            f"{total_updated} updated, {total_unchanged} up-to-date."
        )

    return {
        "created_count": total_created,
        "updated_count": total_updated,
        "unchanged_count": total_unchanged,
        "events_emitted": total_events,
        "result": result,
        "message": message,
    }


def sync_demo_teams_for_user(
    user,
    *,
    subject_id: int | None = None,
    now: datetime.datetime | None = None,
) -> dict:
    """
    Runs demo Microsoft Teams assignment ingestion across subjects owned by `user`
    and returns aggregated counts plus a human-readable summary message.
    """
    current_now = now or timezone.now()
    subjects = Subject.objects.filter(user=user)
    if subject_id is not None:
        subjects = subjects.filter(pk=subject_id)

    total_created = 0
    total_updated = 0
    total_unchanged = 0
    total_events = 0

    stable_due = (current_now + datetime.timedelta(days=7)).replace(
        minute=0, second=0, microsecond=0
    )

    for subj in subjects:
        sample_payload = [
            {
                "id": f"teams-{subj.teams_group_id}-milestone",
                "displayName": f"{subj.name} — Core Milestone Requirement",
                "instructions": {"content": f"Complete milestone tasks for {subj.name}."},
                "dueDateTime": stable_due.isoformat(),
                "webUrl": f"https://teams.microsoft.com/l/assignment/{subj.teams_group_id}",
            }
        ]
        report = ingest_subject_assignments(
            user=user,
            subject=subj,
            raw_assignments=sample_payload,
            delta_token=f"delta-{subj.teams_group_id}-{int(current_now.timestamp())}",
            now=current_now,
            record_sync_run=False,
        )
        total_created += report.created_count
        total_updated += report.updated_count
        total_unchanged += report.unchanged_count
        total_events += report.events_emitted

    SyncRun.objects.create(
        user=user,
        started_at=current_now,
        finished_at=timezone.now(),
        new_count=total_created,
        updated_count=total_updated,
        result=SyncRun.Result.SUCCESS,
    )

    message = (
        f"Synced {subjects.count()} class(es): {total_created} new, "
        f"{total_updated} updated, {total_unchanged} up-to-date."
    )
    return {
        "created_count": total_created,
        "updated_count": total_updated,
        "unchanged_count": total_unchanged,
        "events_emitted": total_events,
        "result": SyncRun.Result.SUCCESS,
        "message": message,
    }


def get_sync_diagnostics(user) -> dict:
    """
    Returns sync diagnostics for `user`: subject delta cursors,
    recent SyncRuns, and chronological AssignmentEvents.
    """
    subjects = Subject.objects.filter(user=user).order_by("name")
    cursor_map = {
        c.subject_id: c
        for c in SyncCursor.objects.filter(subject__user=user).select_related("subject")
    }

    cursors = [
        {
            "subject_id": subj.id,
            "subject_name": subj.name,
            "subject_color": subj.color,
            "last_ok_at": cursor.last_ok_at if cursor else None,
            "last_error": cursor.last_error if cursor else "",
            "has_delta_token": bool(cursor and cursor.delta_link_ref),
        }
        for subj in subjects
        for cursor in [cursor_map.get(subj.id)]
    ]

    runs_qs = SyncRun.objects.filter(user=user).order_by("-started_at")
    total_runs = runs_qs.count()
    runs = [
        {
            "id": run.id,
            "started_at": run.started_at,
            "finished_at": run.finished_at,
            "new_count": run.new_count,
            "updated_count": run.updated_count,
            "result": run.result,
        }
        for run in runs_qs[:15]
    ]

    events_qs = (
        AssignmentEvent.objects.filter(user=user)
        .select_related("assignment", "assignment__subject")
        .order_by("-created_at")
    )
    total_events = events_qs.count()
    events = [
        {
            "id": evt.id,
            "kind": evt.kind,
            "created_at": evt.created_at,
            "assignment": serialize_assignment_brief(evt.assignment, include_due_at=False),
        }
        for evt in events_qs[:30]
    ]

    ms_account = MicrosoftAccount.objects.filter(user=user).first()

    return {
        "summary": {
            "total_runs": total_runs,
            "total_events": total_events,
            "last_sync_at": runs[0]["started_at"] if runs else None,
        },
        "microsoft_account": serialize_microsoft_account_status(ms_account),
        "cursors": cursors,
        "runs": runs,
        "events": events,
    }
