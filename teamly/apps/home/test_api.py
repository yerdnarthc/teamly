from unittest.mock import MagicMock, patch

from django.db import OperationalError
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class HealthCheckApiTests(APITestCase):
    def test_health_returns_200_with_disabled_broker_when_unconfigured(self):
        with override_settings(CELERY_BROKER_URL=""):
            response = self.client.get(reverse("api_v1_health:health"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.json(),
            {"status": "ok", "db": "ok", "broker": "disabled"},
        )

    def test_health_returns_200_when_db_and_redis_broker_succeed(self):
        mock_client = MagicMock()
        mock_client.ping.return_value = True

        with override_settings(CELERY_BROKER_URL="redis://127.0.0.1:6379/0"):
            with patch("apps.home.views_api.redis.Redis.from_url", return_value=mock_client) as from_url:
                response = self.client.get(reverse("api_v1_health:health"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.json(),
            {"status": "ok", "db": "ok", "broker": "ok"},
        )
        from_url.assert_called_once()
        mock_client.ping.assert_called_once()
        mock_client.close.assert_called_once()

    def test_health_ignores_invalid_bearer_token(self):
        with override_settings(CELERY_BROKER_URL=""):
            response = self.client.get(
                reverse("api_v1_health:health"),
                HTTP_AUTHORIZATION="Bearer invalid-token-value",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_health_returns_503_without_secrets_when_db_fails(self):
        with override_settings(CELERY_BROKER_URL=""):
            with patch(
                "apps.home.views_api.connection.cursor",
                side_effect=OperationalError("password authentication failed for secret_user"),
            ):
                response = self.client.get(reverse("api_v1_health:health"))

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(
            response.json(),
            {"status": "error", "db": "error", "broker": "disabled"},
        )
        self.assertNotIn("secret_user", response.content.decode("utf-8"))

    def test_health_returns_503_without_secrets_when_broker_ping_fails(self):
        mock_client = MagicMock()
        mock_client.ping.side_effect = ConnectionError("rediss://user:topsecret@host:6379")

        with override_settings(CELERY_BROKER_URL="rediss://user:topsecret@host:6379"):
            with patch("apps.home.views_api.redis.Redis.from_url", return_value=mock_client):
                response = self.client.get(reverse("api_v1_health:health"))

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(
            response.json(),
            {"status": "error", "db": "ok", "broker": "error"},
        )
        self.assertNotIn("topsecret", response.content.decode("utf-8"))
