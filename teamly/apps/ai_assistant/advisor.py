import abc
import hashlib
import logging
import os
import re

from django.db import IntegrityError
from django.db.models import Max, Prefetch, Q
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from apps.assignments.models import Assignment, Subtask
from .models import AiFeedback, AiSummary

logger = logging.getLogger(__name__)
_HTML_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(text: str) -> str:
    return _HTML_TAG_RE.sub(" ", text or "").strip()


def compute_content_hash(title: str, instructions: str) -> str:
    """Return SHA-256 hex digest of normalized assignment title and cleaned instructions."""
    norm_title = " ".join((title or "").split()).strip().lower()
    norm_instructions = " ".join(_strip_html(instructions).split()).strip().lower()
    payload = f"{norm_title}\n{norm_instructions}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


class BaseAiAdapter(abc.ABC):
    @abc.abstractmethod
    def analyze(self, title: str, instructions: str) -> dict:
        """Analyzes assignment text and returns structured summary and suggestions."""
        pass


class DeterministicAiAdapter(BaseAiAdapter):
    """
    Offline, deterministic rule-based adapter for TDD unit tests and local development.
    Extracts requirements and actionable checklist subtasks directly from assignment text.
    """

    def analyze(self, title: str, instructions: str) -> dict:
        clean_text = _strip_html(instructions)
        lines = [line.strip() for line in clean_text.splitlines() if line.strip()]

        # Split sentences if no distinct lines
        if len(lines) <= 1:
            raw_sentences = re.split(r"(?<=[.!?])\s+", clean_text)
            lines = [s.strip() for s in raw_sentences if s.strip()]

        requirements = []
        suggested_subtasks = []

        for line in lines:
            # Detect numbered items, bullets, or sentences with action keywords
            clean_item = re.sub(r"^[\d\.\-\*•]+\s*", "", line).strip()
            if not clean_item:
                continue

            requirements.append(clean_item)

            # Generate concise task titles (under 80 chars)
            if len(clean_item) > 80:
                short_title = clean_item[:77].rsplit(" ", 1)[0] + "..."
            else:
                short_title = clean_item
            suggested_subtasks.append(short_title)

        # Fallbacks if instructions are minimal or blank
        if not suggested_subtasks:
            suggested_subtasks = [
                f"Review specification & rubric for {title}",
                f"Implement core deliverables for {title}",
                f"Verify requirements and submit final work",
            ]

        if not requirements:
            requirements = [f"Complete all requirements detailed in {title}."]

        summary_text = (
            f"Academic assignment '{title}' focusing on: "
            + "; ".join(requirements[:2])
            + ("..." if len(requirements) > 2 else ".")
        )
        deadlines = _extract_deadline_hints(clean_text)

        return {
            "summary": summary_text,
            "requirements": requirements[:5],
            "deadlines": deadlines,
            "suggested_subtasks": suggested_subtasks[:6],
            "model": "deterministic-v1",
        }


_DATE_HINT_PATTERN = re.compile(
    r"\b(?:"
    r"\d{4}-\d{2}-\d{2}"
    r"|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r"\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*\d{4})?(?:\s+(?:at\s+)?\d{1,2}:\d{2}\s*(?:AM|PM))?"
    r"|\d{1,2}/\d{1,2}/\d{2,4}"
    r")\b",
    re.IGNORECASE,
)


def _extract_deadline_hints(text: str) -> list[str]:
    """Extracts unique date/time hints from assignment instructions."""
    if not text:
        return []
    seen = set()
    hints = []
    for match in _DATE_HINT_PATTERN.finditer(text):
        value = match.group(0).strip()
        key = value.lower()
        if key not in seen:
            seen.add(key)
            hints.append(value)
    return hints[:5]


class _GeminiStudyBreakdown(BaseModel):
    summary: str = Field(description="Concise 1-2 sentence assistive study overview.")
    requirements: list[str] = Field(
        description="Up to 5 key deliverable requirements extracted from the instructions."
    )
    deadlines: list[str] = Field(
        description="Up to 5 explicit date or deadline hints mentioned in the instructions."
    )
    suggested_subtasks: list[str] = Field(
        description="Up to 6 concise, actionable student checklist steps (under 80 chars each)."
    )


