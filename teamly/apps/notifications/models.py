# teamly/apps/notifications/models.py

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Reminder(models.Model):
    class Channel(models.TextChoices):
        IN_APP = "IN_APP", "In app"
        EMAIL = "EMAIL", "Email"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reminders",
    )
    assignment = models.ForeignKey(
        "assignments.Assignment",
        on_delete=models.CASCADE,
        related_name="reminders",
    )
    remind_at = models.DateTimeField()
    channel = models.CharField(
        max_length=10, choices=Channel.choices, default=Channel.IN_APP
    )
    is_sent = models.BooleanField(default=False)

    class Meta:
        db_table = "reminder"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "assignment"],
                condition=Q(is_sent=False),
                name="uniq_unsent_reminder_per_user_assignment",
            )
        ]
        indexes = [
            models.Index(fields=["user", "is_sent", "remind_at"], name="rem_user_sent_at_idx"),
        ]

    def __str__(self):
        return f"Reminder for {self.assignment.title} at {self.remind_at}"


class NotificationLog(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_logs",
    )
    assignment = models.ForeignKey(
        "assignments.Assignment",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notification_logs",
    )
    kind = models.CharField(max_length=20)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notification_log"
        indexes = [
            models.Index(fields=["user", "-sent_at"], name="nlog_user_sent_idx"),
        ]

    def __str__(self):
        return f"{self.kind} to {self.user.username}"


class NotificationPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preference",
    )
    new_assignment = models.BooleanField(default=True)
    deadline_enabled = models.BooleanField(default=True)
    lead_hours = models.IntegerField(
        default=24,
        validators=[MinValueValidator(1), MaxValueValidator(168)],
    )

    class Meta:
        db_table = "notification_preference"

    def __str__(self):
        return f"Notification preference for {self.user.username}"


class DevicePushToken(models.Model):
    class Platform(models.TextChoices):
        ANDROID = "ANDROID", "Android"
        IOS = "IOS", "iOS"
        WEB = "WEB", "Web"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="device_push_tokens",
    )
    token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(
        max_length=16, choices=Platform.choices, default=Platform.ANDROID
    )
    is_active = models.BooleanField(default=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "device_push_token"
        indexes = [
            models.Index(fields=["user", "is_active"], name="dpt_user_active_idx"),
        ]

    def __str__(self):
        return f"{self.platform} token for {self.user.username}"

