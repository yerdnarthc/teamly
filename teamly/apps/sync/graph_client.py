import datetime
import urllib.parse
from typing import Any, Callable

from django.conf import settings
from django.utils import timezone

from apps.accounts.models import MicrosoftAccount
from apps.assignments.models import Attachment
from .microsoft_oauth import (
    HttpTransport,
    OAuthConfigurationError,
    OAuthExchangeError,
    _default_http_transport,
    decrypt_token,
    encrypt_token,
)

GRAPH_EDUCATION_CLASSES_URL = "https://graph.microsoft.com/v1.0/education/me/classes"
GRAPH_CLASS_ASSIGNMENTS_DELTA_URL = (
    "https://graph.microsoft.com/v1.0/education/classes/{class_id}/assignments/delta"
)
GRAPH_ASSIGNMENT_RESOURCES_URL = (
    "https://graph.microsoft.com/v1.0/education/classes/{class_id}/assignments/{assignment_id}/resources"
)
TOKEN_REFRESH_BUFFER_SECONDS = 120
UNRECOVERABLE_OAUTH_ERRORS = frozenset(
    {
        "invalid_grant",
        "interaction_required",
        "consent_required",
        "login_required",
        "unauthorized_client",
        "invalid_token",
    }
)


class MicrosoftAccountNotConnectedError(Exception):
    """Raised when live sync is requested without a linked MicrosoftAccount."""


