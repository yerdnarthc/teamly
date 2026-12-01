import datetime
import hashlib
import hmac
import logging
import secrets

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)

from .models import PasswordResetChallenge
from .tasks import send_transactional_email

logger = logging.getLogger(__name__)
User = get_user_model()

OTP_TTL_MINUTES = 10
RESEND_COOLDOWN_SECONDS = 60
MAX_CHALLENGES_PER_HOUR = 5
MAX_OTP_ATTEMPTS = 5
RESET_TOKEN_TTL_MINUTES = 10
GENERIC_RESET_REQUEST_DETAIL = (
    "If an account exists for that email or username, "
    "a 6-digit verification code has been sent."
)
GENERIC_INVALID_OR_EXPIRED_CODE_DETAIL = "Invalid or expired verification code."
GENERIC_INVALID_OR_EXPIRED_TOKEN_DETAIL = (
    "Reset session expired or invalid. Please request a new code."
)
PASSWORD_RESET_SUCCESS_DETAIL = (
    "Your password has been reset. Please sign in with your new password."
)


class InvalidResetCodeError(Exception):
    pass


class InvalidResetTokenError(Exception):
    pass


class WeakResetPasswordError(Exception):
    def __init__(self, messages):
        self.messages = list(messages)
        super().__init__(self.messages[0] if self.messages else "Invalid password.")


def hash_reset_code(code: str, salt: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        f"{salt}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def hash_reset_token(token: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        f"reset-token:{token}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def resolve_recovery_user(identifier: str):
    cleaned = identifier.strip()
    if not cleaned:
        return None

    if "@" in cleaned:
        matches = list(User.objects.filter(email__iexact=cleaned)[:2])
        if len(matches) > 1:
            logger.warning(
                "Password reset skipped: multiple accounts match email %r.", cleaned
            )
            return None
        user = matches[0] if matches else None
    else:
        user = User.objects.filter(username__iexact=cleaned).first()

    if user is None:
        return None

    if not user.is_active:
        logger.warning(
            "Password reset skipped: user %s is inactive.", user.pk
        )
        return None

    if not user.email or not user.email.strip():
        logger.warning(
            "Password reset skipped: user %s has no registered email.", user.pk
        )
        return None

    return user


def request_password_reset(identifier: str) -> None:
    user = resolve_recovery_user(identifier)
    if user is None:
        return

    now = timezone.now()
    cooldown_cutoff = now - datetime.timedelta(seconds=RESEND_COOLDOWN_SECONDS)
    hourly_cutoff = now - datetime.timedelta(hours=1)

    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        if not locked_user.is_active or not locked_user.email.strip():
            return

        if PasswordResetChallenge.objects.filter(
            user=locked_user, created_at__gt=cooldown_cutoff
        ).exists():
            return

        if (
            PasswordResetChallenge.objects.filter(
                user=locked_user, created_at__gte=hourly_cutoff
            ).count()
            >= MAX_CHALLENGES_PER_HOUR
        ):
            return

        PasswordResetChallenge.objects.filter(
            user=locked_user,
            used_at__isnull=True,
            invalidated_at__isnull=True,
        ).update(invalidated_at=now)

        code = f"{secrets.randbelow(1_000_000):06d}"
        salt = secrets.token_hex(16)
        PasswordResetChallenge.objects.create(
            user=locked_user,
            code_salt=salt,
            code_hash=hash_reset_code(code, salt),
            expires_at=now + datetime.timedelta(minutes=OTP_TTL_MINUTES),
        )

        context = {
            "username": locked_user.username,
            "code": code,
            "expires_minutes": OTP_TTL_MINUTES,
        }
        plain_body = render_to_string(
            "accounts/emails/password_reset_code.txt", context
        )
        html_body = render_to_string(
            "accounts/emails/password_reset_code.html", context
        )
        recipient = locked_user.email.strip()

        transaction.on_commit(
            lambda: send_transactional_email.delay(
                subject="Your Teamly password reset code",
                body=plain_body,
                html_body=html_body,
                to_email=recipient,
            )
        )


def verify_password_reset_code(identifier: str, code: str) -> str:
    user = resolve_recovery_user(identifier)
    if user is None:
        raise InvalidResetCodeError(GENERIC_INVALID_OR_EXPIRED_CODE_DETAIL)

    now = timezone.now()
    reset_token: str | None = None

    with transaction.atomic():
        challenge = (
            PasswordResetChallenge.objects.select_for_update()
            .filter(
                user=user,
                invalidated_at__isnull=True,
                verified_at__isnull=True,
                used_at__isnull=True,
            )
            .order_by("-created_at")
            .first()
        )
        if (
            challenge is not None
            and challenge.expires_at > now
            and challenge.attempts < MAX_OTP_ATTEMPTS
        ):
            expected_hash = hash_reset_code(code, challenge.code_salt)
            if hmac.compare_digest(expected_hash, challenge.code_hash):
                reset_token = secrets.token_urlsafe(32)
                challenge.verified_at = now
                challenge.reset_token_hash = hash_reset_token(reset_token)
                challenge.reset_token_expires_at = now + datetime.timedelta(
                    minutes=RESET_TOKEN_TTL_MINUTES
                )
                challenge.save(
                    update_fields=[
                        "verified_at",
                        "reset_token_hash",
                        "reset_token_expires_at",
                    ]
                )
            else:
                challenge.attempts += 1
                update_fields = ["attempts"]
                if challenge.attempts >= MAX_OTP_ATTEMPTS:
                    challenge.invalidated_at = now
                    update_fields.append("invalidated_at")
                challenge.save(update_fields=update_fields)

    # Raise outside atomic() so failed-attempt increments and lockout persist.
    if reset_token is None:
        raise InvalidResetCodeError(GENERIC_INVALID_OR_EXPIRED_CODE_DETAIL)

    return reset_token


def confirm_password_reset(reset_token: str, new_password: str) -> None:
    token_hash = hash_reset_token(reset_token)
    now = timezone.now()

    with transaction.atomic():
        challenge = (
            PasswordResetChallenge.objects.select_for_update()
            .filter(
                reset_token_hash=token_hash,
                verified_at__isnull=False,
                used_at__isnull=True,
                invalidated_at__isnull=True,
            )
            .first()
        )
        if (
            challenge is None
            or challenge.reset_token_expires_at is None
            or challenge.reset_token_expires_at <= now
        ):
            raise InvalidResetTokenError(GENERIC_INVALID_OR_EXPIRED_TOKEN_DETAIL)

        user = User.objects.select_for_update().get(pk=challenge.user_id)
        if not user.is_active:
            raise InvalidResetTokenError(GENERIC_INVALID_OR_EXPIRED_TOKEN_DETAIL)

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            raise WeakResetPasswordError(exc.messages) from exc

        user.set_password(new_password)
        user.save(update_fields=["password"])

        challenge.used_at = now
        challenge.save(update_fields=["used_at"])

        PasswordResetChallenge.objects.filter(
            user=user,
            used_at__isnull=True,
            invalidated_at__isnull=True,
        ).exclude(pk=challenge.pk).update(invalidated_at=now)

        BlacklistedToken.objects.bulk_create(
            [
                BlacklistedToken(token=outstanding)
                for outstanding in OutstandingToken.objects.filter(user=user)
            ],
            ignore_conflicts=True,
        )
