from django.conf import settings
from django.http import HttpResponse
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .demo_sandbox import (
    SandboxMutationError,
    get_sandbox_status_for_user,
    mutate_sandbox_for_user,
    render_demo_resource_html,
    resolve_demo_resource,
)
from .graph_client import (
    GraphApiError,
    MicrosoftAccountNotConnectedError,
    MicrosoftReconnectRequiredError,
)
from .ingestion import ingest_teams_notification
from .microsoft_oauth import (
    MicrosoftAccountConflictError,
    OAuthConfigurationError,
    OAuthExchangeError,
    OAuthStateError,
    complete_microsoft_oauth_callback,
    create_microsoft_auth_url,
    disconnect_microsoft_account,
    serialize_microsoft_account_status,
)
from .notification_parser import NotificationParseError
from .serializers import DemoSandboxMutateSerializer, NotificationIngestSerializer
from .services import get_sync_diagnostics, sync_teams_for_user


class SyncTeamsApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        """
        Deep Service Seam: Ingests external Microsoft Teams assignments for all enrolled subjects
        and returns a structured SyncReport.
        """
        try:
            demo_base_url = request.build_absolute_uri("/").rstrip("/")
            report = sync_teams_for_user(request.user, demo_base_url=demo_base_url)
        except MicrosoftAccountNotConnectedError as exc:
            return Response(
                {"error_code": "microsoft_not_connected", "detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except MicrosoftReconnectRequiredError as exc:
            # Never return 401 here: mobile apiClient treats 401 as Teamly JWT expiry.
            return Response(
                {
                    "error_code": "microsoft_reconnect_required",
                    "needs_reconnect": True,
                    "detail": exc.message,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except OAuthConfigurationError as exc:
            return Response(
                {"error_code": "oauth_not_configured", "detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except GraphApiError as exc:
            return Response(
                {"error_code": exc.code, "detail": exc.message},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response(report, status=status.HTTP_200_OK)


class SyncHistoryApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        """
        Returns sync diagnostics for the authenticated student:
        subject delta cursors, recent SyncRuns, and chronological AssignmentEvents.
        """
        diagnostics = get_sync_diagnostics(request.user)
        return Response(diagnostics, status=status.HTTP_200_OK)


class MicrosoftAuthUrlApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _handle(self, request, redirect_uri: str | None):
        try:
            payload = create_microsoft_auth_url(request.user, redirect_uri=redirect_uri)
        except OAuthConfigurationError as exc:
            return Response(
                {"error_code": "oauth_not_configured", "detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except OAuthStateError as exc:
            return Response(
                {"error_code": "invalid_redirect_uri", "detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(payload, status=status.HTTP_200_OK)

    def get(self, request):
        return self._handle(request, request.query_params.get("redirect_uri"))

    def post(self, request):
        return self._handle(request, request.data.get("redirect_uri"))


class MicrosoftCallbackApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        code = request.data.get("code", "")
        state = request.data.get("state", "")
        redirect_uri = request.data.get("redirect_uri")
        try:
            account = complete_microsoft_oauth_callback(
                request.user,
                code=code,
                state=state,
                redirect_uri=redirect_uri,
            )
        except OAuthConfigurationError as exc:
            return Response(
                {"error_code": "oauth_not_configured", "detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except OAuthStateError as exc:
            return Response(
                {"error_code": "invalid_state", "detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except OAuthExchangeError as exc:
            return Response(
                {"error_code": exc.code, "detail": exc.message},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except MicrosoftAccountConflictError as exc:
            return Response(
                {"error_code": "account_already_linked", "detail": str(exc)},
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            {"microsoft_account": serialize_microsoft_account_status(account)},
            status=status.HTTP_200_OK,
        )


class MicrosoftDisconnectApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        disconnected = disconnect_microsoft_account(request.user)
        return Response(
            {
                "disconnected": disconnected,
                "microsoft_account": serialize_microsoft_account_status(None),
            },
            status=status.HTTP_200_OK,
        )


class NotificationIngestApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = NotificationIngestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "error_code": "invalid_payload",
                    "detail": "Invalid notification payload.",
                    "errors": serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        try:
            report = ingest_teams_notification(
                request.user,
                title=data["title"],
                body=data["body"],
                posted_at=data["posted_at"],
                sub_text=data.get("sub_text") or "",
                channel_id=data.get("channel_id") or "",
                package_name=data.get("package_name") or "",
            )
        except NotificationParseError as exc:
            return Response(
                {"error_code": exc.code, "detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        http_status = (
            status.HTTP_201_CREATED
            if report.status == "created"
            else status.HTTP_200_OK
        )
        return Response(
            {
                "status": report.status,
                "assignment_id": report.assignment_id,
                "subject_id": report.subject_id,
                "subject_name": report.subject_name,
                "title": report.title,
                "due_at": report.due_at.isoformat() if report.due_at else None,
                "intent": report.intent,
                "event_kind": report.event_kind,
                "deadline_changed": report.deadline_changed,
                "graph_authoritative": report.graph_authoritative,
                "deduplicated": report.deduplicated,
            },
            status=http_status,
        )


def _demo_fallback_disabled_response() -> Response:
    return Response(
        {
            "error_code": "demo_fallback_disabled",
            "detail": "Offline Graph sandbox is disabled (TEAMS_DEMO_FALLBACK=False).",
        },
        status=status.HTTP_403_FORBIDDEN,
    )


class DemoSandboxStatusApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if not getattr(settings, "TEAMS_DEMO_FALLBACK", False):
            return _demo_fallback_disabled_response()
        return Response(
            get_sandbox_status_for_user(request.user),
            status=status.HTTP_200_OK,
        )


class DemoSandboxMutateApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if not getattr(settings, "TEAMS_DEMO_FALLBACK", False):
            return _demo_fallback_disabled_response()

        serializer = DemoSandboxMutateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "error_code": "invalid_payload",
                    "detail": "Invalid sandbox mutation payload.",
                    "errors": serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        try:
            result = mutate_sandbox_for_user(
                request.user,
                action=data["action"],
                seed=data.get("seed"),
            )
        except SandboxMutationError as exc:
            return Response(
                {"error_code": exc.code, "detail": exc.message},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(result, status=status.HTTP_200_OK)


class DemoSandboxResourceApiView(APIView):
    """Serve allowlisted HTML previews for offline Graph sandbox attachments."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request, slug: str):
        if not getattr(settings, "TEAMS_DEMO_FALLBACK", False):
            return _demo_fallback_disabled_response()
        resource = resolve_demo_resource(slug)
        if resource is None:
            return Response(
                {
                    "error_code": "demo_resource_not_found",
                    "detail": "Unknown demo resource.",
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        return HttpResponse(
            render_demo_resource_html(resource),
            content_type="text/html; charset=utf-8",
            status=status.HTTP_200_OK,
        )
