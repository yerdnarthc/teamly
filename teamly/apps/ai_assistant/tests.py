from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from apps.assignments.models import Assignment, Priority, Status, Subtask
from .advisor import (
    DeterministicAiAdapter,
    GeminiAiAdapter,
    adopt_suggested_subtask,
    analyze_assignment,
    compute_content_hash,
)
from .models import AiFeedback, AiSummary


class AiAssistantSliceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="ai_user", password="Testpass123!"
        )
        status = Status.objects.create(code="NOT_STARTED", label="Not Started")
        priority = Priority.objects.create(code="MEDIUM", rank=2)
        self.assignment = Assignment.objects.create(
            user=self.user,
            status=status,
            priority=priority,
            title="Database Project",
            instructions="Design ERD diagram. Implement models and seed demo data. Submit report PDF.",
        )

    def test_anonymous_assistant_redirects_to_login(self):
        response = self.client.get(reverse("ai_assistant:assistant"))
        self.assertRedirects(
            response, reverse("login:login") + "?next=/assistant/"
        )

    def test_summary_and_feedback(self):
        summary = AiSummary.objects.create(
            assignment=self.assignment, summary="Short version."
        )
        self.assertEqual(str(summary), "Summary for Database Project")
        feedback = AiFeedback.objects.create(
            ai_summary=summary,
            rating=AiFeedback.Rating.UP,
        )
        self.assertIn("Feedback (UP)", str(feedback))

    def test_analyze_assignment_deterministic_adapter(self):
        summary = analyze_assignment(self.assignment, adapter=DeterministicAiAdapter())
        self.assertIsNotNone(summary)
        self.assertTrue(len(summary.summary) > 0)
        self.assertTrue(len(summary.suggested_subtasks) > 0)
        self.assertIn("ERD", str(summary.requirements) + str(summary.suggested_subtasks))

    def test_adopt_suggested_subtask_creates_authoritative_subtask(self):
        subtask = adopt_suggested_subtask(self.assignment, "Design ERD diagram")
        self.assertIsInstance(subtask, Subtask)
        self.assertEqual(subtask.assignment, self.assignment)
        self.assertEqual(subtask.title, "Design ERD diagram")
        self.assertFalse(subtask.is_done)

        # Idempotent: adopting same title doesn't duplicate
        subtask_again = adopt_suggested_subtask(self.assignment, "Design ERD diagram")
        self.assertEqual(subtask.pk, subtask_again.pk)
        self.assertEqual(self.assignment.subtasks.count(), 1)

    def test_analyze_view_post_updates_summary_and_redirects(self):
        self.client.login(username="ai_user", password="Testpass123!")
        with patch(
            "apps.ai_assistant.advisor.get_default_adapter",
            return_value=DeterministicAiAdapter(),
        ):
            response = self.client.post(
                reverse("ai_assistant:analyze", args=[self.assignment.pk])
            )
        self.assertRedirects(
            response, reverse("assignments:detail", args=[self.assignment.pk])
        )
        self.assertTrue(AiSummary.objects.filter(assignment=self.assignment).exists())

    def test_adopt_view_post_creates_subtask_and_redirects(self):
        self.client.login(username="ai_user", password="Testpass123!")
        response = self.client.post(
            reverse("ai_assistant:adopt", args=[self.assignment.pk]),
            {"title": "Implement models and seed demo data"},
        )
        self.assertRedirects(
            response, reverse("assignments:detail", args=[self.assignment.pk])
        )
        self.assertTrue(
            Subtask.objects.filter(
                assignment=self.assignment, title="Implement models and seed demo data"
            ).exists()
        )

    def test_assignment_detail_renders_ai_summary_and_adoption_state(self):
        self.client.login(username="ai_user", password="Testpass123!")
        analyze_assignment(self.assignment, adapter=DeterministicAiAdapter())

        # Before adoption: shows adopt button
        response = self.client.get(
            reverse("assignments:detail", args=[self.assignment.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "AI Assistant Analysis")
        self.assertContains(response, "Suggested Action Items")
        self.assertContains(response, "+ Adopt Subtask")

        # Adopt a suggestion
        summary = self.assignment.ai_summary
        first_suggestion = summary.suggested_subtasks[0]
        adopt_suggested_subtask(self.assignment, first_suggestion)

        # After adoption: shows In Checklist badge
        response_after = self.client.get(
            reverse("assignments:detail", args=[self.assignment.pk])
        )
        self.assertEqual(response_after.status_code, 200)
        self.assertContains(response_after, "✓ In Checklist")

    @patch.dict("os.environ", {"GEMINI_API_KEY": "fake-secret-key-123"}, clear=False)
    @patch("apps.ai_assistant.advisor.genai.Client")
    def test_gemini_adapter_parses_structured_output_with_default_model(self, mock_client_cls):
        parsed_payload = SimpleNamespace(
            summary="Build an ERD, seed models, and submit the PDF report.",
            requirements=["Design ERD diagram", "Seed demo data", "Submit PDF report"],
            deadlines=["2026-12-10"],
            suggested_subtasks=["Draft ERD entities", "Write seed script"],
        )
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = SimpleNamespace(
            parsed=parsed_payload, text=""
        )
        mock_client_cls.return_value = mock_client

        result = GeminiAiAdapter().analyze(self.assignment.title, self.assignment.instructions)

        mock_client_cls.assert_called_once_with(api_key="fake-secret-key-123")
        call_kwargs = mock_client.models.generate_content.call_args.kwargs
        self.assertEqual(call_kwargs["model"], "gemini-3.5-flash-lite")
        self.assertEqual(result["model"], "gemini-3.5-flash-lite")
        self.assertEqual(result["summary"], parsed_payload.summary)
        self.assertEqual(result["requirements"], parsed_payload.requirements)
        self.assertEqual(result["deadlines"], ["2026-12-10"])
        self.assertEqual(result["suggested_subtasks"], parsed_payload.suggested_subtasks)

    @patch.dict("os.environ", {}, clear=True)
    @patch("apps.ai_assistant.advisor.genai.Client")
    def test_gemini_adapter_falls_back_when_api_key_absent(self, mock_client_cls):
        with self.assertLogs("apps.ai_assistant.advisor", level="WARNING") as cm:
            result = GeminiAiAdapter().analyze(self.assignment.title, self.assignment.instructions)
        mock_client_cls.assert_not_called()
        self.assertEqual(result["model"], "deterministic-v1")
        self.assertTrue(len(result["suggested_subtasks"]) > 0)
        self.assertIn("missing_api_key", "\n".join(cm.output))

    @patch.dict("os.environ", {"GEMINI_API_KEY": "fake-key", "GEMINI_MODEL": "gemini-3.8-flash"}, clear=False)
    @patch("apps.ai_assistant.advisor.genai.Client")
    def test_gemini_adapter_parses_json_text_fallback_and_model_override(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = SimpleNamespace(
            parsed=None,
            text='{"summary":"From JSON","requirements":["R1"],"deadlines":[],"suggested_subtasks":["S1"]}',
        )
        mock_client_cls.return_value = mock_client

        result = GeminiAiAdapter().analyze(self.assignment.title, self.assignment.instructions)
        self.assertEqual(result["model"], "gemini-3.8-flash")
        self.assertEqual(result["summary"], "From JSON")
        self.assertEqual(result["suggested_subtasks"], ["S1"])

    @patch.dict("os.environ", {"GEMINI_API_KEY": "secret-do-not-leak"}, clear=False)
    @patch("apps.ai_assistant.advisor.genai.Client")
    def test_gemini_adapter_falls_back_and_logs_warning_without_leaking_key(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = RuntimeError("upstream 503")
        mock_client_cls.return_value = mock_client

        with self.assertLogs("apps.ai_assistant.advisor", level="WARNING") as cm:
            result = GeminiAiAdapter().analyze(self.assignment.title, self.assignment.instructions)

        self.assertEqual(result["model"], "deterministic-v1")
        joined_logs = "\n".join(cm.output)
        self.assertIn("RuntimeError", joined_logs)
        self.assertNotIn("secret-do-not-leak", joined_logs)

    def test_analyze_assignment_content_hash_cache_and_force_invalidation(self):
        fake_adapter = MagicMock()
        fake_adapter.analyze.return_value = {
            "summary": "Cached summary",
            "requirements": ["Req 1"],
            "deadlines": [],
            "suggested_subtasks": ["Step 1"],
            "model": "gemini-3.5-flash-lite",
        }

        first = analyze_assignment(self.assignment, adapter=fake_adapter)
        self.assertEqual(fake_adapter.analyze.call_count, 1)
        self.assertEqual(first.status, AiSummary.AnalysisStatus.COMPLETED)
        self.assertEqual(
            first.content_hash,
            compute_content_hash(self.assignment.title, self.assignment.instructions),
        )

        # Second call with identical content skips adapter
        second = analyze_assignment(self.assignment, adapter=fake_adapter)
        self.assertEqual(fake_adapter.analyze.call_count, 1)
        self.assertEqual(second.pk, first.pk)

        # force=True bypasses cache
        analyze_assignment(self.assignment, adapter=fake_adapter, force=True)
        self.assertEqual(fake_adapter.analyze.call_count, 2)

        # Changing instructions invalidates hash and triggers re-analysis
        self.assignment.instructions = "Updated instructions: build REST API."
        self.assignment.save(update_fields=["instructions"])
        analyze_assignment(self.assignment, adapter=fake_adapter)
        self.assertEqual(fake_adapter.analyze.call_count, 3)

    def test_ai_summary_status_choices_and_queued_empty_summary(self):
        queued = AiSummary.objects.create(
            assignment=self.assignment,
            status=AiSummary.AnalysisStatus.QUEUED,
            error_message="",
        )
        self.assertEqual(queued.summary, "")
        self.assertEqual(queued.status, "QUEUED")

    def test_celery_task_marks_failed_on_unhandled_error(self):
        from apps.ai_assistant.tasks import generate_assignment_ai_summary

        with patch(
            "apps.ai_assistant.tasks.analyze_assignment",
            side_effect=ValueError("bad schema"),
        ):
            with self.assertLogs("apps.ai_assistant.tasks", level="WARNING") as cm:
                with self.assertRaises(ValueError):
                    generate_assignment_ai_summary(self.assignment.id)

        self.assertIn("AI summary generation failed", "\n".join(cm.output))

        summary = AiSummary.objects.get(assignment=self.assignment)
        self.assertEqual(summary.status, AiSummary.AnalysisStatus.FAILED)
        self.assertIn("ValueError: bad schema", summary.error_message)

    def test_celery_task_retries_transient_error_and_succeeds(self):
        from apps.ai_assistant.tasks import generate_assignment_ai_summary

        expected = AiSummary.objects.create(
            assignment=self.assignment,
            summary="Recovered",
            model="gemini-3.5-flash-lite",
            status=AiSummary.AnalysisStatus.COMPLETED,
        )
        with patch(
            "apps.ai_assistant.tasks.analyze_assignment",
            side_effect=[TimeoutError("transient timeout"), expected],
        ) as mock_analyze:
            result = generate_assignment_ai_summary.delay(self.assignment.id).get()

        self.assertEqual(mock_analyze.call_count, 2)
        self.assertEqual(result["status"], AiSummary.AnalysisStatus.COMPLETED)



