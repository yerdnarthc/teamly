from django.contrib import admin

from .models import PasswordResetChallenge


@admin.register(PasswordResetChallenge)
class PasswordResetChallengeAdmin(admin.ModelAdmin):
    exclude = ("code_salt", "code_hash", "reset_token_hash")
    list_display = (
        "id",
        "user",
        "attempts",
        "expires_at",
        "verified_at",
        "used_at",
        "invalidated_at",
        "created_at",
    )
    readonly_fields = (
        "user",
        "attempts",
        "expires_at",
        "verified_at",
        "reset_token_expires_at",
        "used_at",
        "invalidated_at",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