class MicrosoftReconnectRequiredError(Exception):
    """Raised when a student's Microsoft OAuth session must be reconnected."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class GraphDeltaExpiredError(Exception):
    """Raised when Microsoft Graph returns 410 Gone for an expired deltaLink."""


class GraphApiError(Exception):
    """Raised when Microsoft Graph returns a non-recoverable HTTP error."""

    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _extract_graph_error(payload: dict[str, Any], default_message: str) -> tuple[str, str]:
    err = payload.get("error")
    if isinstance(err, dict):
        code = str(err.get("code") or "graph_error")
        message = str(err.get("message") or default_message)
        return code, message
    if isinstance(err, str) and err:
        return err, str(payload.get("error_description") or default_message)
    return "graph_error", default_message


def normalize_graph_resource(raw_wrapper: dict[str, Any]) -> dict[str, str] | None:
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

    return {
        "label": label,
        "url_or_drive_id": url,
        "kind": kind,
    }


class MicrosoftGraphClient:
    """
    Microsoft Graph v1.0 Education client with automatic encrypted token refresh
    and reconnect-required handling.
    """

    def __init__(
        self,
        account: MicrosoftAccount,
        *,
        http_transport: HttpTransport | None = None,
        now_fn: Callable[[], datetime.datetime] | None = None,
    ):
        self.account = account
        self._transport = http_transport or _default_http_transport
        self._now = now_fn or timezone.now

    def _mark_needs_reconnect(self) -> None:
        if not self.account.needs_reconnect:
            self.account.needs_reconnect = True
            self.account.save(update_fields=["needs_reconnect"])

    def refresh_access_token(self) -> str:
        client_id = (getattr(settings, "MICROSOFT_CLIENT_ID", "") or "").strip()
        if not client_id:
            raise OAuthConfigurationError(
                "MICROSOFT_CLIENT_ID is not configured on the backend."
            )

        try:
            refresh_token = decrypt_token(self.account.encrypted_refresh_token)
        except OAuthExchangeError as exc:
            self._mark_needs_reconnect()
            raise MicrosoftReconnectRequiredError(
                code="invalid_token",
                message="Your Microsoft session could not be restored. Please reconnect your Microsoft account.",
            ) from exc

        if not refresh_token:
            self._mark_needs_reconnect()
            raise MicrosoftReconnectRequiredError(
                code="refresh_token_missing",
                message="Your Microsoft session expired. Please reconnect your Microsoft account.",
            )

        tenant = (
            self.account.tenant_id
            or getattr(settings, "MICROSOFT_TENANT_ID", "")
            or "organizations"
        ).strip()
        scopes = tuple(getattr(settings, "MICROSOFT_OAUTH_SCOPES", ()))

        form: dict[str, str] = {
            "client_id": client_id,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "scope": " ".join(scopes),
        }
        client_secret = (getattr(settings, "MICROSOFT_CLIENT_SECRET", "") or "").strip()
        if client_secret:
            form["client_secret"] = client_secret

        token_url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
        try:
            status_code, payload = self._transport(
                "POST",
                token_url,
                {"Content-Type": "application/x-www-form-urlencoded"},
                urllib.parse.urlencode(form).encode("utf-8"),
            )
        except OAuthExchangeError as exc:
            raise GraphApiError(
                status_code=503,
                code=exc.code,
                message=exc.message,
            ) from exc

        if status_code >= 400 or "access_token" not in payload:
            err_code = str(payload.get("error") or "token_refresh_failed")
            err_msg = str(
                payload.get("error_description")
                or "Microsoft rejected the token refresh request."
            )
            if err_code in UNRECOVERABLE_OAUTH_ERRORS or status_code in (400, 401):
                self._mark_needs_reconnect()
                raise MicrosoftReconnectRequiredError(
                    code=err_code,
                    message="Your Microsoft session needs to be reconnected before syncing.",
                )
            raise GraphApiError(status_code=status_code, code=err_code, message=err_msg)

        new_access_token = str(payload["access_token"])
        new_refresh_token = str(payload.get("refresh_token") or "")
        expires_in = int(payload.get("expires_in") or 3600)

        self.account.encrypted_access_token = encrypt_token(new_access_token)
        if new_refresh_token:
            self.account.encrypted_refresh_token = encrypt_token(new_refresh_token)
        self.account.token_expires_at = self._now() + datetime.timedelta(seconds=expires_in)
        self.account.needs_reconnect = False
        self.account.save(
            update_fields=[
                "encrypted_access_token",
                "encrypted_refresh_token",
                "token_expires_at",
                "needs_reconnect",
            ]
        )
        return new_access_token

    def _get_valid_access_token(self) -> str:
        if self.account.needs_reconnect:
            raise MicrosoftReconnectRequiredError(
                code="needs_reconnect",
                message="Your Microsoft account requires reconnection before syncing.",
            )

        now = self._now()
        expiring_soon = (
            self.account.token_expires_at is None
            or self.account.token_expires_at
            <= now + datetime.timedelta(seconds=TOKEN_REFRESH_BUFFER_SECONDS)
        )
        if expiring_soon:
            return self.refresh_access_token()

        try:
            access_token = decrypt_token(self.account.encrypted_access_token)
        except OAuthExchangeError:
            return self.refresh_access_token()

        if not access_token:
            return self.refresh_access_token()
        return access_token

    def get_json(self, url: str) -> dict[str, Any]:
        token = self._get_valid_access_token()
        status_code, payload = self._request_get(url, token)

        if status_code == 401:
            token = self.refresh_access_token()
            status_code, payload = self._request_get(url, token)
            if status_code == 401:
                self._mark_needs_reconnect()
                raise MicrosoftReconnectRequiredError(
                    code="unauthorized_after_refresh",
                    message="Microsoft rejected your session after refreshing. Please reconnect your Microsoft account.",
                )

        if status_code == 410:
            raise GraphDeltaExpiredError(
                "Microsoft Graph delta token expired (410 Gone)."
            )

        if status_code >= 400:
            code, message = _extract_graph_error(
                payload, f"Microsoft Graph request failed with HTTP {status_code}."
            )
            raise GraphApiError(status_code=status_code, code=code, message=message)

        return payload

    def _request_get(self, url: str, access_token: str) -> tuple[int, dict[str, Any]]:
        try:
            return self._transport(
                "GET",
                url,
                {"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
                None,
            )
        except OAuthExchangeError as exc:
            raise GraphApiError(
                status_code=503,
                code=exc.code,
                message=exc.message,
            ) from exc

    def list_enrolled_classes(self) -> list[dict[str, Any]]:
        classes: list[dict[str, Any]] = []
        next_url: str | None = GRAPH_EDUCATION_CLASSES_URL
        seen_urls: set[str] = set()

        while next_url and next_url not in seen_urls:
            seen_urls.add(next_url)
            payload = self.get_json(next_url)
            items = payload.get("value")
            if isinstance(items, list):
                classes.extend(item for item in items if isinstance(item, dict))
            next_link = payload.get("@odata.nextLink")
            next_url = str(next_link).strip() if next_link else None

        return classes

    def fetch_class_assignments_delta(
        self, class_id: str, delta_link: str = ""
    ) -> tuple[list[dict[str, Any]], str]:
        assignments: list[dict[str, Any]] = []
        encoded_class_id = urllib.parse.quote(class_id, safe="")
        next_url: str | None = (
            delta_link.strip()
            or GRAPH_CLASS_ASSIGNMENTS_DELTA_URL.format(class_id=encoded_class_id)
        )
        new_delta_link = ""
        seen_urls: set[str] = set()

        while next_url and next_url not in seen_urls:
            seen_urls.add(next_url)
            payload = self.get_json(next_url)
            items = payload.get("value")
            if isinstance(items, list):
                assignments.extend(item for item in items if isinstance(item, dict))
            if payload.get("@odata.deltaLink"):
                new_delta_link = str(payload["@odata.deltaLink"]).strip()
            next_link = payload.get("@odata.nextLink")
            next_url = str(next_link).strip() if next_link else None

        return assignments, new_delta_link

    def fetch_assignment_resources(
        self, class_id: str, assignment_id: str
    ) -> list[dict[str, Any]]:
        resources: list[dict[str, Any]] = []
        encoded_class_id = urllib.parse.quote(class_id, safe="")
        encoded_assignment_id = urllib.parse.quote(assignment_id, safe="")
        next_url: str | None = GRAPH_ASSIGNMENT_RESOURCES_URL.format(
            class_id=encoded_class_id,
            assignment_id=encoded_assignment_id,
        )
        seen_urls: set[str] = set()

        while next_url and next_url not in seen_urls:
            seen_urls.add(next_url)
            payload = self.get_json(next_url)
            items = payload.get("value")
            if isinstance(items, list):
                resources.extend(item for item in items if isinstance(item, dict))
            next_link = payload.get("@odata.nextLink")
            next_url = str(next_link).strip() if next_link else None

        return resources
