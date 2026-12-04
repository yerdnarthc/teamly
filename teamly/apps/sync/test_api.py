from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.assignments.models import Assignment, Priority, Status
from apps.sync.models import AssignmentEvent, GraphSandboxState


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
        self.assertEqual(response.data["created_count"], 7)

        # Graph v1.0 catalog subjects and assignments should now exist in database
        self.assertTrue(
            Assignment.objects.filter(
                user=self.user,
                subject__teams_group_id="edu-class-cs301",
                source=Assignment.Source.TEAMS,
            ).exists()
        )

    def test_repeated_sync_is_idempotent(self):
        url = reverse("api_v1_sync:sync-teams")
        # First sync creates
        resp1 = self.client.post(url, format="json")
        self.assertEqual(resp1.status_code, 200)
        self.assertEqual(resp1.data["created_count"], 7)
        # Second sync marks all 7 unchanged
        response2 = self.client.post(url, format="json")
        self.assertEqual(response2.status_code, 200)
        self.assertEqual(response2.data["created_count"], 0)
        self.assertEqual(response2.data["updated_count"], 0)
        self.assertEqual(response2.data["unchanged_count"], 7)

    def test_sync_history_returns_scoped_runs_events_and_cursors(self):
        # Trigger sync for self.user
        self.client.post(reverse("api_v1_sync:sync-teams"), format="json")

        # Create another user's sync run to verify isolation
        other_user = User.objects.create_user(
            username="other_sync_user", password="Password123!"
        )
        other_client = APIClient()
        other_client.force_authenticate(user=other_user)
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

        # 4 Graph sandbox classes + 1 pre-existing Physics 101 subject in setUp
        cursor_names = {c["subject_name"] for c in response.data["cursors"]}
        self.assertIn("CS 301 - Data Structures", cursor_names)
        graph_cursors = [
            c for c in response.data["cursors"]
            if c["subject_name"] != "Physics 101"
        ]
        self.assertEqual(len(graph_cursors), 4)
        self.assertTrue(all(c["has_delta_token"] for c in graph_cursors))

        self.assertGreaterEqual(len(response.data["runs"]), 1)
        self.assertEqual(response.data["runs"][0]["result"], "SUCCESS")

        self.assertGreaterEqual(len(response.data["events"]), 1)
        self.assertIn(
            response.data["events"][0]["assignment"]["subject_name"],
            {
                "CS 301 - Data Structures",
                "IT 312 - Software Engineering",
                "MATH 204 - Discrete Mathematics",
                "ENG 201 - Technical Writing",
            },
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
        other_client = APIClient()
        other_client.force_authenticate(user=other_user)

        url = reverse("api_v1_sync:sync-teams")
        resp_a = self.client.post(url, format="json")
        self.assertEqual(resp_a.status_code, 200)
        self.assertEqual(resp_a.data["created_count"], 7)
        user_a_events_before = AssignmentEvent.objects.filter(user=self.user).count()

        resp_b = other_client.post(url, format="json")
        self.assertEqual(resp_b.status_code, 200)
        self.assertEqual(resp_b.data["created_count"], 7)

        shared_teams_id = "edu-asg-cs301-avl"
        asg_a = Assignment.objects.get(user=self.user, teams_id=shared_teams_id)
        asg_b = Assignment.objects.get(user=other_user, teams_id=shared_teams_id)
        self.assertNotEqual(asg_a.id, asg_b.id)
        self.assertEqual(asg_a.subject.teams_group_id, "edu-class-cs301")
        self.assertEqual(asg_b.subject.teams_group_id, "edu-class-cs301")
        self.assertNotEqual(asg_a.subject_id, asg_b.subject_id)
        self.assertEqual(
            AssignmentEvent.objects.filter(user=self.user).count(),
            user_a_events_before,
        )

        repeat_a = self.client.post(url, format="json")
        self.assertEqual(repeat_a.status_code, 200)
        self.assertEqual(repeat_a.data["created_count"], 0)
        self.assertEqual(repeat_a.data["unchanged_count"], 7)
        self.assertEqual(Assignment.objects.filter(teams_id=shared_teams_id).count(), 2)


class DemoSandboxApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="sandbox_api_user", password="Password123!"
        )
        self.client.force_authenticate(user=self.user)

    @override_settings(TEAMS_DEMO_FALLBACK=False)
    def test_demo_endpoints_return_403_when_fallback_disabled(self):
        status_resp = self.client.get(reverse("api_v1_sync:sync-demo-status"))
        self.assertEqual(status_resp.status_code, 403)
        self.assertEqual(status_resp.data["error_code"], "demo_fallback_disabled")

        mutate_resp = self.client.post(
            reverse("api_v1_sync:sync-demo-mutate"),
            {"action": "drop_assignment"},
            format="json",
        )
        self.assertEqual(mutate_resp.status_code, 403)
        self.assertFalse(GraphSandboxState.objects.filter(user=self.user).exists())

        history_resp = self.client.get(reverse("api_v1_sync:sync-history"))
        self.assertEqual(history_resp.status_code, 200)
        self.assertFalse(history_resp.data["demo_fallback_enabled"])

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_demo_endpoints_require_auth_and_mutate_sandbox_when_enabled(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(reverse("api_v1_sync:sync-demo-status")).status_code, 401
        )
        self.assertEqual(
            self.client.post(
                reverse("api_v1_sync:sync-demo-mutate"),
                {"action": "drop_assignment"},
                format="json",
            ).status_code,
            401,
        )

        self.client.force_authenticate(user=self.user)
        history_resp = self.client.get(reverse("api_v1_sync:sync-history"))
        self.assertTrue(history_resp.data["demo_fallback_enabled"])

        status_resp = self.client.get(reverse("api_v1_sync:sync-demo-status"))
        self.assertEqual(status_resp.status_code, 200)
        self.assertTrue(status_resp.data["enabled"])
        self.assertEqual(status_resp.data["revision"], 1)

        mutate_resp = self.client.post(
            reverse("api_v1_sync:sync-demo-mutate"),
            {"action": "drop_assignment", "seed": 123},
            format="json",
        )
        self.assertEqual(mutate_resp.status_code, 200)
        self.assertEqual(mutate_resp.data["action"], "drop_assignment")
        self.assertEqual(mutate_resp.data["sandbox"]["revision"], 2)
        self.assertEqual(mutate_resp.data["sandbox"]["dropped_count"], 1)

    @override_settings(TEAMS_DEMO_FALLBACK=False)
    def test_demo_resource_endpoint_returns_403_when_fallback_disabled(self):
        resp = self.client.get(
            reverse(
                "api_v1_sync:sync-demo-resource",
                kwargs={"slug": "res-math204-pset3-spec"},
            )
        )
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(resp.json()["error_code"], "demo_fallback_disabled")

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_demo_resource_endpoint_serves_html_and_404_for_unknown_slug(self):
        # Browser/Custom Tab requests do not send Teamly JWT headers.
        self.client.force_authenticate(user=None)

        resp = self.client.get(
            reverse(
                "api_v1_sync:sync-demo-resource",
                kwargs={"slug": "res-math204-pset3-spec"},
            )
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("text/html", resp["Content-Type"])
        body = resp.content.decode("utf-8")
        self.assertIn("Problem_Set_3_Questions.pdf", body)
        self.assertIn("Problem Set 3", body)

        not_found = self.client.get(
            reverse(
                "api_v1_sync:sync-demo-resource",
                kwargs={"slug": "unknown-path-traversal"},
            )
        )
        self.assertEqual(not_found.status_code, 404)

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_sync_teams_populates_reachable_demo_resource_urls_for_sandbox(self):
        from apps.assignments.models import Assignment, Attachment

        mutate_resp = self.client.post(
            reverse("api_v1_sync:sync-demo-mutate"),
            {"action": "update_instructions", "seed": 7},
            format="json",
        )
        self.assertEqual(mutate_resp.status_code, 200)

        first_sync_resp = self.client.post(reverse("api_v1_sync:sync-teams"))
        self.assertEqual(first_sync_resp.status_code, 200)

        pset3 = Assignment.objects.get(
            user=self.user,
            title="Problem Set 3: Induction & Recurrence Relations",
        )
        # Seed a stale synthetic SharePoint attachment + a student USER attachment
        stale_att = Attachment.objects.create(
            assignment=pset3,
            label="Problem_Set_3_Questions.pdf",
            url_or_drive_id="https://university.sharepoint.com/sites/math204/Problem_Set_3_Questions.pdf",
            kind=Attachment.Kind.SPEC,
            added_by=Attachment.AddedBy.TEAMS,
        )
        user_att = Attachment.objects.create(
            assignment=pset3,
            label="My Notes",
            url_or_drive_id="https://example.com/my-notes",
            kind=Attachment.Kind.LINK,
            added_by=Attachment.AddedBy.USER,
        )

        sync_resp = self.client.post(reverse("api_v1_sync:sync-teams"))
        self.assertEqual(sync_resp.status_code, 200)

        self.assertFalse(Attachment.objects.filter(id=stale_att.id).exists())
        self.assertTrue(Attachment.objects.filter(id=user_att.id).exists())

        pset3_att = pset3.attachments.filter(added_by=Attachment.AddedBy.TEAMS).first()
        self.assertIsNotNone(pset3_att)
        self.assertTrue(
            pset3_att.url_or_drive_id.startswith(
                "http://testserver/api/v1/sync/demo/resources/res-math204-pset3-spec/"
            )
        )

        # Every Teams attachment across the sandbox must be reachable via the demo endpoint
        all_teams_atts = Attachment.objects.filter(
            assignment__user=self.user, added_by=Attachment.AddedBy.TEAMS
        )
        self.assertTrue(all_teams_atts.exists())
        for att in all_teams_atts:
            self.assertNotIn("university.sharepoint.com", att.url_or_drive_id)
            self.assertTrue(
                att.url_or_drive_id.startswith("http://testserver/api/v1/sync/demo/resources/")
            )
            preview_resp = self.client.get(att.url_or_drive_id)
            self.assertEqual(preview_resp.status_code, 200)
