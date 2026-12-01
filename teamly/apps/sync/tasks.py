import logging

from celery import shared_task

from apps.accounts.models import MicrosoftAccount
from .graph_client import (
    GraphApiError,
    MicrosoftAccountNotConnectedError,
    MicrosoftReconnectRequiredError,
)
from .microsoft_oauth import OAuthConfigurationError
from .services import sync_teams_for_user

logger = logging.getLogger(__name__)


@shared_task(name="apps.sync.tasks.sync_student_teams_assignments")
def sync_student_teams_assignments(user_id: int) -> dict:
    """
    Syncs enrolled Microsoft Teams classes and incremental assignments for one student.
    Skips cleanly when the student is not connected or needs reconnection.
    """
    account = (
        MicrosoftAccount.objects.select_related("user")
        .filter(user_id=user_id)
        .first()
    )
    if account is None:
        return {"status": "skipped", "reason": "not_connected", "user_id": user_id}
    if account.needs_reconnect:
        return {"status": "skipped", "reason": "needs_reconnect", "user_id": user_id}

    try:
        report = sync_teams_for_user(account.user)
    except MicrosoftAccountNotConnectedError:
        return {"status": "skipped", "reason": "not_connected", "user_id": user_id}
    except MicrosoftReconnectRequiredError as exc:
        logger.warning(
            "Microsoft reconnect required during background sync (user_id=%s, code=%s)",
            user_id,
            exc.code,
        )
        return {
            "status": "needs_reconnect",
            "user_id": user_id,
            "error_code": exc.code,
            "detail": exc.message,
        }
    except (OAuthConfigurationError, GraphApiError) as exc:
        logger.warning(
            "Background Teams sync failed (user_id=%s): %s",
            user_id,
            exc,
        )
        return {"status": "failed", "user_id": user_id, "detail": str(exc)}

    return {"status": "synced", "user_id": user_id, **report}


@shared_task(name="apps.sync.tasks.dispatch_periodic_teams_sync")
def dispatch_periodic_teams_sync() -> dict:
    """
    Periodic Celery Beat dispatcher: fans out per-student Teams sync tasks across
    all active Connected Microsoft Accounts (needs_reconnect=False) with per-student
    error isolation.
    """
    user_ids = list(
        MicrosoftAccount.objects.filter(needs_reconnect=False)
        .values_list("user_id", flat=True)
        .order_by("user_id")
    )
    dispatched = 0
    failed = 0

    for user_id in user_ids:
        try:
            sync_student_teams_assignments.delay(user_id)
            dispatched += 1
        except Exception:
            failed += 1
            logger.exception(
                "Failed dispatching periodic Teams sync for user_id=%s", user_id
            )

    return {
        "dispatched_count": dispatched,
        "failed_count": failed,
        "user_ids": user_ids,
    }
