import calendar
import datetime
import re
from dataclasses import dataclass

from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

INTENT_CREATED = "CREATED"
INTENT_UPDATED = "UPDATED"
TEAMS_PACKAGE_NAME = "com.microsoft.teams"

_BLOCKED_CHANNEL_TOKENS = (
    "call",
    "chat",
    "1on1",
    "one_on_one",
    "direct_message",
    "mention",
    "reaction",
    "like",
    "meeting",
    "voicemail",
)

_BLOCKED_PHRASES = (
    "incoming call",
    "missed call",
    "ongoing call",
    "video call",
    "audio call",
    "started a meeting",
    "meeting started",
    "reacted to your message",
    "liked your message",
    "replied to your message",
    "sent you a message",
    "mentioned you",
)

_ASSIGNMENT_HEADER_RE = re.compile(r"\bassignments?\b", re.IGNORECASE)
_ASSIGNMENT_BODY_RE = re.compile(
    r"\b("
    r"new assignment"
    r"|updated assignment"
    r"|assignment\s+(?:posted|assigned|updated|changed|due|reminder)"
    r"|due date\s+(?:updated|changed)"
    r"|deadline\s+(?:updated|changed|extended|rescheduled)"
    r"|(?:is\s+)?due\s+(?:today|tomorrow|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}\s+\d{1,2}|\d{1,2}/\d{1,2})"
    r"|(?:posted|assigned)\b"
    r")\b",
    re.IGNORECASE,
)

_UPDATE_INTENT_RE = re.compile(
    r"\b("
    r"updated assignment"
    r"|assignment\s+(?:updated|changed)"
    r"|due date\s+(?:changed|updated)"
    r"|deadline\s+(?:changed|updated|extended|rescheduled)"
    r"|rescheduled"
    r"|extended"
    r"|new due date"
    r")\b",
    re.IGNORECASE,
)

_GENERIC_HEADERS = frozenset(
    {
        "assignment",
        "assignments",
        "teams assignments",
        "microsoft teams",
        "teams",
    }
)

_PREFIX_RE = re.compile(
    r"^(?:new assignment|updated assignment|assignment posted|assignment updated|"
    r"assignment changed|assignment reminder|assignment)\s*[:\-–—]\s*",
    re.IGNORECASE,
)

_TRAILING_DUE_RE = re.compile(
    r"(?:[\.\(\[]\s*|\s+)(?:is\s+)?(?:due\s+date\s+(?:changed|updated)\s+to|due|deadline)\b.*$",
    re.IGNORECASE,
)

_TRAILING_VERB_RE = re.compile(
    r"\s+(?:was\s+|has\s+been\s+)?(?:posted|assigned|updated|changed)\.?$",
    re.IGNORECASE,
)

_DUE_FRAGMENT_RE = re.compile(
    r"\b(?:due\s+date\s+(?:changed|updated)\s+to|due(?:\s+on)?|deadline(?:\s+is)?)\s*[:\-]?\s*(.+)$",
    re.IGNORECASE,
)

_TIME_RE = re.compile(
    r"\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b",
    re.IGNORECASE,
)

_ISO_DATETIME_RE = re.compile(
    r"\b(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?)\b"
)

_MONTH_MAP: dict[str, int] = {}
for _m in range(1, 13):
    _MONTH_MAP[calendar.month_name[_m].lower()] = _m
    _MONTH_MAP[calendar.month_abbr[_m].lower()] = _m
_MONTH_MAP["sept"] = 9

_MONTH_NAMES_PATTERN = "|".join(sorted(_MONTH_MAP.keys(), key=len, reverse=True))
_MONTH_DAY_RE = re.compile(
    rf"\b({_MONTH_NAMES_PATTERN})\.?\s+(\d{{1,2}})(?:,?\s+(\d{{4}}))?\b",
    re.IGNORECASE,
)
_DAY_MONTH_RE = re.compile(
    rf"\b(\d{{1,2}})\s+({_MONTH_NAMES_PATTERN})\.?(?:,?\s+(\d{{4}}))?\b",
    re.IGNORECASE,
)
_SLASH_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b")


@dataclass(frozen=True)
class ParsedTeamsNotification:
    subject_name: str
    assignment_title: str
    due_at: datetime.datetime | None
    intent: str
    preview_text: str


