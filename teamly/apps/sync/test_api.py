from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.assignments.models import Assignment, Priority, Status
from apps.sync.models import AssignmentEvent


@override_settings(TEAMS_DEMO_FALLBACK=True)
class SyncApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="sync_mobile_student", password="Password123!"
        )
        self.client.force_authenticate(user=self.user)

        Status.objects.get_or_create(code="NOT_STARTED", defaults={"label": "Not Started"})
        Priority.objects.get_or_create(code="MED", defaults={"rank": 2})

        self.term, _ = AcademicTerm.objects.get_or_create(
            name="Sync Term 2026", defaults={"starts_on": "2026-01-01", "ends_on": "2026-06-30"}
        )
        self.subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="Physics 101",
            teams_group_id="teams_phys_101",
            color="#10B981",
        )

    def test_sync_teams_returns_structured_report(self):
        url = reverse("api_v1_sync:sync-teams")
        response = self.client.post(url, format="json")
        self.assertEqual(response.status_code, 200)

        # Response must include the structured SyncReport summary
        self.assertIn("created_count", response.data)
        self.assertIn("updated_count", response.data)
        self.assertIn("unchanged_count", response.data)
        self.assertIn("message", response.data)
        self.assertGreaterEqual(response.data["created_count"], 1)

        # Assignment should now exist in database
        self.assertTrue(
            Assignment.objects.filter(
                user=self.user,
                subject=self.subject,
                source=Assignment.Source.TEAMS,
            ).exists()
        )

    def test_repeated_sync_is_idempotent(self):
        url = reverse("api_v1_sync:sync-teams")
        # First sync creates
        self.client.post(url, format="json")
        # Second sync marks unchanged/updated
        response2 = self.client.post(url, format="json")
        self.assertEqual(response2.status_code, 200)
        self.assertEqual(response2.data["created_count"], 0)
        self.assertGreaterEqual(response2.data["unchanged_count"], 1)

    def test_sync_history_returns_scoped_runs_events_and_cursors(self):
        # Trigger sync for self.user
        self.client.post(reverse("api_v1_sync:sync-teams"), format="json")

        # Create another user's sync run to verify isolation
        other_user = User.objects.create_user(
            username="other_sync_user", password="Password123!"
        )
        other_client = APIClient()
        other_client.force_authenticate(user=other_user)
        Subject.objects.create(
            user=other_user,
            term=self.term,
            name="Other Course",
            teams_group_id="teams_other_sync_99",
        )
        other_client.post(reverse("api_v1_sync:sync-teams"), format="json")

        url = reverse("api_v1_sync:sync-history")
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)

        self.assertIn("summary", response.data)
        self.assertIn("microsoft_account", response.data)
        self.assertIn("is_connected", response.data["microsoft_account"])
        self.assertIn("needs_reconnect", response.data["microsoft_account"])
        self.assertIn("cursors", response.data)
        self.assertIn("runs", response.data)
        self.assertIn("events", response.data)

        self.assertEqual(len(response.data["cursors"]), 1)
        self.assertEqual(response.data["cursors"][0]["subject_name"], "Physics 101")
        self.assertTrue(response.data["cursors"][0]["has_delta_token"])

        self.assertGreaterEqual(len(response.data["runs"]), 1)
        self.assertEqual(response.data["runs"][0]["result"], "SUCCESS")

        self.assertGreaterEqual(len(response.data["events"]), 1)
        self.assertEqual(
            response.data["events"][0]["assignment"]["subject_name"], "Physics 101"
        )

    def test_unauthenticated_sync_history_rejected(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(reverse("api_v1_sync:sync-history")).status_code, 401
        )

    def test_demo_sync_works_for_two_users_sharing_teams_group_id(self):
        other_user = User.objects.create_user(
            username="sync_classmate", password="Password123!"
        )
        other_subject = Subject.objects.create(
            user=other_user,
            term=self.term,
            name="Physics 101",
            teams_group_id="teams_phys_101",
            color="#2563EB",
        )
        other_client = APIClient()
        other_client.force_authenticate(user=other_user)

        url = reverse("api_v1_sync:sync-teams")
        resp_a = self.client.post(url, format="json")
        self.assertEqual(resp_a.status_code, 200)
        self.assertEqual(resp_a.data["created_count"], 1)
        user_a_events_before = AssignmentEvent.objects.filter(user=self.user).count()

        resp_b = other_client.post(url, format="json")
        self.assertEqual(resp_b.status_code, 200)
        self.assertEqual(resp_b.data["created_count"], 1)

        shared_teams_id = "teams-teams_phys_101-milestone"
        asg_a = Assignment.objects.get(user=self.user, teams_id=shared_teams_id)
        asg_b = Assignment.objects.get(user=other_user, teams_id=shared_teams_id)
        self.assertNotEqual(asg_a.id, asg_b.id)
        self.assertEqual(asg_a.subject, self.subject)
        self.assertEqual(asg_b.subject, other_subject)
        self.assertEqual(
            AssignmentEvent.objects.filter(user=self.user).count(),
            user_a_events_before,
        )

        repeat_a = self.client.post(url, format="json")
        self.assertEqual(repeat_a.status_code, 200)
        self.assertEqual(repeat_a.data["created_count"], 0)
        self.assertEqual(repeat_a.data["unchanged_count"], 1)
        self.assertEqual(Assignment.objects.filter(teams_id=shared_teams_id).count(), 2)
