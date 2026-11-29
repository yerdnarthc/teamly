import datetime
import hashlib
import hmac
import logging
import secrets

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone

from .models import PasswordResetChallenge
from .tasks import send_transactional_email

logger = logging.getLogger(__name__)
User = get_user_model()

OTP_TTL_MINUTES = 10
RESEND_COOLDOWN_SECONDS = 60
MAX_CHALLENGES_PER_HOUR = 5
GENERIC_RESET_REQUEST_DETAIL = (
    "If an account exists for that email or username, "
    "a 6-digit verification code has been sent."
)


def hash_reset_code(code: str, salt: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        f"{salt}:{code}".encode("utf-8"),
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
