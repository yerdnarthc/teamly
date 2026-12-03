from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import NotificationPreference
from .serializers import (
    DevicePushTokenDeactivateSerializer,
    DevicePushTokenSerializer,
    NotificationPreferenceSerializer,
)
from .services import (
    deactivate_device_push_token,
    dismiss_user_reminder,
    get_notification_history,
    register_device_push_token,
    reschedule_user_reminders,
)


class ApiNotificationPreferenceView(generics.RetrieveUpdateAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = NotificationPreferenceSerializer

    def get_object(self):
        pref, _ = NotificationPreference.objects.get_or_create(user=self.request.user)
        return pref

    def perform_update(self, serializer):
        prev_enabled = serializer.instance.deadline_enabled
        prev_lead = serializer.instance.lead_hours
        updated = serializer.save()
        if updated.deadline_enabled != prev_enabled or updated.lead_hours != prev_lead:
            reschedule_user_reminders(self.request.user)


class NotificationHistoryApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        """
        Returns scheduled upcoming reminders and historical notification delivery logs
        scoped to the authenticated student.
        """
        payload = get_notification_history(request.user)
        return Response(payload, status=status.HTTP_200_OK)


class ReminderDismissApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk):
        """Dismisses/cancels a scheduled reminder owned by the authenticated user."""
        if not dismiss_user_reminder(request.user, pk):
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DevicePushTokenApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        """Registers, reactivates, or reassigns an Expo push token for the authenticated user."""
        serializer = DevicePushTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record, created = register_device_push_token(
            request.user,
            token=serializer.validated_data["token"],
            platform=serializer.validated_data["platform"],
        )
        return Response(
            {
                "id": record.id,
                "token": record.token,
                "platform": record.platform,
                "is_active": record.is_active,
                "last_seen_at": record.last_seen_at,
                "created_at": record.created_at,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request):
        """Deactivates a push token owned by the authenticated user on logout."""
        raw_token = (
            request.data.get("token")
            if isinstance(request.data, dict) and "token" in request.data
            else request.query_params.get("token", "")
        )
        serializer = DevicePushTokenDeactivateSerializer(data={"token": raw_token})
        serializer.is_valid(raise_exception=True)
        deactivate_device_push_token(
            request.user, token=serializer.validated_data["token"]
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
