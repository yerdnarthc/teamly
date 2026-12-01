import base64
import datetime
import json
import urllib.parse
from unittest.mock import patch

from cryptography.fernet import Fernet
from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.accounts.models import MicrosoftAccount
from apps.assignments.models import Assignment, PersonalNote, Priority, Status, Subtask
from apps.sync.microsoft_oauth import decrypt_token, encrypt_token


def _make_fake_id_token(*, tid: str, oid: str, aud: str) -> str:
    header = base64.urlsafe_b64encode(json.dumps({"alg": "RS256"}).encode()).rstrip(b"=").decode()
    payload = (
        base64.urlsafe_b64encode(json.dumps({"tid": tid, "oid": oid, "aud": aud}).encode())
        .rstrip(b"=")
        .decode()
    )
    return f"{header}.{payload}.sig"


TEST_FERNET_KEY = Fernet.generate_key().decode("ascii")


@override_settings(
    ENCRYPTION_SECRET_KEY=TEST_FERNET_KEY,
    MICROSOFT_CLIENT_ID="test-entra-client-id",
    MICROSOFT_CLIENT_SECRET="",
    MICROSOFT_TENANT_ID="organizations",
    MICROSOFT_REDIRECT_URI="teamly-dev://auth/microsoft",
    MICROSOFT_ALLOWED_REDIRECT_URIS=[
        "teamly-dev://auth/microsoft",
        "teamly-preview://auth/microsoft",
        "teamly://auth/microsoft",
    ],
)
class MicrosoftOAuthApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="oauth_student",
            email="oauth@cit.edu",
            password="Password123!",
        )
        self.client.force_authenticate(user=self.user)

    def tearDown(self):
        cache.clear()

    def test_auth_url_returns_organizations_pkce_url_and_verified_scopes(self):
        url = reverse("api_v1_sync:microsoft-auth-url")
        resp = self.client.post(url, {"redirect_uri": "teamly-dev://auth/microsoft"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("auth_url", resp.data)
        self.assertIn("state", resp.data)
        self.assertNotIn("code_verifier", resp.data)

        parsed = urllib.parse.urlparse(resp.data["auth_url"])
        self.assertEqual(parsed.netloc, "login.microsoftonline.com")
        self.assertEqual(parsed.path, "/organizations/oauth2/v2.0/authorize")

        qs = urllib.parse.parse_qs(parsed.query)
        self.assertEqual(qs["client_id"], ["test-entra-client-id"])
        self.assertEqual(qs["response_type"], ["code"])
        self.assertEqual(qs["code_challenge_method"], ["S256"])
        self.assertTrue(len(qs["code_challenge"][0]) >= 40)
        self.assertEqual(
            qs["scope"][0].split(),
            [
                "openid",
                "offline_access",
                "User.Read",
                "EduRoster.ReadBasic",
                "EduAssignments.ReadBasic",
            ],
        )

    def test_auth_url_rejects_disallowed_redirect_uri(self):
        resp = self.client.post(
            reverse("api_v1_sync:microsoft-auth-url"),
            {"redirect_uri": "https://evil.example/callback"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.data["error_code"], "invalid_redirect_uri")

    @override_settings(MICROSOFT_CLIENT_ID="")
    def test_auth_url_returns_503_when_client_id_unconfigured(self):
        resp = self.client.get(reverse("api_v1_sync:microsoft-auth-url"))
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.data["error_code"], "oauth_not_configured")

    def test_callback_exchanges_code_encrypts_tokens_and_never_leaks_plaintext(self):
        auth_resp = self.client.post(
            reverse("api_v1_sync:microsoft-auth-url"),
            {"redirect_uri": "teamly-dev://auth/microsoft"},
            format="json",
        )
        state = auth_resp.data["state"]

        raw_access = "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.super-secret-access-token"
        raw_refresh = "0.AT0A-super-secret-refresh-token-xyz"
        fake_id_token = _make_fake_id_token(
            tid="cit-tenant-uuid-001",
            oid="cit-oid-uuid-999",
            aud="test-entra-client-id",
        )
        captured_token_form = {}

        def fake_transport(method, url, headers, body):
            if "oauth2/v2.0/token" in url:
                captured_token_form.update(urllib.parse.parse_qs(body.decode("utf-8")))
                return 200, {
                    "access_token": raw_access,
                    "refresh_token": raw_refresh,
                    "expires_in": 3600,
                    "scope": "openid offline_access User.Read EduRoster.ReadBasic EduAssignments.ReadBasic",
                    "id_token": fake_id_token,
                }
            if url.endswith("/v1.0/me"):
                self.assertEqual(headers["Authorization"], f"Bearer {raw_access}")
                return 200, {"id": "cit-user-graph-id-123"}
            raise AssertionError(f"Unexpected URL: {url}")

        with patch("apps.sync.microsoft_oauth._default_http_transport", side_effect=fake_transport):
            resp = self.client.post(
                reverse("api_v1_sync:microsoft-callback"),
                {
                    "code": "auth-code-123",
                    "state": state,
                    "redirect_uri": "teamly-dev://auth/microsoft",
                },
                format="json",
            )

        self.assertEqual(resp.status_code, 200)
        # Public-client PKCE omits client_secret and sends code_verifier
        self.assertIn("code_verifier", captured_token_form)
        self.assertNotIn("client_secret", captured_token_form)

        # Response never contains raw or encrypted tokens
        serialized = json.dumps(resp.data, default=str)
        self.assertNotIn(raw_access, serialized)
        self.assertNotIn(raw_refresh, serialized)
        self.assertTrue(resp.data["microsoft_account"]["is_connected"])
        self.assertFalse(resp.data["microsoft_account"]["needs_reconnect"])
        self.assertEqual(resp.data["microsoft_account"]["tenant_id"], "cit-tenant-uuid-001")
        self.assertEqual(resp.data["microsoft_account"]["teams_user_id"], "cit-user-graph-id-123")

        # Database stores real Fernet ciphertext, not plaintext
        ms_account = MicrosoftAccount.objects.get(user=self.user)
        self.assertNotIn(raw_access, ms_account.encrypted_access_token)
        self.assertNotIn(raw_refresh, ms_account.encrypted_refresh_token)
        self.assertEqual(decrypt_token(ms_account.encrypted_access_token), raw_access)
        self.assertEqual(decrypt_token(ms_account.encrypted_refresh_token), raw_refresh)
        self.assertIsNotNone(ms_account.token_expires_at)

        # Profile API also exposes needs_reconnect and never leaks tokens
        profile_resp = self.client.get(reverse("api_v1_profile:profile"))
        self.assertEqual(profile_resp.status_code, 200)
        profile_text = json.dumps(profile_resp.data, default=str)
        self.assertNotIn(raw_access, profile_text)
        self.assertNotIn(raw_refresh, profile_text)
        self.assertNotIn(ms_account.encrypted_access_token, profile_text)
        self.assertFalse(profile_resp.data["microsoft_account"]["needs_reconnect"])

        # Replaying the same state is rejected (CSRF/replay protection)
        replay_resp = self.client.post(
            reverse("api_v1_sync:microsoft-callback"),
            {"code": "auth-code-123", "state": state},
            format="json",
        )
        self.assertEqual(replay_resp.status_code, 400)
        self.assertEqual(replay_resp.data["error_code"], "invalid_state")

    def test_callback_rejects_state_belonging_to_another_user(self):
        auth_resp = self.client.post(reverse("api_v1_sync:microsoft-auth-url"), format="json")
        state = auth_resp.data["state"]

        other = User.objects.create_user(username="other_student", password="Password123!")
        other_client = APIClient()
        other_client.force_authenticate(user=other)
        resp = other_client.post(
            reverse("api_v1_sync:microsoft-callback"),
            {"code": "code-abc", "state": state},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.data["error_code"], "invalid_state")

    def test_callback_maps_entra_consent_required_error(self):
        auth_resp = self.client.post(reverse("api_v1_sync:microsoft-auth-url"), format="json")
        state = auth_resp.data["state"]

        def fake_transport(method, url, headers, body):
            return 400, {
                "error": "consent_required",
                "error_description": "AADSTS65001: Admin consent required.",
            }

        with patch("apps.sync.microsoft_oauth._default_http_transport", side_effect=fake_transport):
            resp = self.client.post(
                reverse("api_v1_sync:microsoft-callback"),
                {"code": "bad-code", "state": state},
                format="json",
            )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.data["error_code"], "consent_required")

    def test_callback_returns_409_when_teams_user_linked_to_another_account(self):
        other = User.objects.create_user(username="already_linked", password="Password123!")
        MicrosoftAccount.objects.create(
            user=other,
            teams_user_id="shared-teams-user-id",
            tenant_id="cit-tenant-uuid-001",
            scopes_granted="openid",
        )

        auth_resp = self.client.post(reverse("api_v1_sync:microsoft-auth-url"), format="json")
        state = auth_resp.data["state"]
        fake_id_token = _make_fake_id_token(
            tid="cit-tenant-uuid-001",
            oid="shared-teams-user-id",
            aud="test-entra-client-id",
        )

        def fake_transport(method, url, headers, body):
            if "oauth2/v2.0/token" in url:
                return 200, {
                    "access_token": "tok-1",
                    "refresh_token": "ref-1",
                    "expires_in": 3600,
                    "id_token": fake_id_token,
                }
            return 200, {"id": "shared-teams-user-id"}

        with patch("apps.sync.microsoft_oauth._default_http_transport", side_effect=fake_transport):
            resp = self.client.post(
                reverse("api_v1_sync:microsoft-callback"),
                {"code": "code-conflict", "state": state},
                format="json",
            )
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(resp.data["error_code"], "account_already_linked")

    def test_disconnect_wipes_tokens_and_preserves_assignments_and_student_data(self):
        MicrosoftAccount.objects.create(
            user=self.user,
            teams_user_id="teams-disconnect-user",
            tenant_id="cit-tenant-uuid-001",
            scopes_granted="openid offline_access",
            encrypted_access_token=encrypt_token("secret-access"),
            encrypted_refresh_token=encrypt_token("secret-refresh"),
        )
        term = AcademicTerm.objects.create(
            name="AY2627-1st",
            starts_on=datetime.date(2026, 8, 1),
            ends_on=datetime.date(2026, 12, 20),
        )
        subject = Subject.objects.create(
            user=self.user,
            term=term,
            name="CSIT321 F1",
            teams_group_id="grp-csit321",
        )
        st, _ = Status.objects.get_or_create(code="IN_PROGRESS", defaults={"label": "In Progress"})
        pr, _ = Priority.objects.get_or_create(code="HIGH", defaults={"rank": 3})
        asg = Assignment.objects.create(
            user=self.user,
            subject=subject,
            status=st,
            priority=pr,
            title="Capstone Proposal",
            source=Assignment.Source.TEAMS,
            teams_id="asg-keep-1",
        )
        Subtask.objects.create(assignment=asg, title="Draft architecture", is_done=True)
        PersonalNote.objects.create(assignment=asg, body="Ask adviser about scope")

        resp = self.client.post(reverse("api_v1_sync:microsoft-disconnect"), format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["disconnected"])
        self.assertFalse(resp.data["microsoft_account"]["is_connected"])
        self.assertFalse(MicrosoftAccount.objects.filter(user=self.user).exists())

        # Synced Assignment & Teamly-Managed Data remain intact
        asg.refresh_from_db()
        self.assertEqual(asg.status.code, "IN_PROGRESS")
        self.assertEqual(asg.priority.code, "HIGH")
        self.assertEqual(asg.subtasks.count(), 1)
        self.assertEqual(asg.notes.count(), 1)
