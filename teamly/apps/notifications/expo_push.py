import json
import logging
import urllib.error
import urllib.request
from typing import Callable

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_PUSH_BATCH_SIZE = 100
EXPO_PUSH_TIMEOUT_SECONDS = 10


class ExpoPushTransientError(Exception):
    """Raised on transient network or 5xx/429 errors from Expo Push Service."""


def _default_expo_transport(messages: list[dict]) -> list[dict]:
    """Sends a batch of Expo push messages using stdlib urllib.request."""
    payload = json.dumps(messages).encode("utf-8")
    req = urllib.request.Request(
        EXPO_PUSH_URL,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=EXPO_PUSH_TIMEOUT_SECONDS) as resp:
            raw_body = resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        if exc.code == 429 or exc.code >= 500:
            raise ExpoPushTransientError(
                f"Expo Push transient HTTP {exc.code}"
            ) from exc
        logger.warning("Expo Push rejected batch with HTTP %s", exc.code)
        return []
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ExpoPushTransientError(f"Expo Push network error: {exc}") from exc

    try:
        parsed = json.loads(raw_body)
    except json.JSONDecodeError as exc:
        raise ExpoPushTransientError("Invalid JSON response from Expo Push") from exc

    data = parsed.get("data")
    if not isinstance(data, list):
        raise ExpoPushTransientError("Unexpected Expo Push response shape")
    return data


def send_expo_push_messages(
    messages: list[dict],
    *,
    transport: Callable[[list[dict]], list[dict]] | None = None,
) -> tuple[int, list[str]]:
    """
    Sends Expo push messages in batches of 100.
    Returns `(sent_count, invalid_tokens)` where `invalid_tokens` are tokens
    whose Expo ticket reported `DeviceNotRegistered`.
    """
    if not messages:
        return 0, []

    send_fn = transport or _default_expo_transport
    sent_count = 0
    invalid_tokens: list[str] = []

    for idx in range(0, len(messages), EXPO_PUSH_BATCH_SIZE):
        batch = messages[idx : idx + EXPO_PUSH_BATCH_SIZE]
        tickets = send_fn(batch)
        for msg, ticket in zip(batch, tickets):
            if not isinstance(ticket, dict):
                continue
            if ticket.get("status") == "ok":
                sent_count += 1
            elif ticket.get("status") == "error":
                details = ticket.get("details") or {}
                if details.get("error") == "DeviceNotRegistered":
                    token = msg.get("to")
                    if token:
                        invalid_tokens.append(token)
                else:
                    logger.warning(
                        "Expo Push ticket error: %s",
                        ticket.get("message") or details.get("error"),
                    )

    return sent_count, invalid_tokens
