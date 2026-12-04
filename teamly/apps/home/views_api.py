import ssl

import redis
from django.conf import settings
from django.db import connection
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView


def _check_database() -> str:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return "ok"
    except Exception:
        return "error"


def _check_broker() -> str:
    broker_url = (getattr(settings, "CELERY_BROKER_URL", "") or "").strip()
    if not broker_url:
        return "disabled"

    kwargs: dict = {
        "socket_connect_timeout": 2,
        "socket_timeout": 2,
    }
    if broker_url.startswith("rediss://") and "ssl_cert_reqs" not in broker_url:
        kwargs["ssl_cert_reqs"] = ssl.CERT_REQUIRED

    client = None
    try:
        client = redis.Redis.from_url(broker_url, **kwargs)
        client.ping()
        return "ok"
    except Exception:
        return "error"
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass


class ApiHealthView(APIView):
    """Unauthenticated readiness probe verifying database and Redis broker connectivity."""

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        db_status = _check_database()
        broker_status = _check_broker()
        healthy = db_status == "ok" and broker_status in {"ok", "disabled"}
        http_status = (
            status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE
        )
        return Response(
            {
                "status": "ok" if healthy else "error",
                "db": db_status,
                "broker": broker_status,
            },
            status=http_status,
        )
