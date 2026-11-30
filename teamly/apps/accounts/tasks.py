import logging

from celery import shared_task
from django.conf import settings
from django.core.mail import EmailMultiAlternatives

logger = logging.getLogger(__name__)


@shared_task(
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_jitter=True,
    max_retries=3,
)
def send_transactional_email(
    *,
    subject: str,
    body: str,
    to_email: str,
    html_body: str | None = None,
) -> int:
    message = EmailMultiAlternatives(
        subject=subject,
        body=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[to_email],
    )
    if html_body:
        message.attach_alternative(html_body, "text/html")
    sent = message.send(fail_silently=False)
    anymail_status = getattr(message, "anymail_status", None)
    message_id = getattr(anymail_status, "message_id", None)
    recipient_domain = to_email.rsplit("@", 1)[-1] if "@" in to_email else "unknown"
    logger.info(
        "Transactional email sent via %s (recipient_domain=%s, message_id=%s)",
        settings.EMAIL_BACKEND,
        recipient_domain,
        message_id or "n/a",
    )
    return sent