class GeminiAiAdapter(BaseAiAdapter):
    """
    Production adapter utilizing Google Gemini API for structured requirement analysis.
    Gracefully falls back to DeterministicAiAdapter when API keys are absent or upstream errors occur.
    """

    DEFAULT_MODEL = "gemini-3.5-flash-lite"

    def __init__(self, model: str | None = None):
        self.model = model

    def _resolve_model(self) -> str:
        return (
            self.model
            or os.environ.get("GEMINI_MODEL", "").strip()
            or self.DEFAULT_MODEL
        )

    def analyze(self, title: str, instructions: str) -> dict:
        model_name = self._resolve_model()
        api_key = (
            os.environ.get("GEMINI_API_KEY")
            or os.environ.get("GOOGLE_API_KEY")
            or ""
        ).strip()
        if not api_key:
            logger.warning(
                "GeminiAiAdapter fallback to deterministic analyzer (model=%s, reason=missing_api_key)",
                model_name,
            )
            return DeterministicAiAdapter().analyze(title, instructions)

        clean_instructions = _strip_html(instructions)
        prompt = (
            "You are an assistive study planner for a university student.\n"
            "Analyze the assignment below and extract a concise study breakdown. "
            "Do not invent due dates not present in the text.\n\n"
            f"Title: {title}\n"
            f"Instructions:\n{clean_instructions or '(No instructions provided)'}"
        )

        try:
            client = genai.Client(api_key=api_key)
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=_GeminiStudyBreakdown,
                    temperature=0.2,
                ),
            )
            parsed = getattr(response, "parsed", None)
            if parsed is None:
                raw_text = (getattr(response, "text", None) or "").strip()
                if not raw_text:
                    raise ValueError("Empty response from Gemini")
                parsed = _GeminiStudyBreakdown.model_validate_json(raw_text)

            summary_text = (parsed.summary or "").strip()
            requirements = [r.strip() for r in (parsed.requirements or []) if r and r.strip()][:5]
            deadlines = [d.strip() for d in (parsed.deadlines or []) if d and d.strip()][:5]
            suggested_subtasks = [
                s.strip()[:80] for s in (parsed.suggested_subtasks or []) if s and s.strip()
            ][:6]

            if not summary_text or not suggested_subtasks:
                raise ValueError("Incomplete structured output from Gemini")

            return {
                "summary": summary_text,
                "requirements": requirements,
                "deadlines": deadlines,
                "suggested_subtasks": suggested_subtasks,
                "model": model_name[:40],
            }
        except Exception as exc:
            logger.warning(
                "GeminiAiAdapter fallback to deterministic analyzer (model=%s, error_type=%s)",
                model_name,
                type(exc).__name__,
            )
            return DeterministicAiAdapter().analyze(title, instructions)


def get_default_adapter() -> BaseAiAdapter:
    """Returns the production Gemini adapter or deterministic fallback."""
    return GeminiAiAdapter()


def analyze_assignment(
    assignment: Assignment,
    adapter: BaseAiAdapter | None = None,
    force: bool = False,
) -> AiSummary:
    """
    Deep module interface analyzing an assignment's instructions to generate
    an assistive summary, key requirements, and actionable subtask proposals.
    Skips upstream AI calls when content_hash matches a completed summary unless force=True.
    """
    content_hash = compute_content_hash(assignment.title, assignment.instructions)
    if not force:
        existing = AiSummary.objects.filter(assignment=assignment).first()
        if (
            existing is not None
            and existing.status == AiSummary.AnalysisStatus.COMPLETED
            and existing.content_hash == content_hash
            and bool(existing.summary)
        ):
            return existing

    if adapter is None:
        adapter = get_default_adapter()

    analysis = adapter.analyze(assignment.title, assignment.instructions)

    ai_summary, _ = AiSummary.objects.update_or_create(
        assignment=assignment,
        defaults={
            "summary": analysis["summary"],
            "requirements": analysis.get("requirements", []),
            "deadlines": analysis.get("deadlines", []),
            "suggested_subtasks": analysis.get("suggested_subtasks", []),
            "model": analysis.get("model", "deterministic-v1"),
            "content_hash": content_hash,
            "status": AiSummary.AnalysisStatus.COMPLETED,
            "error_message": "",
        },
    )
    return ai_summary


