from rest_framework import serializers

from .models import DevicePushToken, NotificationPreference


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = ("deadline_enabled", "lead_hours", "new_assignment")


class DevicePushTokenSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=255, allow_blank=False)
    platform = serializers.ChoiceField(
        choices=DevicePushToken.Platform.choices,
        default=DevicePushToken.Platform.ANDROID,
    )

    def to_internal_value(self, data):
        if isinstance(data, dict) and isinstance(data.get("platform"), str):
            data = {**data, "platform": data["platform"].strip().upper()}
        return super().to_internal_value(data)


class DevicePushTokenDeactivateSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=255, allow_blank=False)
