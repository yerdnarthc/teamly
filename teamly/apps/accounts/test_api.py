import datetime
import re
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import RefreshToken

from .models import PasswordResetChallenge


class JwtAuthApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.username = "api_student"
        self.password = "SecureStudent123!"
        self.user = User.objects.create_user(
            username=self.username, password=self.password, email="student@school.edu"
        )

    def tearDown(self):
        cache.clear()

    def test_token_obtain_pair_success(self):
        url = reverse("api_v1_auth:token_obtain_pair")
        response = self.client.post(
            url, {"username": self.username, "password": self.password}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_token_obtain_pair_invalid_credentials(self):
        url = reverse("api_v1_auth:token_obtain_pair")
        response = self.client.post(
            url, {"username": self.username, "password": "WrongPassword!"}, format="json"
        )
        self.assertEqual(response.status_code, 401)

    def test_token_refresh_success(self):
        obtain_url = reverse("api_v1_auth:token_obtain_pair")
        obtain_res = self.client.post(
            obtain_url, {"username": self.username, "password": self.password}, format="json"
        )
        refresh_token = obtain_res.data["refresh"]

        refresh_url = reverse("api_v1_auth:token_refresh")
        response = self.client.post(refresh_url, {"refresh": refresh_token}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        # We configured ROTATE_REFRESH_TOKENS = True, so a new refresh token is returned
        self.assertIn("refresh", response.data)

    def test_token_blacklist_logout(self):
        obtain_url = reverse("api_v1_auth:token_obtain_pair")
        obtain_res = self.client.post(
            obtain_url, {"username": self.username, "password": self.password}, format="json"
        )
        refresh_token = obtain_res.data["refresh"]
        access_token = obtain_res.data["access"]

        # Blacklist (logout)
        blacklist_url = reverse("api_v1_auth:token_blacklist")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
        response = self.client.post(blacklist_url, {"refresh": refresh_token}, format="json")
        self.assertEqual(response.status_code, 200)

        # Trying to refresh with the blacklisted token should now fail
        refresh_url = reverse("api_v1_auth:token_refresh")
        refresh_res = self.client.post(refresh_url, {"refresh": refresh_token}, format="json")
        self.assertEqual(refresh_res.status_code, 401)

    def test_api_user_registration(self):
        register_url = reverse("api_v1_auth:register")
        payload = {
            "username": "new_mobile_student",
            "password": "StrongPassword987!",
            "email": "mobile@school.edu",
        }
        response = self.client.post(register_url, payload, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertTrue(User.objects.filter(username="new_mobile_student").exists())
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_api_user_registration_requires_valid_email(self):
        register_url = reverse("api_v1_auth:register")
        base_payload = {
            "username": "email_check_student",
            "password": "StrongPassword987!",
        }

        invalid_cases = [
            ("missing", base_payload),
            ("blank", {**base_payload, "email": "   "}),
            ("malformed", {**base_payload, "email": "not-an-email"}),
        ]
        for label, payload in invalid_cases:
            with self.subTest(case=label):
                res = self.client.post(register_url, payload, format="json")
                self.assertEqual(res.status_code, 400)
                self.assertIn("email", res.data)

    def test_api_user_registration_normalizes_email_and_rejects_case_insensitive_duplicate(self):
        register_url = reverse("api_v1_auth:register")
        first_res = self.client.post(
            register_url,
            {
                "username": "student_one",
                "password": "StrongPassword987!",
                "email": "  Student.One@School.EDU  ",
            },
            format="json",
        )
        self.assertEqual(first_res.status_code, 201)
        self.assertEqual(first_res.data["email"], "student.one@school.edu")
        created_user = User.objects.get(username="student_one")
        self.assertEqual(created_user.email, "student.one@school.edu")

        dup_res = self.client.post(
            register_url,
            {
                "username": "student_two",
                "password": "StrongPassword987!",
                "email": "STUDENT.ONE@SCHOOL.EDU",
            },
            format="json",
        )
        self.assertEqual(dup_res.status_code, 400)
        self.assertIn("email", dup_res.data)

    def test_api_user_registration_rejects_weak_passwords(self):
        register_url = reverse("api_v1_auth:register")
        for idx, weak_password in enumerate(
            ("short", "12345678", "password", "password123", "student_weak_41")
        ):
            with self.subTest(password=weak_password):
                res = self.client.post(
                    register_url,
                    {
                        "username": f"student_weak_{idx}",
                        "email": f"weak{idx}@school.edu",
                        "password": weak_password,
                    },
                    format="json",
                )
                self.assertEqual(res.status_code, 400)
                self.assertIn("password", res.data)

    def test_token_obtain_pair_enforces_per_account_throttle_without_blocking_campus_peer(self):
        peer = User.objects.create_user(
            username="campus_peer",
            password="PeerPassword123!",
            email="peer@school.edu",
        )
        url = reverse("api_v1_auth:token_obtain_pair")
        for _ in range(10):
            res = self.client.post(
                url,
                {"username": self.username, "password": "WrongPassword!"},
                format="json",
            )
            self.assertEqual(res.status_code, 401)

        throttled_res = self.client.post(
            url,
            {"username": f"  {self.username.upper()}  ", "password": "WrongPassword!"},
            format="json",
        )
        self.assertEqual(throttled_res.status_code, 429)

        # A peer sharing the same campus NAT IP can still sign in
        peer_res = self.client.post(
            url,
            {"username": peer.username, "password": "PeerPassword123!"},
            format="json",
        )
        self.assertEqual(peer_res.status_code, 200)
        self.assertIn("access", peer_res.data)

    def test_token_obtain_pair_enforces_ip_ceiling(self):
        rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
        self.assertEqual(rates["auth_login_account"], "10/hour")
        self.assertEqual(rates["auth_login"], "120/hour")

        url = reverse("api_v1_auth:token_obtain_pair")
        with patch.object(ScopedRateThrottle, "get_rate", return_value="3/hour"):
            for idx in range(3):
                res = self.client.post(
                    url,
                    {"username": f"unknown_peer_{idx}", "password": "WrongPassword!"},
                    format="json",
                )
                self.assertEqual(res.status_code, 401)

            throttled_res = self.client.post(
                url,
                {"username": "unknown_peer_overflow", "password": "WrongPassword!"},
                format="json",
            )
            self.assertEqual(throttled_res.status_code, 429)

    def test_api_user_registration_enforces_ip_ceiling(self):
        rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
        self.assertEqual(rates["auth_register"], "60/hour")

        url = reverse("api_v1_auth:register")
        with patch.object(ScopedRateThrottle, "get_rate", return_value="3/hour"):
            for idx in range(3):
                res = self.client.post(
                    url,
                    {
                        "username": f"rate_student_{idx}",
                        "email": f"rate{idx}@school.edu",
                        "password": "StrongPassword987!",
                    },
                    format="json",
                )
                self.assertEqual(res.status_code, 201)

            throttled_res = self.client.post(
                url,
                {
                    "username": "rate_student_overflow",
                    "email": "rate_overflow@school.edu",
                    "password": "StrongPassword987!",
                },
                format="json",
            )
            self.assertEqual(throttled_res.status_code, 429)

    def test_get_account_preferences_default_system(self):
        url = reverse("api_v1_auth:preferences")
        self.client.force_authenticate(user=self.user)
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["theme"], "SYSTEM")

    def test_update_account_preferences_to_dark_mode(self):
        url = reverse("api_v1_auth:preferences")
        self.client.force_authenticate(user=self.user)
        response = self.client.patch(url, {"theme": "DARK"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["theme"], "DARK")
        self.user.account_preference.refresh_from_db()
        self.assertEqual(self.user.account_preference.theme, "DARK")


class EmailAndCeleryPipelineTests(TestCase):
    def test_celery_app_exported_and_defaults_to_eager_without_broker(self):
        from teamly import celery_app

        self.assertEqual(celery_app.main, "teamly")
        if not settings.CELERY_BROKER_URL:
            self.assertTrue(settings.CELERY_TASK_ALWAYS_EAGER)
        self.assertTrue(bool(settings.DEFAULT_FROM_EMAIL))
        self.assertIn("anymail", settings.INSTALLED_APPS)

    def test_send_transactional_email_executes_eagerly_into_outbox(self):
        from apps.accounts.tasks import send_transactional_email

        result = send_transactional_email.delay(
            subject="Teamly Test",
            body="Plain body",
            html_body="<p>HTML body</p>",
            to_email="student@school.edu",
        )

        self.assertEqual(result.get(), 1)
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ["student@school.edu"])
        self.assertEqual(msg.subject, "Teamly Test")
        self.assertEqual(msg.body, "Plain body")
        self.assertEqual(msg.from_email, settings.DEFAULT_FROM_EMAIL)
        self.assertEqual(msg.alternatives, [("<p>HTML body</p>", "text/html")])

    def test_send_transactional_email_retries_on_transient_failure(self):
        from apps.accounts.tasks import send_transactional_email

        self.assertIn(Exception, send_transactional_email.autoretry_for)
        self.assertTrue(send_transactional_email.retry_backoff)
        self.assertGreaterEqual(send_transactional_email.max_retries, 3)

        with patch(
            "django.core.mail.EmailMultiAlternatives.send",
            side_effect=[RuntimeError("Transient provider error"), 1],
        ) as mock_send:
            result = send_transactional_email.delay(
                subject="Retry Test",
                body="Body",
                to_email="student@school.edu",
            )

        self.assertEqual(mock_send.call_count, 2)
        self.assertEqual(result.get(), 1)

    def test_send_transactional_email_logs_delivery_without_leaking_body(self):
        from apps.accounts.tasks import send_transactional_email

        secret_otp = "482910"
        with self.assertLogs("apps.accounts.tasks", level="INFO") as logs:
            result = send_transactional_email.delay(
                subject="Teamly OTP",
                body=f"Your code is {secret_otp}",
                html_body=f"<p>Your code is {secret_otp}</p>",
                to_email="student@school.edu",
            )

        self.assertEqual(result.get(), 1)
        joined = "\n".join(logs.output)
        self.assertIn("recipient_domain=school.edu", joined)
        self.assertNotIn(secret_otp, joined)
        self.assertNotIn("Your code is", joined)


class PasswordResetRequestApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="recovery_student",
            email="recovery.student@school.edu",
            password="InitialPassword123!",
        )

    def tearDown(self):
        cache.clear()

    def _extract_code(self, body: str) -> str:
        match = re.search(r"\b(\d{6})\b", body)
        self.assertIsNotNone(match, f"Expected 6-digit code in email body: {body}")
        return match.group(1)

    def test_request_rejects_blank_or_missing_identifier(self):
        url = reverse("api_v1_auth:password_reset_request")
        for payload in ({}, {"identifier": "   "}):
            with self.subTest(payload=payload):
                res = self.client.post(url, payload, format="json")
                self.assertEqual(res.status_code, 400)
                self.assertIn("identifier", res.data)

    def test_request_by_email_case_insensitive_creates_hashed_challenge_and_sends_email(self):
        url = reverse("api_v1_auth:password_reset_request")
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(
                url,
                {"identifier": "  RECOVERY.STUDENT@SCHOOL.EDU  "},
                format="json",
            )

        self.assertEqual(res.status_code, 200)
        self.assertIn("detail", res.data)
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ["recovery.student@school.edu"])
        self.assertIn(self.user.username, msg.body)
        code = self._extract_code(msg.body)
        self.assertEqual(len(msg.alternatives), 1)
        html_body, mimetype = msg.alternatives[0]
        self.assertEqual(mimetype, "text/html")
        self.assertIn(code, html_body)
        self.assertIn(self.user.username, html_body)

        challenge = PasswordResetChallenge.objects.get(user=self.user)
        self.assertNotIn(code, challenge.code_hash)
        self.assertNotIn(code, challenge.code_salt)
        self.assertGreater(challenge.expires_at, timezone.now())

    def test_request_by_username_case_insensitive_sends_email(self):
        url = reverse("api_v1_auth:password_reset_request")
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(
                url, {"identifier": "Recovery_Student"}, format="json"
            )

        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["recovery.student@school.edu"])

    def test_request_anti_enumeration_for_unknown_inactive_blank_and_duplicate_emails(self):
        url = reverse("api_v1_auth:password_reset_request")
        User.objects.create_user(
            username="inactive_student",
            email="inactive@school.edu",
            password="InitialPassword123!",
            is_active=False,
        )
        User.objects.create_user(
            username="blank_email_student",
            email="",
            password="InitialPassword123!",
        )
        User.objects.create_user(
            username="dup_one",
            email="shared@school.edu",
            password="InitialPassword123!",
        )
        User.objects.create_user(
            username="dup_two",
            email="SHARED@school.edu",
            password="InitialPassword123!",
        )

        with self.captureOnCommitCallbacks(execute=True):
            unknown_res = self.client.post(
                url, {"identifier": "nobody@school.edu"}, format="json"
            )

        self.assertEqual(unknown_res.status_code, 200)

        with self.assertLogs("apps.accounts.services", level="WARNING") as logs:
            with self.captureOnCommitCallbacks(execute=True):
                inactive_res = self.client.post(
                    url, {"identifier": "inactive@school.edu"}, format="json"
                )
                blank_res = self.client.post(
                    url, {"identifier": "blank_email_student"}, format="json"
                )
                dup_res = self.client.post(
                    url, {"identifier": "shared@school.edu"}, format="json"
                )

        self.assertEqual(inactive_res.status_code, 200)
        self.assertEqual(blank_res.status_code, 200)
        self.assertEqual(dup_res.status_code, 200)
        self.assertEqual(inactive_res.data["detail"], unknown_res.data["detail"])
        self.assertEqual(blank_res.data["detail"], unknown_res.data["detail"])
        self.assertEqual(dup_res.data["detail"], unknown_res.data["detail"])
        self.assertGreaterEqual(len(logs.output), 3)
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(PasswordResetChallenge.objects.count(), 0)

    def test_request_enforces_60s_cooldown_and_supersedes_prior_challenge_after_cooldown(self):
        url = reverse("api_v1_auth:password_reset_request")
        with self.captureOnCommitCallbacks(execute=True):
            first_res = self.client.post(
                url, {"identifier": "recovery.student@school.edu"}, format="json"
            )
            immediate_res = self.client.post(
                url, {"identifier": "recovery.student@school.edu"}, format="json"
            )

        self.assertEqual(first_res.status_code, 200)
        self.assertEqual(immediate_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(PasswordResetChallenge.objects.filter(user=self.user).count(), 1)

        first_challenge = PasswordResetChallenge.objects.get(user=self.user)
        PasswordResetChallenge.objects.filter(pk=first_challenge.pk).update(
            created_at=timezone.now() - datetime.timedelta(seconds=61)
        )

        with self.captureOnCommitCallbacks(execute=True):
            second_res = self.client.post(
                url, {"identifier": "recovery.student@school.edu"}, format="json"
            )

        self.assertEqual(second_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        first_challenge.refresh_from_db()
        self.assertIsNotNone(first_challenge.invalidated_at)
        self.assertEqual(
            PasswordResetChallenge.objects.filter(
                user=self.user, invalidated_at__isnull=True
            ).count(),
            1,
        )

    def test_request_enforces_per_user_hourly_cap(self):
        url = reverse("api_v1_auth:password_reset_request")
        for idx in range(5):
            cache.clear()
            PasswordResetChallenge.objects.filter(user=self.user).update(
                created_at=timezone.now() - datetime.timedelta(minutes=5 - idx)
            )
            with self.captureOnCommitCallbacks(execute=True):
                res = self.client.post(
                    url, {"identifier": "recovery.student@school.edu"}, format="json"
                )
                self.assertEqual(res.status_code, 200)

        self.assertEqual(len(mail.outbox), 5)
        cache.clear()
        PasswordResetChallenge.objects.filter(user=self.user).update(
            created_at=timezone.now() - datetime.timedelta(minutes=2)
        )
        with self.captureOnCommitCallbacks(execute=True):
            sixth_res = self.client.post(
                url, {"identifier": "recovery.student@school.edu"}, format="json"
            )

        self.assertEqual(sixth_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 5)
        self.assertEqual(PasswordResetChallenge.objects.filter(user=self.user).count(), 5)

    def test_request_enforces_ip_rate_limit(self):
        url = reverse("api_v1_auth:password_reset_request")
        for _ in range(5):
            res = self.client.post(
                url, {"identifier": "nobody@school.edu"}, format="json"
            )
            self.assertEqual(res.status_code, 200)

        throttled_res = self.client.post(
            url, {"identifier": "nobody@school.edu"}, format="json"
        )
        self.assertEqual(throttled_res.status_code, 429)


class PasswordResetVerifyApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="verify_student",
            email="verify.student@school.edu",
            password="InitialPassword123!",
        )

    def tearDown(self):
        cache.clear()

    def _wrong_code(self, code: str) -> str:
        return "000000" if code != "000000" else "999999"

    def _request_code(self, identifier: str = "verify.student@school.edu") -> str:
        url = reverse("api_v1_auth:password_reset_request")
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(url, {"identifier": identifier}, format="json")
        self.assertEqual(res.status_code, 200)
        msg = mail.outbox[-1]
        match = re.search(r"\b(\d{6})\b", msg.body)
        self.assertIsNotNone(match, f"Expected 6-digit code in email body: {msg.body}")
        return match.group(1)

    def test_verify_rejects_missing_or_malformed_payload(self):
        url = reverse("api_v1_auth:password_reset_verify")
        for payload in (
            {},
            {"identifier": "   ", "code": "123456"},
            {"identifier": "verify.student@school.edu", "code": ""},
            {"identifier": "verify.student@school.edu", "code": "12345"},
            {"identifier": "verify.student@school.edu", "code": "12345a"},
        ):
            with self.subTest(payload=payload):
                res = self.client.post(url, payload, format="json")
                self.assertEqual(res.status_code, 400)

    def test_verify_valid_code_mints_hashed_reset_token_and_marks_verified(self):
        code = self._request_code()
        url = reverse("api_v1_auth:password_reset_verify")
        res = self.client.post(
            url,
            {"identifier": "  VERIFY.STUDENT@SCHOOL.EDU ", "code": code},
            format="json",
        )

        self.assertEqual(res.status_code, 200)
        self.assertIn("reset_token", res.data)
        token = res.data["reset_token"]
        self.assertGreaterEqual(len(token), 32)

        challenge = PasswordResetChallenge.objects.get(user=self.user)
        self.assertIsNotNone(challenge.verified_at)
        self.assertIsNotNone(challenge.reset_token_hash)
        self.assertNotIn(token, challenge.reset_token_hash)
        self.assertIsNotNone(challenge.reset_token_expires_at)
        self.assertGreater(challenge.reset_token_expires_at, timezone.now())

    def test_verify_wrong_code_increments_attempts_and_returns_generic_error(self):
        code = self._request_code()
        wrong_code = self._wrong_code(code)
        url = reverse("api_v1_auth:password_reset_verify")
        res = self.client.post(
            url,
            {"identifier": "verify.student@school.edu", "code": wrong_code},
            format="json",
        )

        self.assertEqual(res.status_code, 400)
        self.assertIn("detail", res.data)
        challenge = PasswordResetChallenge.objects.get(user=self.user)
        self.assertEqual(challenge.attempts, 1)
        self.assertIsNone(challenge.verified_at)
        self.assertIsNone(challenge.invalidated_at)

    def test_verify_locks_challenge_after_five_failed_attempts(self):
        code = self._request_code()
        wrong_code = self._wrong_code(code)
        url = reverse("api_v1_auth:password_reset_verify")

        for expected_attempts in range(1, 6):
            res = self.client.post(
                url,
                {"identifier": "verify.student@school.edu", "code": wrong_code},
                format="json",
            )
            self.assertEqual(res.status_code, 400)
            challenge = PasswordResetChallenge.objects.get(user=self.user)
            self.assertEqual(challenge.attempts, expected_attempts)

        challenge = PasswordResetChallenge.objects.get(user=self.user)
        self.assertIsNotNone(challenge.invalidated_at)

        sixth_res = self.client.post(
            url,
            {"identifier": "verify.student@school.edu", "code": code},
            format="json",
        )
        self.assertEqual(sixth_res.status_code, 400)
        self.assertEqual(sixth_res.data["detail"], res.data["detail"])
        challenge.refresh_from_db()
        self.assertIsNone(challenge.verified_at)

    def test_verify_rejects_expired_challenge(self):
        code = self._request_code()
        PasswordResetChallenge.objects.filter(user=self.user).update(
            expires_at=timezone.now() - datetime.timedelta(seconds=1)
        )
        url = reverse("api_v1_auth:password_reset_verify")
        res = self.client.post(
            url,
            {"identifier": "verify.student@school.edu", "code": code},
            format="json",
        )

        self.assertEqual(res.status_code, 400)
        self.assertIn("detail", res.data)
        challenge = PasswordResetChallenge.objects.get(user=self.user)
        self.assertIsNone(challenge.verified_at)

    def test_verify_rejects_replay_of_already_verified_code(self):
        code = self._request_code()
        url = reverse("api_v1_auth:password_reset_verify")
        first_res = self.client.post(
            url,
            {"identifier": "verify_student", "code": code},
            format="json",
        )
        self.assertEqual(first_res.status_code, 200)

        replay_res = self.client.post(
            url,
            {"identifier": "verify_student", "code": code},
            format="json",
        )
        self.assertEqual(replay_res.status_code, 400)
        self.assertIn("detail", replay_res.data)

    def test_verify_rejects_superseded_challenge_and_accepts_latest(self):
        first_code = self._request_code()
        first_challenge = PasswordResetChallenge.objects.get(user=self.user)
        PasswordResetChallenge.objects.filter(pk=first_challenge.pk).update(
            created_at=timezone.now() - datetime.timedelta(seconds=61)
        )

        second_code = self._request_code()
        url = reverse("api_v1_auth:password_reset_verify")

        if first_code != second_code:
            superseded_res = self.client.post(
                url,
                {"identifier": "verify.student@school.edu", "code": first_code},
                format="json",
            )
            self.assertEqual(superseded_res.status_code, 400)

        latest_res = self.client.post(
            url,
            {"identifier": "verify.student@school.edu", "code": second_code},
            format="json",
        )
        self.assertEqual(latest_res.status_code, 200)
        self.assertIn("reset_token", latest_res.data)

    def test_verify_unknown_identifier_matches_generic_error_detail(self):
        code = self._request_code()
        wrong_code = self._wrong_code(code)
        url = reverse("api_v1_auth:password_reset_verify")

        wrong_res = self.client.post(
            url,
            {"identifier": "verify.student@school.edu", "code": wrong_code},
            format="json",
        )
        unknown_res = self.client.post(
            url,
            {"identifier": "nobody@school.edu", "code": "123456"},
            format="json",
        )

        self.assertEqual(wrong_res.status_code, 400)
        self.assertEqual(unknown_res.status_code, 400)
        self.assertEqual(unknown_res.data["detail"], wrong_res.data["detail"])

    def test_verify_enforces_ip_rate_limit(self):
        url = reverse("api_v1_auth:password_reset_verify")
        for _ in range(15):
            res = self.client.post(
                url,
                {"identifier": "nobody@school.edu", "code": "123456"},
                format="json",
            )
            self.assertEqual(res.status_code, 400)

        throttled_res = self.client.post(
            url,
            {"identifier": "nobody@school.edu", "code": "123456"},
            format="json",
        )
        self.assertEqual(throttled_res.status_code, 429)


class PasswordResetConfirmApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.old_password = "InitialPassword123!"
        self.user = User.objects.create_user(
            username="confirm_student",
            email="confirm.student@school.edu",
            password=self.old_password,
        )

    def tearDown(self):
        cache.clear()

    def _verify_and_get_reset_token(self) -> str:
        req_url = reverse("api_v1_auth:password_reset_request")
        with self.captureOnCommitCallbacks(execute=True):
            req_res = self.client.post(
                req_url, {"identifier": "confirm.student@school.edu"}, format="json"
            )
        self.assertEqual(req_res.status_code, 200)
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match)
        code = match.group(1)

        verify_url = reverse("api_v1_auth:password_reset_verify")
        verify_res = self.client.post(
            verify_url,
            {"identifier": "confirm.student@school.edu", "code": code},
            format="json",
        )
        self.assertEqual(verify_res.status_code, 200)
        return verify_res.data["reset_token"]

    def test_confirm_rejects_missing_or_blank_payload(self):
        url = reverse("api_v1_auth:password_reset_confirm")
        for payload in (
            {},
            {"reset_token": "   ", "new_password": "NewStrongPassword99!"},
            {"reset_token": "some-token", "new_password": ""},
        ):
            with self.subTest(payload=payload):
                res = self.client.post(url, payload, format="json")
                self.assertEqual(res.status_code, 400)

    def test_confirm_full_3_step_flow_updates_password_and_revokes_all_refresh_tokens(self):
        token_url = reverse("api_v1_auth:token_obtain_pair")
        refresh_url = reverse("api_v1_auth:token_refresh")
        login_before_1 = self.client.post(
            token_url,
            {"username": self.user.username, "password": self.old_password},
            format="json",
        )
        login_before_2 = self.client.post(
            token_url,
            {"username": self.user.username, "password": self.old_password},
            format="json",
        )
        self.assertEqual(login_before_1.status_code, 200)
        self.assertEqual(login_before_2.status_code, 200)
        prior_refresh_1 = login_before_1.data["refresh"]
        prior_refresh_2 = login_before_2.data["refresh"]

        reset_token = self._verify_and_get_reset_token()

        # Create a stale unverified challenge alongside the verified one to check cleanup
        stale_challenge = PasswordResetChallenge.objects.create(
            user=self.user,
            code_salt="salt",
            code_hash="hash",
            expires_at=timezone.now() + datetime.timedelta(minutes=5),
        )

        confirm_url = reverse("api_v1_auth:password_reset_confirm")
        new_password = "FreshStrongPassword2026!"
        confirm_res = self.client.post(
            confirm_url,
            {"reset_token": reset_token, "new_password": new_password},
            format="json",
        )
        self.assertEqual(confirm_res.status_code, 200)
        self.assertIn("detail", confirm_res.data)

        verified_challenge = PasswordResetChallenge.objects.filter(
            user=self.user, verified_at__isnull=False
        ).first()
        self.assertIsNotNone(verified_challenge.used_at)
        stale_challenge.refresh_from_db()
        self.assertIsNotNone(stale_challenge.invalidated_at)

        old_login = self.client.post(
            token_url,
            {"username": self.user.username, "password": self.old_password},
            format="json",
        )
        self.assertEqual(old_login.status_code, 401)

        new_login = self.client.post(
            token_url,
            {"username": self.user.username, "password": new_password},
            format="json",
        )
        self.assertEqual(new_login.status_code, 200)
        self.assertIn("access", new_login.data)

        for prior_refresh in (prior_refresh_1, prior_refresh_2):
            prior_refresh_res = self.client.post(
                refresh_url, {"refresh": prior_refresh}, format="json"
            )
            self.assertEqual(prior_refresh_res.status_code, 401)

        outstanding_ids = set(
            OutstandingToken.objects.filter(user=self.user)
            .exclude(token=new_login.data["refresh"])
            .values_list("id", flat=True)
        )
        self.assertTrue(outstanding_ids)
        self.assertEqual(
            BlacklistedToken.objects.filter(token_id__in=outstanding_ids).count(),
            len(outstanding_ids),
        )

    def test_confirm_weak_password_returns_field_errors_without_burning_token(self):
        reset_token = self._verify_and_get_reset_token()
        url = reverse("api_v1_auth:password_reset_confirm")

        for weak in ("short", "password123", "123456789", "confirm_student1"):
            with self.subTest(weak=weak):
                res = self.client.post(
                    url,
                    {"reset_token": reset_token, "new_password": weak},
                    format="json",
                )
                self.assertEqual(res.status_code, 400)
                self.assertIn("new_password", res.data)

        retry_res = self.client.post(
            url,
            {
                "reset_token": reset_token,
                "new_password": "StrongEnoughRetry99!",
            },
            format="json",
        )
        self.assertEqual(retry_res.status_code, 200)

    def test_confirm_rejects_unknown_expired_and_replayed_tokens(self):
        url = reverse("api_v1_auth:password_reset_confirm")

        unknown_res = self.client.post(
            url,
            {"reset_token": "unknown-reset-token", "new_password": "ValidPassword99!"},
            format="json",
        )
        self.assertEqual(unknown_res.status_code, 400)
        self.assertIn("detail", unknown_res.data)

        expired_token = self._verify_and_get_reset_token()
        PasswordResetChallenge.objects.filter(user=self.user).update(
            reset_token_expires_at=timezone.now() - datetime.timedelta(seconds=1)
        )
        expired_res = self.client.post(
            url,
            {"reset_token": expired_token, "new_password": "ValidPassword99!"},
            format="json",
        )
        self.assertEqual(expired_res.status_code, 400)
        self.assertIn("detail", expired_res.data)

        # Advance created_at beyond 60s cooldown to issue a fresh challenge
        PasswordResetChallenge.objects.filter(user=self.user).update(
            created_at=timezone.now() - datetime.timedelta(seconds=61)
        )
        fresh_token = self._verify_and_get_reset_token()
        first_res = self.client.post(
            url,
            {"reset_token": fresh_token, "new_password": "ValidPassword99!"},
            format="json",
        )
        self.assertEqual(first_res.status_code, 200)

        replay_res = self.client.post(
            url,
            {"reset_token": fresh_token, "new_password": "AnotherValidPassword99!"},
            format="json",
        )
        self.assertEqual(replay_res.status_code, 400)
        self.assertIn("detail", replay_res.data)

    def test_confirm_enforces_ip_rate_limit(self):
        url = reverse("api_v1_auth:password_reset_confirm")
        for _ in range(10):
            res = self.client.post(
                url,
                {
                    "reset_token": "unknown-reset-token",
                    "new_password": "ValidPassword99!",
                },
                format="json",
            )
            self.assertEqual(res.status_code, 400)

        throttled_res = self.client.post(
            url,
            {
                "reset_token": "unknown-reset-token",
                "new_password": "ValidPassword99!",
            },
            format="json",
        )
        self.assertEqual(throttled_res.status_code, 429)

    def test_confirm_batched_revocation_handles_already_blacklisted_tokens(self):
        token_url = reverse("api_v1_auth:token_obtain_pair")
        refresh_url = reverse("api_v1_auth:token_refresh")

        tokens = []
        for _ in range(3):
            res = self.client.post(
                token_url,
                {"username": self.user.username, "password": self.old_password},
                format="json",
            )
            self.assertEqual(res.status_code, 200)
            tokens.append(res.data["refresh"])

        # Pre-blacklist the first refresh token to verify bulk_create ignores conflicts
        RefreshToken(tokens[0]).blacklist()

        reset_token = self._verify_and_get_reset_token()
        confirm_url = reverse("api_v1_auth:password_reset_confirm")
        new_password = "BatchedResetPassword2026!"
        confirm_res = self.client.post(
            confirm_url,
            {"reset_token": reset_token, "new_password": new_password},
            format="json",
        )
        self.assertEqual(confirm_res.status_code, 200)

        for prior_refresh in tokens:
            res = self.client.post(refresh_url, {"refresh": prior_refresh}, format="json")
            self.assertEqual(res.status_code, 401)

        login_res = self.client.post(
            token_url,
            {"username": self.user.username, "password": new_password},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertIn("access", login_res.data)
