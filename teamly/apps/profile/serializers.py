from rest_framework import serializers

from apps.sync.microsoft_oauth import serialize_microsoft_account_status
from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.CharField(source="user.email", read_only=True)
    microsoft_account = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            "username",
            "email",
            "first_name",
            "middle_name",
            "last_name",
            "bio",
            "microsoft_account",
        )

    def get_microsoft_account(self, obj):
        ms_account = getattr(obj.user, "microsoft_account", None)
        return serialize_microsoft_account_status(ms_account)
