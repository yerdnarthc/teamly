import datetime

from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from .demo_sandbox import SANDBOX_ACTIONS


class FlexibleTimestampField(serializers.Field):
    """Accepts ISO-8601 datetime strings or Unix epoch seconds/milliseconds."""

    default_error_messages = {
        "invalid": "Provide a valid ISO-8601 timestamp or Unix epoch seconds/milliseconds.",
    }

    def to_internal_value(self, data):
        if isinstance(data, bool):
            self.fail("invalid")

        if isinstance(data, (int, float)):
            seconds = data / 1000.0 if abs(data) > 1e11 else float(data)
            try:
                return datetime.datetime.fromtimestamp(seconds, tz=datetime.timezone.utc)
            except (OverflowError, OSError, ValueError):
                self.fail("invalid")

        if isinstance(data, str):
            stripped = data.strip()
            if not stripped:
                self.fail("invalid")
            if stripped.isdigit():
                return self.to_internal_value(int(stripped))
            dt = parse_datetime(stripped)
            if dt is not None:
                if timezone.is_naive(dt):
                    dt = timezone.make_aware(dt, timezone.get_current_timezone())
                return dt

        self.fail("invalid")

    def to_representation(self, value):
        return value.isoformat() if value is not None else None


class NotificationIngestSerializer(serializers.Serializer):
    notification_key = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=""
    )
    posted_at = FlexibleTimestampField(required=True)
    title = serializers.CharField(max_length=300, trim_whitespace=True, required=True)
    body = serializers.CharField(max_length=2000, trim_whitespace=True, required=True)
    sub_text = serializers.CharField(
        max_length=300, required=False, allow_blank=True, allow_null=True, default=""
    )
    channel_id = serializers.CharField(
        max_length=120, required=False, allow_blank=True, allow_null=True, default=""
    )
    package_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True, allow_null=True, default=""
    )


class DemoSandboxMutateSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=SANDBOX_ACTIONS, required=True)
    seed = serializers.IntegerField(required=False, allow_null=True, default=None)
