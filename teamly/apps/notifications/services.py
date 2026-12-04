import datetime
from django.db import IntegrityError, transaction
from django.utils import timezone

from .expo_push import send_expo_push_messages
from .models import DevicePushToken, NotificationLog, NotificationPreference, Reminder

NOTIFICATION_KIND_NEW_ASSIGNMENT = "NEW_ASSIGNMENT"
NOTIFICATION_KIND_DEADLINE = "DEADLINE"


def _enqueue_new_assignment_push(assignment_id: int) -> None:
    from .tasks import dispatch_new_assignment_push

    dispatch_new_assignment_push.delay(assignment_id)


def record_new_assignment_notification(
    assignment,
    *,
    pref: NotificationPreference | None = None,
    dispatch_push: bool = False,
) -> NotificationLog | None:
    """
    Records a NEW_ASSIGNMENT NotificationLog entry when the student has
    new_assignment notifications enabled; returns None otherwise.
    When `dispatch_push=True` (Graph Sync), schedules an Expo Push after commit.
    """
    if pref is None:
        pref, _ = NotificationPreference.objects.get_or_create(user=assignment.user)
    if not pref.new_assignment:
        return None
    log = NotificationLog.objects.create(
        user=assignment.user,
        assignment=assignment,
        kind=NOTIFICATION_KIND_NEW_ASSIGNMENT,
    )
    if dispatch_push:
        transaction.on_commit(
            lambda aid=assignment.id: _enqueue_new_assignment_push(aid)
        )
    return log


def schedule_deadline_reminder(
    assignment, *, pref: NotificationPreference | None = None
):
    """
    Schedules or removes a deadline reminder based on the student's notification preferences.
    If deadline_enabled is True, assignment.due_at is set, and the assignment is not COMPLETED,
    schedules a reminder at `due_at - lead_hours`. Otherwise removes any unsent reminder.
    Idempotent and concurrency-safe: ensures at most one unsent reminder per (user, assignment).
    """
    user = assignment.user
    if pref is None:
        pref, _ = NotificationPreference.objects.get_or_create(user=user)

    if (
        not pref.deadline_enabled
        or not assignment.due_at
        or assignment.status.code == "COMPLETED"
    ):
        Reminder.objects.filter(assignment=assignment, user=user, is_sent=False).delete()
        return None

    remind_at = assignment.due_at - datetime.timedelta(hours=pref.lead_hours)

    with transaction.atomic():
        existing = list(
            Reminder.objects.select_for_update()
            .filter(user=user, assignment=assignment, is_sent=False)
            .order_by("id")
        )
        if existing:
            reminder = existing[0]
            if len(existing) > 1:
                Reminder.objects.filter(
                    id__in=[r.id for r in existing[1:]]
                ).delete()
            reminder.remind_at = remind_at
            reminder.channel = Reminder.Channel.IN_APP
            reminder.save(update_fields=["remind_at", "channel"])
            return reminder

        try:
            with transaction.atomic():
                return Reminder.objects.create(
                    user=user,
                    assignment=assignment,
                    is_sent=False,
                    remind_at=remind_at,
                    channel=Reminder.Channel.IN_APP,
                )
        except IntegrityError:
            # Another concurrent worker inserted the unique unsent reminder first
            reminder = Reminder.objects.select_for_update().get(
                user=user,
                assignment=assignment,
                is_sent=False,
            )
            reminder.remind_at = remind_at
            reminder.channel = Reminder.Channel.IN_APP
            reminder.save(update_fields=["remind_at", "channel"])
            return reminder


