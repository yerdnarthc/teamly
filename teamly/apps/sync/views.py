from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render
from django.views.decorators.http import require_POST

from apps.academic.models import Subject
from .graph_client import (
    GraphApiError,
    MicrosoftAccountNotConnectedError,
    MicrosoftReconnectRequiredError,
)
from .microsoft_oauth import OAuthConfigurationError
from .models import AssignmentEvent, SyncCursor, SyncRun
from .services import sync_teams_for_user

# Sync slice: owns the sync status screen, runs, cursors and the feed.


@login_required
def sync_view(request):
    subjects = Subject.objects.filter(user=request.user).select_related("term")
    cursors = SyncCursor.objects.filter(subject__user=request.user).select_related("subject")
    cursor_map = {c.subject_id: c for c in cursors}

    runs = SyncRun.objects.filter(user=request.user).order_by("-started_at")[:10]
    events = (
        AssignmentEvent.objects.filter(user=request.user)
        .select_related("assignment")
        .order_by("-created_at")[:20]
    )

    # Attach cursor state to subjects for template display
    subjects_with_status = []
    for s in subjects:
        subjects_with_status.append(
            {
                "subject": s,
                "cursor": cursor_map.get(s.id),
            }
        )

    return render(
        request,
        "sync/sync.html",
        {
            "subjects_with_status": subjects_with_status,
            "runs": runs,
            "events": events,
        },
    )


@login_required
@require_POST
def sync_trigger_view(request):
    """
    Triggers a Microsoft Teams sync run via the shared live Graph sync service
    (or explicit TEAMS_DEMO_FALLBACK=True opt-in).
    """
    raw_subject_id = (request.POST.get("subject_id") or "").strip()
    subject_id = int(raw_subject_id) if raw_subject_id.isdigit() else None

    try:
        report = sync_teams_for_user(request.user, subject_id=subject_id)
    except (
        MicrosoftAccountNotConnectedError,
        MicrosoftReconnectRequiredError,
        OAuthConfigurationError,
        GraphApiError,
    ) as exc:
        messages.error(request, str(exc))
        return redirect("sync:sync")

    if report["result"] == SyncRun.Result.PARTIAL:
        messages.warning(request, report["message"])
    elif report["result"] == SyncRun.Result.FAILED:
        messages.error(request, report["message"])
    else:
        messages.success(request, report["message"])
    return redirect("sync:sync")

