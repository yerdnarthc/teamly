import logging

from celery import shared_task
from django.contrib.auth import get_user_model

from apps.assignments.models import Assignment
from .advisor import analyze_assignment, queue_pending_assignments
from .models import AiSummary

logger = logging.getLogger(__name__)
_TRANSIENT_AI_ERRORS = (OSError, TimeoutError, ConnectionError)


@shared_task(
    bind=True,
    name="apps.ai_assistant.tasks.generate_assignment_ai_summary",
    autoretry_for=_TRANSIENT_AI_ERRORS,
    retry_backoff=True,
    retry_jitter=True,
    max_retries=3,
)
def generate_assignment_ai_summary(self, assignment_id: int, force: bool = False) -> dict:
    """
    Runs AI study breakdown generation for a single Assignment in the background,
    updating AiSummary lifecycle status (QUEUED -> ANALYZING -> COMPLETED | FAILED).
    """
    assignment = Assignment.objects.filter(id=assignment_id).first()
    if assignment is None:
        return {"status": "skipped", "reason": "missing_assignment", "assignment_id": assignment_id}

    AiSummary.objects.filter(assignment=assignment).update(
        status=AiSummary.AnalysisStatus.ANALYZING,
        error_message="",
    )

    try:
        summary = analyze_assignment(assignment, force=force)
    except Exception as exc:
        will_retry = isinstance(exc, _TRANSIENT_AI_ERRORS) and self.request.retries < self.max_retries
        if not will_retry:
            AiSummary.objects.update_or_create(
                assignment=assignment,
                defaults={
                    "status": AiSummary.AnalysisStatus.FAILED,
                    "error_message": f"{type(exc).__name__}: {exc}"[:300],
                },
            )
            logger.warning(
                "AI summary generation failed (assignment_id=%s, error_type=%s)",
                assignment_id,
                type(exc).__name__,
            )
        raise

    return {
        "status": summary.status,
        "assignment_id": assignment_id,
        "summary_id": summary.id,
        "model": summary.model,
    }


@shared_task(name="apps.ai_assistant.tasks.analyze_pending_assignments_task")
def analyze_pending_assignments_task(
    user_id: int, assignment_ids: list[int] | None = None
) -> dict:
    """Queues and dispatches AI breakdown tasks for all active unanalyzed assignments of a user."""
    if assignment_ids is None:
        User = get_user_model()
        user = User.objects.filter(id=user_id).first()
        if user is None:
            return {"status": "skipped", "reason": "missing_user", "user_id": user_id}
        target_ids = queue_pending_assignments(user)
    else:
        target_ids = list(assignment_ids)

    for assignment_id in target_ids:
        generate_assignment_ai_summary.delay(assignment_id)

    return {"status": "dispatched", "user_id": user_id, "queued_count": len(target_ids)}