def reschedule_user_reminders(user):
    """
    Re-evaluates all active assignments with deadlines for `user` after a preference change
    (e.g., toggling deadline_enabled or changing lead_hours) using bulk reconciliation.
    Serializes per user via NotificationPreference row lock to avoid concurrent races.
    """
    from apps.assignments.models import Assignment

    with transaction.atomic():
        pref, _ = NotificationPreference.objects.select_for_update().get_or_create(user=user)
        if not pref.deadline_enabled:
            Reminder.objects.filter(user=user, is_sent=False).delete()
            return

        delta = datetime.timedelta(hours=pref.lead_hours)
        eligible = {
            a.id: a.due_at
            for a in Assignment.objects.filter(user=user, due_at__isnull=False)
            .exclude(status__code="COMPLETED")
            .only("id", "due_at")
        }
        existing_list = list(
            Reminder.objects.select_for_update()
            .filter(user=user, is_sent=False)
            .order_by("id")
        )

        kept_by_assignment: dict[int, Reminder] = {}
        delete_ids: list[int] = []
        to_update: list[Reminder] = []

        for reminder in existing_list:
            aid = reminder.assignment_id
            if aid not in eligible or aid in kept_by_assignment:
                delete_ids.append(reminder.id)
                continue
            kept_by_assignment[aid] = reminder
            expected_remind_at = eligible[aid] - delta
            if (
                reminder.remind_at != expected_remind_at
                or reminder.channel != Reminder.Channel.IN_APP
            ):
                reminder.remind_at = expected_remind_at
                reminder.channel = Reminder.Channel.IN_APP
                to_update.append(reminder)

        current_now = timezone.now()
        missing_due_now_ids = [
            aid
            for aid, due_at in eligible.items()
            if aid not in kept_by_assignment and due_at - delta <= current_now
        ]
        already_sent_ids = (
            set(
                Reminder.objects.filter(
                    user=user, assignment_id__in=missing_due_now_ids, is_sent=True
                ).values_list("assignment_id", flat=True)
            )
            if missing_due_now_ids
            else set()
        )

        to_create = [
            Reminder(
                user=user,
                assignment_id=aid,
                is_sent=False,
                remind_at=due_at - delta,
                channel=Reminder.Channel.IN_APP,
            )
            for aid, due_at in eligible.items()
            if aid not in kept_by_assignment and aid not in already_sent_ids
        ]

        if delete_ids:
            Reminder.objects.filter(id__in=delete_ids).delete()
        if to_update:
            Reminder.objects.bulk_update(to_update, ["remind_at", "channel"])
        if to_create:
            Reminder.objects.bulk_create(to_create)


def get_notification_history(user) -> dict:
    """
    Returns scheduled upcoming reminders and historical notification delivery logs
    scoped to `user`.
    """
    from apps.assignments.querysets import serialize_assignment_brief

    pref, _ = NotificationPreference.objects.get_or_create(user=user)

    reminders_qs = (
        Reminder.objects.filter(user=user, is_sent=False)
        .select_related("assignment", "assignment__subject")
        .order_by("remind_at")
    )
    reminder_rows = list(reminders_qs[:30])
    pending_count = reminders_qs.count() if len(reminder_rows) == 30 else len(reminder_rows)
    reminders = [
        {
            "id": r.id,
            "remind_at": r.remind_at,
            "channel": r.channel,
            "is_sent": r.is_sent,
            "assignment": serialize_assignment_brief(r.assignment, include_due_at=True),
        }
        for r in reminder_rows
    ]

    logs_qs = (
        NotificationLog.objects.filter(user=user)
        .select_related("assignment", "assignment__subject")
        .order_by("-sent_at")
    )
    log_rows = list(logs_qs[:30])
    delivered_count = logs_qs.count() if len(log_rows) == 30 else len(log_rows)
    logs = [
        {
            "id": log.id,
            "kind": log.kind,
            "sent_at": log.sent_at,
            "assignment": serialize_assignment_brief(log.assignment, include_due_at=True),
        }
        for log in log_rows
    ]

    return {
        "summary": {
            "pending_count": pending_count,
            "delivered_count": delivered_count,
            "deadline_enabled": pref.deadline_enabled,
            "lead_hours": pref.lead_hours,
            "new_assignment": pref.new_assignment,
        },
        "reminders": reminders,
        "logs": logs,
    }


def dismiss_user_reminder(user, reminder_id: int) -> bool:
    """Deletes a reminder owned by `user`. Returns True if deleted, False if not found."""
    deleted_count, _ = Reminder.objects.filter(id=reminder_id, user=user).delete()
    return deleted_count > 0


def register_device_push_token(
    user, *, token: str, platform: str = DevicePushToken.Platform.ANDROID
) -> tuple[DevicePushToken, bool]:
    """
    Registers, reactivates, or reassigns an Expo push token to `user`.
    Uniqueness on `token` ensures shared devices transfer ownership cleanly.
    """
    return DevicePushToken.objects.update_or_create(
        token=token,
        defaults={
            "user": user,
            "platform": platform,
            "is_active": True,
            "last_seen_at": timezone.now(),
        },
    )