def queue_assignment_analysis(assignment: Assignment, force: bool = False) -> tuple[AiSummary, bool]:
    """
    Prepares an Assignment for async AI analysis.
    Returns (summary, should_enqueue): False when a COMPLETED summary matches content_hash.
    """
    content_hash = compute_content_hash(assignment.title, assignment.instructions)
    existing = AiSummary.objects.filter(assignment=assignment).first()
    if (
        not force
        and existing is not None
        and existing.status == AiSummary.AnalysisStatus.COMPLETED
        and existing.content_hash == content_hash
        and bool(existing.summary)
    ):
        return existing, False

    summary, _ = AiSummary.objects.update_or_create(
        assignment=assignment,
        defaults={
            "status": AiSummary.AnalysisStatus.QUEUED,
            "error_message": "",
        },
    )
    return summary, True


def queue_reanalysis_if_stale(assignment: Assignment) -> bool:
    """Marks an existing AiSummary QUEUED when assignment content_hash is stale; returns True if queued."""
    try:
        existing = assignment.ai_summary
    except AiSummary.DoesNotExist:
        return False
    if existing.content_hash == compute_content_hash(assignment.title, assignment.instructions):
        return False
    _, should_enqueue = queue_assignment_analysis(assignment)
    return should_enqueue


def queue_pending_assignments(user) -> list[int]:
    """Marks active unanalyzed (or previously FAILED) assignments as QUEUED and returns their IDs."""
    pending = list(
        Assignment.objects.filter(user=user)
        .exclude(status__code="COMPLETED")
        .filter(Q(ai_summary__isnull=True) | Q(ai_summary__status=AiSummary.AnalysisStatus.FAILED))
        .order_by("-priority__rank", "due_at")
    )
    queued_ids = []
    for assignment in pending:
        _, should_enqueue = queue_assignment_analysis(assignment)
        if should_enqueue:
            queued_ids.append(assignment.id)
    return queued_ids


def adopt_suggested_subtask(assignment: Assignment, suggestion_title: str) -> Subtask:
    """
    Adoption seam: explicitly converts an individual assistive AI task suggestion
    into an authoritative, student-owned Subtask record.
    Idempotent: prevents duplicate subtask creation.
    """
    clean_title = suggestion_title.strip()
    existing = Subtask.objects.filter(assignment=assignment, title=clean_title).first()
    if existing is not None:
        return existing
    max_order = assignment.subtasks.aggregate(max_order=Max("sort_order"))["max_order"]
    next_order = 0 if max_order is None else max_order + 1
    try:
        subtask, _ = Subtask.objects.get_or_create(
            assignment=assignment,
            title=clean_title,
            defaults={"is_done": False, "sort_order": next_order},
        )
        return subtask
    except IntegrityError:
        return Subtask.objects.filter(assignment=assignment, title=clean_title).first()


def estimate_assignment_study_profile(assignment: Assignment, ai_summary: AiSummary) -> dict:
    """
    Computes workload complexity and estimated study time for an analyzed assignment
    using its extracted requirements, subtasks, and priority rank.
    """
    requirements = ai_summary.requirements or []
    suggestions = ai_summary.suggested_subtasks or []
    incomplete_subtasks = sum(1 for s in assignment.subtasks.all() if not s.is_done)

    item_count = max(len(requirements), len(suggestions), incomplete_subtasks, 1)
    priority_rank = assignment.priority.rank if assignment.priority_id else 2

    estimated_minutes = min(240, max(20, item_count * 20 + (priority_rank * 10)))

    if priority_rank >= 4 or (priority_rank >= 3 and item_count >= 3) or item_count >= 5:
        complexity = "High"
        study_tip = "Split into 2 focused 30-min blocks and tackle core requirements first."
    elif priority_rank >= 2 or item_count >= 3:
        complexity = "Moderate"
        study_tip = "Complete in one focused 45-min study session before starting new assignments."
    else:
        complexity = "Light"
        study_tip = "Quick win — knock this out in a single short sprint."

    return {
        "complexity": complexity,
        "estimated_minutes": estimated_minutes,
        "study_tip": study_tip,
    }


def analyze_pending_assignments(user) -> list[AiSummary]:
    """Analyzes all active assignments for a user that do not yet have an AiSummary."""
    pending = (
        Assignment.objects.filter(user=user)
        .exclude(status__code="COMPLETED")
        .filter(ai_summary__isnull=True)
        .order_by("-priority__rank", "due_at")
    )
    created = []
    for assignment in pending:
        created.append(analyze_assignment(assignment))
    return created


