import datetime
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.ai_assistant.advisor import DeterministicAiAdapter, analyze_assignment
from apps.ai_assistant.models import AiFeedback, AiSummary
from apps.assignments.models import Assignment, Priority, Status


class AiAssistantApiTests(TestCase):
    def setUp(self):
        self.enterContext(
            patch(
                "apps.ai_assistant.advisor.get_default_adapter",
                return_value=DeterministicAiAdapter(),
            )
        )
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="ai_api_student", password="Password123!"
        )
        self.other_user = User.objects.create_user(
            username="other_ai_student", password="Password123!"
        )
        self.client.force_authenticate(user=self.user)

        self.status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        self.status_done, _ = Status.objects.get_or_create(
            code="COMPLETED", defaults={"label": "Completed"}
        )
        self.priority_high, _ = Priority.objects.get_or_create(
            code="HIGH", defaults={"rank": 3}
        )
        self.priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )

        self.term, _ = AcademicTerm.objects.get_or_create(
            name="1st Sem AI Test 2026",
            defaults={
                "starts_on": datetime.date(2026, 8, 1),
                "ends_on": datetime.date(2026, 12, 20),
                "is_active": True,
            },
        )
        self.subject, _ = Subject.objects.get_or_create(
            user=self.user,
            term=self.term,
            name="Algorithms",
            defaults={"color": "#2563EB", "teams_group_id": "teams_algo_ai_test"},
        )

        self.analyzed_assignment = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority_high,
            title="Graph Shortest Path Lab",
            instructions="1. Implement Dijkstra.\n2. Implement Bellman-Ford.\n3. Compare runtime.",
            due_at=timezone.now() + datetime.timedelta(days=2),
        )
        self.summary = analyze_assignment(self.analyzed_assignment)

        self.unanalyzed_assignment = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority_med,
            title="Dynamic Programming Problem Set",
            instructions="Solve knapsack and longest common subsequence.",
            due_at=timezone.now() + datetime.timedelta(days=4),
        )

        self.other_assignment = Assignment.objects.create(
            user=self.other_user,
            status=self.status_todo,
            priority=self.priority_high,
            title="Other User Confidential Task",
            instructions="Secret instructions.",
        )
        analyze_assignment(self.other_assignment)

    def test_workspace_returns_scoped_summaries_unanalyzed_and_insights(self):
        url = reverse("api_v1_assistant:workspace")
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)

        self.assertIn("workspace_insights", response.data)
        self.assertIn("summaries", response.data)
        self.assertIn("unanalyzed_assignments", response.data)

        insights = response.data["workspace_insights"]
        self.assertEqual(insights["analyzed_count"], 1)
        self.assertEqual(insights["pending_analysis_count"], 1)
        self.assertIn(insights["complexity_level"], ["Light", "Balanced", "Heavy"])
        self.assertGreater(insights["estimated_total_minutes"], 0)
        self.assertTrue(len(insights["study_recommendation"]) > 0)

        summary_titles = [s["assignment"]["title"] for s in response.data["summaries"]]
        self.assertEqual(summary_titles, ["Graph Shortest Path Lab"])
        self.assertIn("complexity", response.data["summaries"][0])
        self.assertIn("estimated_minutes", response.data["summaries"][0])
        self.assertIn("adopted_titles", response.data["summaries"][0])

        unanalyzed_titles = [
            a["title"] for a in response.data["unanalyzed_assignments"]
        ]
        self.assertEqual(unanalyzed_titles, ["Dynamic Programming Problem Set"])

    def test_analyze_assignment_endpoint_creates_summary_and_rejects_other_user(self):
        url = reverse(
            "api_v1_assistant:analyze", args=[self.unanalyzed_assignment.id]
        )
        response = self.client.post(url, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertTrue(
            AiSummary.objects.filter(assignment=self.unanalyzed_assignment).exists()
        )
        self.assertEqual(
            response.data["assignment"]["title"], "Dynamic Programming Problem Set"
        )
        self.assertEqual(response.data["status"], AiSummary.AnalysisStatus.COMPLETED)
        self.assertEqual(response.data["error_message"], "")

        # Second call on unchanged content returns 200 OK cache hit
        cached_response = self.client.post(url, format="json")
        self.assertEqual(cached_response.status_code, 200)
        self.assertEqual(cached_response.data["status"], AiSummary.AnalysisStatus.COMPLETED)

        # Other user's assignment must 404
        other_url = reverse("api_v1_assistant:analyze", args=[self.other_assignment.id])
        self.assertEqual(self.client.post(other_url, format="json").status_code, 404)

    def test_analyze_all_active_endpoint_processes_pending_assignments(self):
        url = reverse("api_v1_assistant:analyze-all")
        response = self.client.post(url, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data["queued_count"], 1)
        self.assertEqual(response.data["analyzed_count"], 1)
        self.assertTrue(
            AiSummary.objects.filter(
                assignment=self.unanalyzed_assignment,
                status=AiSummary.AnalysisStatus.COMPLETED,
            ).exists()
        )

    def test_feedback_endpoint_records_rating_for_own_summary(self):
        url = reverse("api_v1_assistant:feedback", args=[self.summary.id])
        response = self.client.post(url, {"rating": "UP"}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["rating"], "UP")
        self.assertTrue(
            AiFeedback.objects.filter(ai_summary=self.summary, rating="UP").exists()
        )

        # Invalid rating rejected
        bad_resp = self.client.post(url, {"rating": "INVALID"}, format="json")
        self.assertEqual(bad_resp.status_code, 400)

    def test_unauthenticated_assistant_requests_rejected(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(reverse("api_v1_assistant:workspace")).status_code, 401
        )

    def test_analyze_extracts_deadlines_and_serializes_in_workspace(self):
        deadline_asg = Assignment.objects.create(
            user=self.user,
            title="Capstone Proposal",
            instructions="Submit proposal by Dec 5, 2026 at 11:59 PM. Peer review due 2026-12-10.",
            status=self.status_todo,
            priority=self.priority_high,
        )
        analyze_url = reverse("api_v1_assistant:analyze", args=[deadline_asg.id])
        analyze_resp = self.client.post(analyze_url, format="json")
        self.assertEqual(analyze_resp.status_code, 202)
        self.assertIn("deadlines", analyze_resp.data)
        self.assertTrue(len(analyze_resp.data["deadlines"]) >= 1)

        ws_resp = self.client.get(reverse("api_v1_assistant:workspace"))
        self.assertEqual(ws_resp.status_code, 200)
        matched = [s for s in ws_resp.data["summaries"] if s["assignment"]["id"] == deadline_asg.id]
        self.assertEqual(len(matched), 1)
        self.assertEqual(matched[0]["deadlines"], analyze_resp.data["deadlines"])
        self.assertEqual(matched[0]["status"], AiSummary.AnalysisStatus.COMPLETED)

    def test_assignment_detail_exposes_ai_summary_status_and_error_message(self):
        detail_url = reverse("api_v1_assignments:assignment-detail", args=[self.analyzed_assignment.id])
        resp = self.client.get(detail_url)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["ai_summary"]["status"], AiSummary.AnalysisStatus.COMPLETED)
        self.assertEqual(resp.data["ai_summary"]["error_message"], "")

    def test_analyze_all_active_returns_200_idle_when_nothing_pending(self):
        url = reverse("api_v1_assistant:analyze-all")
        self.assertEqual(self.client.post(url, format="json").status_code, 202)
        idle_resp = self.client.post(url, format="json")
        self.assertEqual(idle_resp.status_code, 200)
        self.assertEqual(idle_resp.data["queued_count"], 0)
        self.assertEqual(idle_resp.data["status"], "IDLE")

    def test_workspace_query_count_remains_constant(self):
        for i in range(5):
            asg = Assignment.objects.create(
                user=self.user,
                title=f"Analyzed {i}",
                status=self.status_todo,
                priority=self.priority_high,
            )
            summary = AiSummary.objects.create(
                assignment=asg,
                summary=f"Summary {i}",
                requirements=["Req 1"],
                suggested_subtasks=["Step 1", "Step 2"],
                model="test",
            )
            AiFeedback.objects.create(ai_summary=summary, rating="UP")
        for i in range(3):
            Assignment.objects.create(
                user=self.user,
                title=f"Pending {i}",
                status=self.status_todo,
                priority=self.priority_high,
            )

        ws_url = reverse("api_v1_assistant:workspace")
        with self.assertNumQueries(5):
            resp = self.client.get(ws_url)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["summaries"]), 6)
        self.assertEqual(len(resp.data["unanalyzed_assignments"]), 4)