def deactivate_device_push_token(user, *, token: str) -> bool:
    """Deactivates `token` only when owned by `user`. Returns True if any row was updated."""
    updated = DevicePushToken.objects.filter(
        user=user, token=token, is_active=True
    ).update(is_active=False)
    return updated > 0


def _send_assignment_push(
    assignment, *, kind: str, title: str, body: str, transport=None
) -> int:
    tokens = list(
        DevicePushToken.objects.filter(
            user=assignment.user, is_active=True
        ).values_list("token", flat=True)
    )
    if not tokens:
        return 0

    messages = [
        {
            "to": token,
            "title": title,
            "body": body,
            "sound": "default",
            "channelId": "teamly-alerts",
            "priority": "high",
            "data": {"assignment_id": assignment.id, "kind": kind},
        }
        for token in tokens
    ]
    sent_count, invalid_tokens = send_expo_push_messages(
        messages, transport=transport
    )
    if invalid_tokens:
        DevicePushToken.objects.filter(
            token__in=invalid_tokens, is_active=True
        ).update(is_active=False)
    return sent_count


def dispatch_due_deadline_reminders(*, now=None, transport=None) -> dict:
    """
    Atomically evaluates due unsent Deadline Reminders, sends Expo push alerts to
    active devices, marks each reminder sent once, and writes DEADLINE logs.
    """
    current_now = now or timezone.now()
    candidate_ids = list(
        Reminder.objects.filter(is_sent=False, remind_at__lte=current_now)
        .exclude(assignment__status__code="COMPLETED")
        .order_by("remind_at", "id")
        .values_list("id", flat=True)
    )

    dispatched_count = 0
    skipped_count = 0

    for reminder_id in candidate_ids:
        with transaction.atomic():
            reminder = (
                Reminder.objects.select_for_update(
                    of=("self",), skip_locked=True
                )
                .select_related(
                    "assignment", "assignment__status", "assignment__subject", "user"
                )
                .filter(id=reminder_id, is_sent=False)
                .first()
            )
            if reminder is None or reminder.assignment.status.code == "COMPLETED":
                skipped_count += 1
                continue

            pref, _ = NotificationPreference.objects.get_or_create(user=reminder.user)
            if not pref.deadline_enabled:
                skipped_count += 1
                continue

            subject_name = (
                reminder.assignment.subject.name
                if reminder.assignment.subject
                else "Deadline Reminder"
            )
            _send_assignment_push(
                reminder.assignment,
                kind=NOTIFICATION_KIND_DEADLINE,
                title=f"Due Soon: {subject_name}",
                body=reminder.assignment.title,
                transport=transport,
            )
            reminder.is_sent = True
            reminder.save(update_fields=["is_sent"])
            NotificationLog.objects.create(
                user=reminder.user,
                assignment=reminder.assignment,
                kind=NOTIFICATION_KIND_DEADLINE,
            )
            dispatched_count += 1

    return {
        "dispatched_count": dispatched_count,
        "skipped_count": skipped_count,
    }


def dispatch_new_assignment_push_for_id(
    assignment_id: int, *, transport=None
) -> dict:
    """Sends a NEW_ASSIGNMENT Expo push for `assignment_id` if preference is enabled."""
    from apps.assignments.models import Assignment

    assignment = (
        Assignment.objects.select_related("subject", "user")
        .filter(id=assignment_id)
        .first()
    )
    if assignment is None:
        return {"status": "skipped", "reason": "missing_assignment"}

    pref, _ = NotificationPreference.objects.get_or_create(user=assignment.user)
    if not pref.new_assignment:
        return {"status": "skipped", "reason": "preference_disabled"}

    subject_name = (
        assignment.subject.name if assignment.subject else "New Assignment"
    )
    sent_count = _send_assignment_push(
        assignment,
        kind=NOTIFICATION_KIND_NEW_ASSIGNMENT,
        title=f"New Assignment: {subject_name}",
        body=assignment.title,
        transport=transport,
    )
    return {"status": "sent", "sent_count": sent_count, "assignment_id": assignment.id}