def build_workspace_insights(
    summaries_with_profiles: list[tuple[AiSummary, dict]],
    unanalyzed_count: int,
) -> dict:
    """Aggregates cross-course AI workload complexity and study-time recommendations."""
    analyzed_count = len(summaries_with_profiles)
    total_suggested_subtasks = sum(
        len(summary.suggested_subtasks or []) for summary, _ in summaries_with_profiles
    )
    active_items = [
        (summary, profile)
        for summary, profile in summaries_with_profiles
        if summary.assignment.status.code != "COMPLETED"
    ]
    estimated_total_minutes = sum(
        profile["estimated_minutes"] for _, profile in active_items
    )

    if estimated_total_minutes >= 180 or len(active_items) >= 5:
        complexity_level = "Heavy"
    elif estimated_total_minutes >= 60 or len(active_items) >= 2:
        complexity_level = "Balanced"
    else:
        complexity_level = "Light"

    if active_items:
        top_summary, top_profile = active_items[0]
        hours = round(estimated_total_minutes / 60, 1)
        study_recommendation = (
            f"Prioritize '{top_summary.assignment.title}' ({top_profile['complexity']} complexity, "
            f"~{top_profile['estimated_minutes']}m). Total active study load is ~{hours}h across "
            f"{len(active_items)} analyzed coursework item(s)."
        )
    elif unanalyzed_count > 0:
        study_recommendation = (
            f"You have {unanalyzed_count} active assignment(s) ready for AI breakdown. "
            "Tap 'Analyze All Active' to generate your study plan."
        )
    else:
        study_recommendation = "All caught up! Sync or add assignments to generate study breakdowns."

    return {
        "analyzed_count": analyzed_count,
        "pending_analysis_count": unanalyzed_count,
        "total_suggested_subtasks": total_suggested_subtasks,
        "estimated_total_minutes": estimated_total_minutes,
        "complexity_level": complexity_level,
        "study_recommendation": study_recommendation,
    }


def get_adopted_subtask_titles(assignment: Assignment) -> list[str]:
    """Returns normalized titles of subtasks already adopted by the student."""
    return [s.title.lower().strip() for s in assignment.subtasks.all()]


def get_latest_feedback_rating(summary: AiSummary) -> int | None:
    """Returns the most recent feedback rating for an AI summary, using prefetched rows when available."""
    prefetched = getattr(summary, "_prefetched_objects_cache", {})
    if "feedback" in prefetched:
        feedback_items = list(summary.feedback.all())
        latest = feedback_items[0] if feedback_items else None
    else:
        latest = summary.feedback.order_by("-created_at").first()
    return latest.rating if latest else None


def get_assistant_workspace(user) -> dict:
    """Builds the full AI Study Workspace payload (insights, summaries, unanalyzed)."""
    summaries = list(
        AiSummary.objects.filter(assignment__user=user)
        .select_related(
            "assignment",
            "assignment__subject",
            "assignment__status",
            "assignment__priority",
        )
        .prefetch_related(
            "assignment__subtasks",
            Prefetch("feedback", queryset=AiFeedback.objects.order_by("-created_at")),
        )
        .order_by("-assignment__priority__rank", "assignment__due_at", "-created_at")
    )
    summaries_with_profiles = [
        (s, estimate_assignment_study_profile(s.assignment, s)) for s in summaries
    ]

    unanalyzed = list(
        Assignment.objects.for_user(user)
        .active()
        .filter(ai_summary__isnull=True)
        .select_related("subject", "priority", "status")
        .prefetch_related("subtasks")
        .order_by("-priority__rank", "due_at")
    )

    insights = build_workspace_insights(summaries_with_profiles, len(unanalyzed))
    return {
        "workspace_insights": insights,
        "summaries_with_profiles": summaries_with_profiles,
        "unanalyzed": unanalyzed,
    }


def record_ai_feedback(summary: AiSummary, rating: str) -> AiFeedback:
    """Validates and persists student rating feedback for an AI summary."""
    if rating not in AiFeedback.Rating.values:
        raise ValueError(f"Invalid rating. Choose from {AiFeedback.Rating.values}.")
    return AiFeedback.objects.create(ai_summary=summary, rating=rating)