class NotificationParseError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _normalize_whitespace(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def _is_generic_header(value: str) -> bool:
    normalized = value.lower().strip()
    return not normalized or normalized in _GENERIC_HEADERS


def _validate_teams_assignment_signal(
    *,
    title: str,
    body: str,
    sub_text: str,
    channel_id: str,
    package_name: str,
) -> None:
    if package_name and package_name != TEAMS_PACKAGE_NAME:
        raise NotificationParseError(
            "unsupported_package",
            f"Unsupported notification package '{package_name}'.",
        )

    normalized_channel = channel_id.lower()
    if normalized_channel and any(tok in normalized_channel for tok in _BLOCKED_CHANNEL_TOKENS):
        raise NotificationParseError(
            "non_assignment_notification",
            "Notification channel is not a Microsoft Teams assignment channel.",
        )

    if not any((title, body, sub_text)):
        raise NotificationParseError(
            "unparseable_notification",
            "Notification payload has no title or body text.",
        )

    combined = " ".join(part for part in (title, body, sub_text) if part).lower()
    if any(phrase in combined for phrase in _BLOCKED_PHRASES):
        raise NotificationParseError(
            "non_assignment_notification",
            "Non-assignment Microsoft Teams notification rejected.",
        )

    has_assignment_channel = "assignment" in normalized_channel
    has_assignment_header = bool(
        _ASSIGNMENT_HEADER_RE.search(title) or _ASSIGNMENT_HEADER_RE.search(sub_text)
    )
    has_assignment_body = bool(_ASSIGNMENT_BODY_RE.search(body))

    if not (has_assignment_channel or has_assignment_header or has_assignment_body):
        raise NotificationParseError(
            "non_assignment_notification",
            "Notification does not match a Microsoft Teams assignment pattern.",
        )


def _extract_time_parts(fragment: str) -> tuple[int, int]:
    match = _TIME_RE.search(fragment)
    if not match:
        return 23, 59
    if match.group(1) is not None:
        hour = int(match.group(1))
        minute = int(match.group(2) or 0)
        ampm = match.group(3).lower()
        if ampm == "pm" and hour != 12:
            hour += 12
        elif ampm == "am" and hour == 12:
            hour = 0
        return hour, minute
    return int(match.group(4)), int(match.group(5))


def _anchor_date(
    year: int | None,
    month: int,
    day: int,
    *,
    posted_local: datetime.datetime,
) -> datetime.date | None:
    resolved_year = year or posted_local.year
    try:
        candidate = datetime.date(resolved_year, month, day)
    except ValueError:
        return None
    if year is None and (posted_local.date() - candidate).days > 180:
        try:
            candidate = datetime.date(resolved_year + 1, month, day)
        except ValueError:
            return None
    return candidate


def _aware_due_datetime(
    d: datetime.date, fragment: str, tz: datetime.tzinfo
) -> datetime.datetime:
    hour, minute = _extract_time_parts(fragment)
    return timezone.make_aware(
        datetime.datetime(d.year, d.month, d.day, hour, minute, 0), tz
    )


def _parse_due_hint(body: str, posted_at: datetime.datetime) -> datetime.datetime | None:
    match = _DUE_FRAGMENT_RE.search(body)
    if not match:
        return None
    fragment = match.group(1).strip().rstrip(".)]")
    tz = posted_at.tzinfo or timezone.get_current_timezone()
    posted_local = posted_at.astimezone(tz)

    iso_match = _ISO_DATETIME_RE.search(fragment)
    if iso_match:
        raw_iso = iso_match.group(1)
        if "T" in raw_iso or " " in raw_iso:
            dt = parse_datetime(raw_iso)
            if dt is not None:
                return timezone.make_aware(dt, tz) if timezone.is_naive(dt) else dt
        d = parse_date(raw_iso)
        if d is not None:
            return _aware_due_datetime(d, fragment[iso_match.end():], tz)

    lower_frag = fragment.lower()
    if "tomorrow" in lower_frag or "today" in lower_frag:
        base_date = posted_local.date()
        if "tomorrow" in lower_frag:
            base_date = base_date + datetime.timedelta(days=1)
        return _aware_due_datetime(base_date, fragment, tz)

    month_day = _MONTH_DAY_RE.search(fragment)
    if month_day:
        month = _MONTH_MAP[month_day.group(1).lower()]
        day = int(month_day.group(2))
        year = int(month_day.group(3)) if month_day.group(3) else None
        d = _anchor_date(year, month, day, posted_local=posted_local)
        if d is not None:
            return _aware_due_datetime(d, fragment, tz)

    day_month = _DAY_MONTH_RE.search(fragment)
    if day_month:
        day = int(day_month.group(1))
        month = _MONTH_MAP[day_month.group(2).lower()]
        year = int(day_month.group(3)) if day_month.group(3) else None
        d = _anchor_date(year, month, day, posted_local=posted_local)
        if d is not None:
            return _aware_due_datetime(d, fragment, tz)

    slash = _SLASH_DATE_RE.search(fragment)
    if slash:
        month = int(slash.group(1))
        day = int(slash.group(2))
        raw_year = slash.group(3)
        year = (2000 + int(raw_year)) if raw_year and len(raw_year) == 2 else (int(raw_year) if raw_year else None)
        d = _anchor_date(year, month, day, posted_local=posted_local)
        if d is not None:
            return _aware_due_datetime(d, fragment, tz)

    return None


def _extract_subject_and_raw_assignment(
    *, title: str, body: str, sub_text: str
) -> tuple[str, str]:
    subject_name = ""
    raw_assignment = body

    if not _is_generic_header(title):
        for sep in (" | ", " — ", " - "):
            if sep in title:
                parts = [p.strip() for p in title.split(sep, 1)]
                if _is_generic_header(parts[0]) and parts[1]:
                    subject_name = parts[1]
                    break
                if _is_generic_header(parts[1]) and parts[0]:
                    subject_name = parts[0]
                    break
        if not subject_name:
            subject_name = title
    elif sub_text and not _is_generic_header(sub_text):
        subject_name = sub_text

    if not subject_name and ":" in body:
        candidate, rest = body.split(":", 1)
        candidate = candidate.strip()
        rest = rest.strip()
        if candidate and rest and not _PREFIX_RE.match(body):
            subject_name = candidate
            raw_assignment = rest

    if not subject_name:
        in_match = re.search(r"\bin\s+([^.\n]+?)(?:\s*\.\s*due\b|\s+due\b|$)", body, re.IGNORECASE)
        if in_match:
            subject_name = in_match.group(1).strip()
            raw_assignment = (body[:in_match.start()] + " " + body[in_match.end():]).strip()

    if not subject_name:
        subject_name = "Microsoft Teams"

    return subject_name[:120], raw_assignment


def _clean_assignment_title(raw_assignment: str) -> str:
    cleaned = _PREFIX_RE.sub("", raw_assignment.strip())
    cleaned = _TRAILING_DUE_RE.sub("", cleaned)
    cleaned = _TRAILING_VERB_RE.sub("", cleaned)
    cleaned = _normalize_whitespace(cleaned).strip(" -–—:.")
    return cleaned[:200]


def parse_teams_notification(
    *,
    title: str,
    body: str,
    posted_at: datetime.datetime,
    sub_text: str = "",
    channel_id: str = "",
    package_name: str = "",
) -> ParsedTeamsNotification:
    """
    Deterministically parses a captured Android Microsoft Teams notification
    into subject name, normalized assignment title, optional due-date hint, and intent.
    """
    norm_title = _normalize_whitespace(title)
    norm_body = _normalize_whitespace(body)
    norm_sub_text = _normalize_whitespace(sub_text)
    norm_channel = _normalize_whitespace(channel_id)
    norm_package = _normalize_whitespace(package_name)

    _validate_teams_assignment_signal(
        title=norm_title,
        body=norm_body,
        sub_text=norm_sub_text,
        channel_id=norm_channel,
        package_name=norm_package,
    )

    if timezone.is_naive(posted_at):
        posted_at = timezone.make_aware(posted_at, timezone.get_current_timezone())

    subject_name, raw_assignment = _extract_subject_and_raw_assignment(
        title=norm_title,
        body=norm_body,
        sub_text=norm_sub_text,
    )
    assignment_title = _clean_assignment_title(raw_assignment)
    if not assignment_title:
        raise NotificationParseError(
            "unparseable_notification",
            "Could not extract an assignment title from notification.",
        )

    due_at = _parse_due_hint(norm_body, posted_at)
    intent = INTENT_UPDATED if _UPDATE_INTENT_RE.search(norm_body) else INTENT_CREATED

    return ParsedTeamsNotification(
        subject_name=subject_name,
        assignment_title=assignment_title,
        due_at=due_at,
        intent=intent,
        preview_text=norm_body or norm_title,
    )
