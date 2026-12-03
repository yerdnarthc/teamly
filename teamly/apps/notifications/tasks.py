from celery import shared_task

from .expo_push import ExpoPushTransientError
from .services import (
    dispatch_due_deadline_reminders,
    dispatch_new_assignment_push_for_id,
)


@shared_task(
    bind=True,
    name="apps.notifications.tasks.dispatch_due_notifications",
    autoretry_for=(ExpoPushTransientError,),
    retry_backoff=True,
    retry_jitter=True,
    max_retries=3,
)
def dispatch_due_notifications(self) -> dict:
    """
    Periodic Celery Beat task: dispatches due unsent Deadline Reminders via
    Expo Push Service, records DEADLINE NotificationLog rows, and deactivates
    expired DevicePushToken records.
    """
    return dispatch_due_deadline_reminders()


@shared_task(
    bind=True,
    name="apps.notifications.tasks.dispatch_new_assignment_push",
    autoretry_for=(ExpoPushTransientError,),
    retry_backoff=True,
    retry_jitter=True,
    max_retries=3,
)
def dispatch_new_assignment_push(self, assignment_id: int) -> dict:
    """Dispatches a NEW_ASSIGNMENT Expo push alert for a Graph-synced assignment."""
    return dispatch_new_assignment_push_for_id(assignment_id)
