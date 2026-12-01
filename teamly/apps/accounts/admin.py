from django.contrib import admin

from .models import MicrosoftAccount, PasswordResetChallenge


@admin.register(MicrosoftAccount)
class MicrosoftAccountAdmin(admin.ModelAdmin):
    exclude = ("encrypted_access_token", "encrypted_refresh_token")
    list_display = (
        "id",
        "user",
        "tenant_id",
        "needs_reconnect",
        "token_expires_at",
        "connected_at",
    )
    readonly_fields = (
        "user",
        "teams_user_id",
        "tenant_id",
        "scopes_granted",
        "token_expires_at",
        "connected_at",
    )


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
