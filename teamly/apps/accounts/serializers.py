from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password as django_validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from .models import AccountPreference


class AccountPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountPreference
        fields = ("theme",)

    def validate_theme(self, value):
        if value not in AccountPreference.ThemeMode.values:
            raise serializers.ValidationError(
                f"Invalid theme mode. Choose from {AccountPreference.ThemeMode.values}"
            )
        return value


class RegisterSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(required=True, allow_blank=False)
    password = serializers.CharField(write_only=True, min_length=8)
    access = serializers.CharField(read_only=True)
    refresh = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = ("id", "username", "email", "password", "access", "refresh")

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                "An account with this email address already exists."
            )
        return normalized

    def validate(self, attrs):
        candidate = User(
            username=attrs.get("username", ""),
            email=attrs.get("email", ""),
        )
        try:
            django_validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"],
        )
        refresh = RefreshToken.for_user(user)
        user.access = str(refresh.access_token)
        user.refresh = str(refresh)
        return user


class PasswordResetRequestSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=254,
    )


class PasswordResetVerifySerializer(serializers.Serializer):
    identifier = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=254,
    )
    code = serializers.RegexField(
        r"^\d{6}$",
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        error_messages={"invalid": "Enter a valid 6-digit verification code."},
    )


class PasswordResetConfirmSerializer(serializers.Serializer):
    reset_token = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=256,
    )
    new_password = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=False,
        write_only=True,
        max_length=128,
    )
