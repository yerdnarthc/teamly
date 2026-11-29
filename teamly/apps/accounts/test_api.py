from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.core import mail
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken


class JwtAuthApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.username = "api_student"
        self.password = "SecureStudent123!"
        self.user = User.objects.create_user(
            username=self.username, password=self.password, email="student@school.edu"
        )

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
