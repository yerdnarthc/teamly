import base64
import datetime
import hashlib
import json
import secrets
import urllib.parse
from typing import Any, Callable

import urllib3

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import MicrosoftAccount

OAUTH_STATE_CACHE_PREFIX = "ms_oauth_state:"
OAUTH_STATE_TTL_SECONDS = 600
GRAPH_ME_URL = "https://graph.microsoft.com/v1.0/me"

HttpTransport = Callable[[str, str, dict[str, str], bytes | None], tuple[int, dict[str, Any]]]


class OAuthConfigurationError(Exception):
    """Raised when required Microsoft OAuth or Fernet encryption settings are missing."""


class OAuthStateError(Exception):
    """Raised when OAuth state or redirect_uri fails CSRF/replay validation."""


class OAuthExchangeError(Exception):
    """Raised when Microsoft Entra ID or Graph rejects token exchange or profile lookup."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class MicrosoftAccountConflictError(Exception):
    """Raised when a Microsoft account is already linked to another Teamly user."""


def _get_fernet() -> Fernet:
    raw_key = (getattr(settings, "ENCRYPTION_SECRET_KEY", "") or "").strip()
    if not raw_key:
        raise OAuthConfigurationError(
            "ENCRYPTION_SECRET_KEY is not configured for Microsoft token encryption."
        )
    try:
        return Fernet(raw_key.encode("utf-8"))
    except (ValueError, TypeError) as exc:
        raise OAuthConfigurationError(
            "ENCRYPTION_SECRET_KEY must be a valid url-safe base64-encoded 32-byte Fernet key."
        ) from exc


def encrypt_token(plaintext: str) -> str:
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_token(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise OAuthExchangeError(
            code="invalid_token",
            message="Stored Microsoft OAuth token could not be decrypted. Please reconnect.",
        ) from exc


def serialize_microsoft_account_status(ms_account: MicrosoftAccount | None) -> dict[str, Any]:
    """Safe API representation of a Connected Microsoft Account (never exposes tokens)."""
    if ms_account:
        return {
            "is_connected": True,
            "teams_user_id": ms_account.teams_user_id,
            "tenant_id": ms_account.tenant_id,
            "connected_at": ms_account.connected_at,
            "needs_reconnect": ms_account.needs_reconnect,
        }
    return {
        "is_connected": False,
        "teams_user_id": "",
        "tenant_id": "",
        "connected_at": None,
        "needs_reconnect": False,
    }


_HTTP_POOL = urllib3.PoolManager(num_pools=4, maxsize=8)


def _default_http_transport(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None = None,
) -> tuple[int, dict[str, Any]]:
    try:
        resp = _HTTP_POOL.request(
            method,
            url,
            body=body,
            headers=headers,
            timeout=15.0,
            retries=False,
        )
    except urllib3.exceptions.HTTPError as err:
        raise OAuthExchangeError(
            code="network_error",
            message="Could not reach Microsoft Identity services. Please try again.",
        ) from err

    raw = resp.data.decode("utf-8", errors="replace")
    if resp.status >= 400:
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"error": "http_error", "error_description": raw[:200]}
        return resp.status, payload
    return resp.status, json.loads(raw) if raw else {}


def _decode_jwt_payload(id_token: str) -> dict[str, Any]:
    if not id_token or id_token.count(".") < 2:
        return {}
    payload_b64 = id_token.split(".")[1]
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        decoded = base64.urlsafe_b64decode(padded.encode("ascii"))
        data = json.loads(decoded.decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except (ValueError, UnicodeDecodeError):
        return {}


def _build_pkce_challenge(code_verifier: str) -> str:
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def create_microsoft_auth_url(user, *, redirect_uri: str | None = None) -> dict[str, Any]:
    client_id = (getattr(settings, "MICROSOFT_CLIENT_ID", "") or "").strip()
    if not client_id:
        raise OAuthConfigurationError(
            "MICROSOFT_CLIENT_ID is not configured on the backend."
        )

    effective_redirect = (
        (redirect_uri or "").strip() or getattr(settings, "MICROSOFT_REDIRECT_URI", "")
    )
    allowed_redirects = list(getattr(settings, "MICROSOFT_ALLOWED_REDIRECT_URIS", []))
    if not effective_redirect or (
        allowed_redirects and effective_redirect not in allowed_redirects
    ):
        raise OAuthStateError("Unsupported Microsoft OAuth redirect URI.")

    tenant = (getattr(settings, "MICROSOFT_TENANT_ID", "") or "organizations").strip()
    scopes = tuple(getattr(settings, "MICROSOFT_OAUTH_SCOPES", ()))

    state = secrets.token_urlsafe(32)
    code_verifier = secrets.token_urlsafe(64)
    code_challenge = _build_pkce_challenge(code_verifier)

    cache.set(
        f"{OAUTH_STATE_CACHE_PREFIX}{state}",
        {
            "user_id": user.id,
            "code_verifier": code_verifier,
            "redirect_uri": effective_redirect,
        },
        timeout=OAUTH_STATE_TTL_SECONDS,
    )

    params = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": effective_redirect,
            "response_mode": "query",
            "scope": " ".join(scopes),
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    auth_url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize?{params}"
    return {
        "auth_url": auth_url,
        "state": state,
        "redirect_uri": effective_redirect,
        "scopes": list(scopes),
    }


def complete_microsoft_oauth_callback(
    user,
    *,
    code: str,
    state: str,
    redirect_uri: str | None = None,
    http_transport: HttpTransport | None = None,
) -> MicrosoftAccount:
    cleaned_code = (code or "").strip()
    cleaned_state = (state or "").strip()
    if not cleaned_code or not cleaned_state:
        raise OAuthStateError("Both authorization code and state are required.")

    cache_key = f"{OAUTH_STATE_CACHE_PREFIX}{cleaned_state}"
    state_payload = cache.get(cache_key)
    # Delete immediately so replayed callbacks always fail even if exchange errors.
    cache.delete(cache_key)

    if not isinstance(state_payload, dict) or state_payload.get("user_id") != user.id:
        raise OAuthStateError("Invalid, expired, or already-used OAuth state.")

    expected_redirect = state_payload["redirect_uri"]
    if redirect_uri and redirect_uri.strip() != expected_redirect:
        raise OAuthStateError("OAuth redirect URI does not match the initiated session.")

    client_id = (getattr(settings, "MICROSOFT_CLIENT_ID", "") or "").strip()
    if not client_id:
        raise OAuthConfigurationError(
            "MICROSOFT_CLIENT_ID is not configured on the backend."
        )

    tenant = (getattr(settings, "MICROSOFT_TENANT_ID", "") or "organizations").strip()
    scopes = tuple(getattr(settings, "MICROSOFT_OAUTH_SCOPES", ()))
    transport = http_transport or _default_http_transport

    token_form: dict[str, str] = {
        "client_id": client_id,
        "grant_type": "authorization_code",
        "code": cleaned_code,
        "redirect_uri": expected_redirect,
        "code_verifier": state_payload["code_verifier"],
        "scope": " ".join(scopes),
    }
    client_secret = (getattr(settings, "MICROSOFT_CLIENT_SECRET", "") or "").strip()
    if client_secret:
        token_form["client_secret"] = client_secret

    token_url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
    status_code, token_data = transport(
        "POST",
        token_url,
        {"Content-Type": "application/x-www-form-urlencoded"},
        urllib.parse.urlencode(token_form).encode("utf-8"),
    )
    if status_code >= 400 or "access_token" not in token_data:
        err_code = str(token_data.get("error") or "token_exchange_failed")
        err_msg = str(
            token_data.get("error_description")
            or "Microsoft rejected the authorization code exchange."
        )
        raise OAuthExchangeError(code=err_code, message=err_msg)

    access_token = str(token_data["access_token"])
    refresh_token = str(token_data.get("refresh_token") or "")
    expires_in = int(token_data.get("expires_in") or 3600)
    granted_scopes = str(token_data.get("scope") or " ".join(scopes))
    id_claims = _decode_jwt_payload(str(token_data.get("id_token") or ""))

    aud = id_claims.get("aud")
    if aud and aud != client_id:
        raise OAuthExchangeError(
            code="invalid_id_token",
            message="Microsoft ID token audience did not match this application.",
        )

    me_status, me_data = transport(
        "GET",
        GRAPH_ME_URL,
        {"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        None,
    )
    if me_status >= 400:
        raise OAuthExchangeError(
            code="graph_profile_failed",
            message="Connected to Microsoft, but could not verify your Microsoft profile.",
        )

    teams_user_id = str(me_data.get("id") or id_claims.get("oid") or "").strip()
    tenant_id = str(id_claims.get("tid") or "").strip()
    if not teams_user_id or not tenant_id:
        raise OAuthExchangeError(
            code="missing_identity_claims",
            message="Microsoft did not return required user or school tenant identifiers.",
        )

    encrypted_access = encrypt_token(access_token)
    encrypted_refresh = encrypt_token(refresh_token)
    expires_at = timezone.now() + datetime.timedelta(seconds=expires_in)

    try:
        with transaction.atomic():
            account, _ = MicrosoftAccount.objects.update_or_create(
                user=user,
                defaults={
                    "teams_user_id": teams_user_id,
                    "tenant_id": tenant_id,
                    "scopes_granted": granted_scopes,
                    "encrypted_access_token": encrypted_access,
                    "encrypted_refresh_token": encrypted_refresh,
                    "token_expires_at": expires_at,
                    "needs_reconnect": False,
                },
            )
    except IntegrityError as exc:
        raise MicrosoftAccountConflictError(
            "This Microsoft school account is already linked to another Teamly user."
        ) from exc

    return account


def disconnect_microsoft_account(user) -> bool:
    """Wipes stored OAuth tokens and removes the link while preserving all Assignments."""
    with transaction.atomic():
        account = MicrosoftAccount.objects.filter(user=user).first()
        if account is None:
            return False
        account.encrypted_access_token = ""
        account.encrypted_refresh_token = ""
        account.token_expires_at = None
        account.needs_reconnect = False
        account.save(
            update_fields=[
                "encrypted_access_token",
                "encrypted_refresh_token",
                "token_expires_at",
                "needs_reconnect",
            ]
        )
        account.delete()
        return True
