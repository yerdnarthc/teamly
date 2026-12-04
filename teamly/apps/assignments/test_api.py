from datetime import timedelta
from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.ai_assistant.advisor import analyze_assignment
from apps.assignments.models import Assignment, Priority, Status, Subtask


class AssignmentApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="student_api", password="Password123!"
        )
        self.other_user = User.objects.create_user(
            username="other_student", password="Password123!"
        )

        # Authenticate via JWT for all requests
        self.client.force_authenticate(user=self.user)

        self.status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        self.status_in_progress, _ = Status.objects.get_or_create(
            code="IN_PROGRESS", defaults={"label": "In Progress"}
        )
        self.status_done, _ = Status.objects.get_or_create(
            code="COMPLETED", defaults={"label": "Completed"}
        )
        self.priority_low, _ = Priority.objects.get_or_create(
            code="LOW", defaults={"rank": 1}
        )
        self.priority_med, _ = Priority.objects.get_or_create(
            code="MED", defaults={"rank": 2}
        )
        self.priority_high, _ = Priority.objects.get_or_create(
            code="HIGH", defaults={"rank": 3}
        )
        self.priority_urgent, _ = Priority.objects.get_or_create(
            code="URGENT", defaults={"rank": 4}
        )

        self.term, _ = AcademicTerm.objects.get_or_create(
            name="First Term 2026", defaults={"starts_on": "2026-01-01", "ends_on": "2026-06-30"}
        )
        self.subject, _ = Subject.objects.get_or_create(
            user=self.user, term=self.term, name="CS 101", color="#3B82F6", teams_group_id="teams_cs101"
        )

        self.assignment = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority_high,
            title="Implement Sorting Algorithm",
            instructions="1. Implement Quicksort.\n2. Write unit tests.\n3. Benchmark performance.",
            due_at=timezone.now() + timedelta(days=2),
        )

        self.subtask = Subtask.objects.create(
            assignment=self.assignment,
            title="Setup test scaffolding",
            is_done=False,
        )

        # Another user's assignment (for security scoping checks)
        self.other_assignment = Assignment.objects.create(
            user=self.other_user,
            status=self.status_todo,
            priority=self.priority_med,
            title="Other Student Secret Assignment",
        )

    def test_list_assignments_scoped_to_user(self):
        url = reverse("api_v1_assignments:assignment-list")
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        # Should only see own assignment, never other_user's
        results = response.data if isinstance(response.data, list) else response.data.get("results", [])
        titles = [a["title"] for a in results]
        self.assertIn("Implement Sorting Algorithm", titles)
        self.assertNotIn("Other Student Secret Assignment", titles)

    def test_retrieve_assignment_detail_with_subtasks_and_ai(self):
        # Generate AI summary to test embedded AI details
        analyze_assignment(self.assignment)

        url = reverse("api_v1_assignments:assignment-detail", args=[self.assignment.id])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["title"], "Implement Sorting Algorithm")
        self.assertEqual(response.data["status"]["code"], "NOT_STARTED")
        self.assertEqual(response.data["priority"]["code"], "HIGH")
        self.assertEqual(len(response.data["subtasks"]), 1)
        self.assertEqual(response.data["subtasks"][0]["title"], "Setup test scaffolding")
        self.assertIsNotNone(response.data["ai_summary"])
        self.assertIn("suggested_subtasks", response.data["ai_summary"])

    def test_retrieve_other_user_assignment_forbidden_or_404(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.other_assignment.id])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 404)

    def test_create_assignment_scoped_to_request_user(self):
        url = reverse("api_v1_assignments:assignment-list")
        payload = {
            "title": "New Mobile Assignment",
            "instructions": "Study chapter 4",
            "subject_id": self.subject.id,
            "status_code": "NOT_STARTED",
            "priority_code": "HIGH",
        }
        response = self.client.post(url, payload, format="json")
        self.assertEqual(response.status_code, 201)
        created_id = response.data["id"]
        created = Assignment.objects.get(id=created_id)
        self.assertEqual(created.user, self.user)
        self.assertEqual(created.title, "New Mobile Assignment")

    def test_update_assignment_status(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.assignment.id])
        response = self.client.patch(url, {"status_code": "COMPLETED"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assignment.refresh_from_db()
        self.assertEqual(self.assignment.status.code, "COMPLETED")

    def test_toggle_subtask_completion(self):
        url = reverse("api_v1_assignments:subtask-toggle", args=[self.subtask.id])
        response = self.client.post(url, format="json")
        self.assertEqual(response.status_code, 200)
        self.subtask.refresh_from_db()
        self.assertTrue(self.subtask.is_done)

        # Toggle back
        response = self.client.post(url, format="json")
        self.assertEqual(response.status_code, 200)
        self.subtask.refresh_from_db()
        self.assertFalse(self.subtask.is_done)

    def test_adopt_suggested_ai_subtask(self):
        url = reverse(
            "api_v1_assignments:assignment-adopt-subtask", args=[self.assignment.id]
        )
        payload = {"title": "Benchmark performance"}
        response = self.client.post(url, payload, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertTrue(
            Subtask.objects.filter(
                assignment=self.assignment, title="Benchmark performance"
            ).exists()
        )

    def test_list_upcoming_assignments(self):
        # Create an assignment due tomorrow, one due next week, and a completed one
        Assignment.objects.create(
            user=self.user,
            status=self.status_todo,
            priority=self.priority_med,
            title="Due Tomorrow Task",
            due_at=timezone.now() + timedelta(days=1),
        )
        Assignment.objects.create(
            user=self.user,
            status=self.status_done,
            priority=self.priority_med,
            title="Completed Task (Should be excluded)",
            due_at=timezone.now() + timedelta(days=1),
        )
        url = reverse("api_v1_assignments:assignment-list") + "?upcoming=true"
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        results = response.data["results"]
        titles = [a["title"] for a in results]
        self.assertIn("Due Tomorrow Task", titles)
        self.assertIn("Implement Sorting Algorithm", titles)
        self.assertNotIn("Completed Task (Should be excluded)", titles)
        # Verify chronological ordering
        self.assertEqual(titles[0], "Due Tomorrow Task")
        self.assertEqual(titles[1], "Implement Sorting Algorithm")

    def test_get_workload_metrics(self):
        url = reverse("api_v1_assignments:assignment-metrics")
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("total_count", response.data)
        self.assertIn("completed_count", response.data)
        self.assertIn("active_count", response.data)
        self.assertIn("overdue_count", response.data)
        self.assertEqual(response.data["total_count"], 1)
        self.assertEqual(response.data["active_count"], 1)
        self.assertEqual(response.data["completed_count"], 0)

    def test_partial_update_assignment_fields_and_clear_optional_fields(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.assignment.id])
        new_due = (timezone.now() + timedelta(days=5)).replace(microsecond=0)
        response = self.client.patch(
            url,
            {
                "title": "Updated Sorting Algorithm",
                "instructions": "Updated rubric notes.",
                "due_at": new_due.isoformat(),
                "priority_code": "MEDIUM",
                "status_code": "IN_PROGRESS",
                "subject_id": None,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assignment.refresh_from_db()
        self.assertEqual(self.assignment.title, "Updated Sorting Algorithm")
        self.assertEqual(self.assignment.instructions, "Updated rubric notes.")
        self.assertEqual(self.assignment.due_at, new_due)
        self.assertEqual(self.assignment.priority.code, "MED")
        self.assertIsNone(self.assignment.subject)

        # Clear due_at to null
        clear_resp = self.client.patch(url, {"due_at": None}, format="json")
        self.assertEqual(clear_resp.status_code, 200)
        self.assignment.refresh_from_db()
        self.assertIsNone(self.assignment.due_at)

    def test_update_other_user_assignment_returns_404(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.other_assignment.id])
        response = self.client.patch(url, {"title": "Hijacked Title"}, format="json")
        self.assertEqual(response.status_code, 404)
        self.other_assignment.refresh_from_db()
        self.assertEqual(self.other_assignment.title, "Other Student Secret Assignment")

    def test_delete_own_assignment_returns_204(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.assignment.id])
        response = self.client.delete(url)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Assignment.objects.filter(id=self.assignment.id).exists())

    def test_delete_other_user_assignment_returns_404(self):
        url = reverse("api_v1_assignments:assignment-detail", args=[self.other_assignment.id])
        response = self.client.delete(url)
        self.assertEqual(response.status_code, 404)
        self.assertTrue(Assignment.objects.filter(id=self.other_assignment.id).exists())

    def test_search_assignments_by_keyword_q(self):
        Assignment.objects.create(
            user=self.user,
            status=self.status_in_progress,
            priority=self.priority_med,
            title="Database Indexing Lab",
            instructions="Benchmark B-tree vs hash index.",
        )
        url = reverse("api_v1_assignments:assignment-list")

        # Match by title
        resp_title = self.client.get(url, {"q": "sorting"})
        self.assertEqual(resp_title.status_code, 200)
        titles = [a["title"] for a in resp_title.data["results"]]
        self.assertEqual(titles, ["Implement Sorting Algorithm"])

        # Match by instructions
        resp_instr = self.client.get(url, {"q": "B-tree"})
        self.assertEqual(resp_instr.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_instr.data["results"]],
            ["Database Indexing Lab"],
        )

        # Match by subject name
        resp_subj = self.client.get(url, {"q": "CS 101"})
        self.assertEqual(resp_subj.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_subj.data["results"]],
            ["Implement Sorting Algorithm"],
        )

    def test_filter_assignments_combined_status_priority_and_subject(self):
        Assignment.objects.create(
            user=self.user,
            status=self.status_in_progress,
            priority=self.priority_med,
            title="Database Indexing Lab",
        )
        url = reverse("api_v1_assignments:assignment-list")

        resp = self.client.get(
            url,
            {
                "status": "IN_PROGRESS",
                "priority": "MEDIUM",
                "q": "Indexing",
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp.data["results"]],
            ["Database Indexing Lab"],
        )

        resp_subj = self.client.get(
            url,
            {"subject": self.subject.id, "status": "NOT_STARTED", "priority": "HIGH"},
        )
        self.assertEqual(resp_subj.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_subj.data["results"]],
            ["Implement Sorting Algorithm"],
        )

    def test_create_update_complete_assignment_manages_reminder(self):
        from datetime import timedelta
        from django.utils import timezone
        from apps.notifications.models import Reminder

        due_1 = (timezone.now() + timedelta(days=3)).replace(microsecond=0)
        create_resp = self.client.post(
            reverse("api_v1_assignments:assignment-list"),
            {
                "title": "Reminder Hook Test",
                "due_at": due_1.isoformat(),
                "status_code": "NOT_STARTED",
                "priority_code": "HIGH",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, 201)
        assignment_id = create_resp.data["id"]
        reminder = Reminder.objects.get(assignment_id=assignment_id, is_sent=False)
        self.assertEqual(reminder.remind_at, due_1 - timedelta(hours=24))

        due_2 = (timezone.now() + timedelta(days=5)).replace(microsecond=0)
        detail_url = reverse("api_v1_assignments:assignment-detail", args=[assignment_id])
        patch_due = self.client.patch(
            detail_url,
            {"due_at": due_2.isoformat()},
            format="json",
        )
        self.assertEqual(patch_due.status_code, 200)
        reminder.refresh_from_db()
        self.assertEqual(reminder.remind_at, due_2 - timedelta(hours=24))

        patch_done = self.client.patch(
            detail_url,
            {"status_code": "COMPLETED"},
            format="json",
        )
        self.assertEqual(patch_done.status_code, 200)
        self.assertFalse(
            Reminder.objects.filter(assignment_id=assignment_id, is_sent=False).exists()
        )

    def test_default_ordering_chronological_due_at_nulls_last(self):
        from datetime import timedelta
        from django.utils import timezone

        now = timezone.now()
        self.assignment.due_at = now + timedelta(days=5)
        self.assignment.save(update_fields=["due_at"])

        Assignment.objects.create(
            user=self.user,
            title="Undated Task",
            due_at=None,
            status=self.status_todo,
            priority=self.priority_med,
        )
        Assignment.objects.create(
            user=self.user,
            title="Sooner Task",
            due_at=now + timedelta(days=1),
            status=self.status_todo,
            priority=self.priority_high,
        )

        resp = self.client.get(reverse("api_v1_assignments:assignment-list"))
        self.assertEqual(resp.status_code, 200)
        titles = [item["title"] for item in resp.data["results"]]
        self.assertEqual(titles, ["Sooner Task", self.assignment.title, "Undated Task"])

    def test_teams_assignment_external_fields_are_immutable(self):
        from datetime import timedelta
        from django.utils import timezone

        due_1 = (timezone.now() + timedelta(days=2)).replace(microsecond=0)
        due_2 = (timezone.now() + timedelta(days=6)).replace(microsecond=0)
        teams_asg = Assignment.objects.create(
            user=self.user,
            title="Teams Official Lab",
            instructions="Original professor rubric.",
            due_at=due_1,
            source=Assignment.Source.TEAMS,
            teams_id="teams-ext-001",
            status=self.status_todo,
            priority=self.priority_med,
        )
        detail_url = reverse("api_v1_assignments:assignment-detail", args=[teams_asg.id])

        # Attempting to mutate external fields must be rejected
        bad_resp = self.client.patch(
            detail_url,
            {
                "title": "Tampered Title",
                "instructions": "Tampered instructions",
                "due_at": due_2.isoformat(),
                "status_code": "IN_PROGRESS",
            },
            format="json",
        )
        self.assertEqual(bad_resp.status_code, 400)
        teams_asg.refresh_from_db()
        self.assertEqual(teams_asg.title, "Teams Official Lab")
        self.assertEqual(teams_asg.instructions, "Original professor rubric.")
        self.assertEqual(teams_asg.due_at, due_1)

        # Updating only Teamly-managed fields succeeds
        ok_resp = self.client.patch(
            detail_url,
            {
                "status_code": "IN_PROGRESS",
                "priority_code": "HIGH",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, 200)
        teams_asg.refresh_from_db()
        self.assertEqual(teams_asg.status.code, "IN_PROGRESS")
        self.assertEqual(teams_asg.priority.code, "HIGH")

    def test_assignment_sorting_options(self):
        from datetime import timedelta
        from django.utils import timezone
        from apps.academic.models import AcademicTerm, Subject

        now = timezone.now()
        term, _ = AcademicTerm.objects.get_or_create(
            name="Sort Term 2026",
            defaults={"starts_on": "2026-01-01", "ends_on": "2026-06-30"},
        )
        subj_a, _ = Subject.objects.get_or_create(
            user=self.user,
            term=term,
            name="Algorithms",
            defaults={"color": "#2563EB", "teams_group_id": "teams_alg_sort"},
        )
        subj_z, _ = Subject.objects.get_or_create(
            user=self.user,
            term=term,
            name="Zoology",
            defaults={"color": "#10B981", "teams_group_id": "teams_zoo_sort"},
        )

        self.assignment.due_at = now + timedelta(days=5)
        self.assignment.subject = subj_z
        self.assignment.priority = self.priority_med
        self.assignment.save()

        asg_high = Assignment.objects.create(
            user=self.user,
            title="High Priority Early",
            due_at=now + timedelta(days=1),
            subject=subj_a,
            status=self.status_done,
            priority=self.priority_high,
        )

        url = reverse("api_v1_assignments:assignment-list")

        # due_desc (nulls last)
        resp_desc = self.client.get(url, {"sort": "due_desc"})
        self.assertEqual(resp_desc.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_desc.data["results"]],
            [self.assignment.title, asg_high.title],
        )

        # priority (highest rank first)
        resp_prio = self.client.get(url, {"sort": "priority"})
        self.assertEqual(resp_prio.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_prio.data["results"]],
            [asg_high.title, self.assignment.title],
        )

        # subject (alphabetical by subject name)
        resp_subj = self.client.get(url, {"sort": "subject"})
        self.assertEqual(resp_subj.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_subj.data["results"]],
            [asg_high.title, self.assignment.title],
        )

        # status (alphabetical by status label: Completed before Not Started)
        resp_status = self.client.get(url, {"sort": "status"})
        self.assertEqual(resp_status.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp_status.data["results"]],
            [asg_high.title, self.assignment.title],
        )

    def test_priority_sort_orders_urgent_before_low(self):
        self.assignment.delete()
        now = timezone.now()
        Assignment.objects.create(
            user=self.user,
            title="HIGH Undated",
            due_at=None,
            status=self.status_todo,
            priority=self.priority_high,
        )
        high_later = Assignment.objects.create(
            user=self.user,
            title="HIGH Later",
            due_at=now + timedelta(days=3),
            status=self.status_todo,
            priority=self.priority_high,
        )
        Assignment.objects.create(
            user=self.user,
            title="HIGH Sooner",
            due_at=now + timedelta(days=1),
            status=self.status_todo,
            priority=self.priority_high,
        )
        Assignment.objects.create(
            user=self.user,
            title="HIGH SameDue Older",
            due_at=high_later.due_at,
            status=self.status_todo,
            priority=self.priority_high,
        )
        for code, prio in [
            ("LOW", self.priority_low),
            ("MED", self.priority_med),
            ("URGENT", self.priority_urgent),
        ]:
            Assignment.objects.create(
                user=self.user,
                title=f"{code} Task",
                status=self.status_todo,
                priority=prio,
            )

        resp = self.client.get(
            reverse("api_v1_assignments:assignment-list"), {"sort": "priority"}
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            [a["title"] for a in resp.data["results"]],
            [
                "URGENT Task",
                "HIGH Sooner",
                "HIGH SameDue Older",
                "HIGH Later",
                "HIGH Undated",
                "MED Task",
                "LOW Task",
            ],
        )

    def test_invalid_subject_query_param_returns_400(self):
        url = reverse("api_v1_assignments:assignment-list")
        for bad_val in ("abc", "1.5"):
            resp = self.client.get(url, {"subject": bad_val})
            self.assertEqual(resp.status_code, 400)

    def test_list_assignments_constant_query_count_and_subtask_annotations(self):
        for i in range(5):
            asg = Assignment.objects.create(
                user=self.user,
                subject=self.subject,
                status=self.status_todo,
                priority=self.priority_med,
                title=f"Annotated Task {i}",
            )
            Subtask.objects.create(assignment=asg, title="Done sub", is_done=True)
            Subtask.objects.create(assignment=asg, title="Todo sub", is_done=False)

        url = reverse("api_v1_assignments:assignment-list")
        with self.assertNumQueries(2):
            resp = self.client.get(url)

        self.assertEqual(resp.status_code, 200)
        by_title = {item["title"]: item for item in resp.data["results"]}
        self.assertEqual(by_title["Annotated Task 0"]["subtask_count"], 2)
        self.assertEqual(by_title["Annotated Task 0"]["completed_subtask_count"], 1)
        self.assertEqual(by_title["Implement Sorting Algorithm"]["subtask_count"], 1)
        self.assertEqual(by_title["Implement Sorting Algorithm"]["completed_subtask_count"], 0)

    def test_list_assignments_pagination_defaults_and_max_page_size(self):
        for i in range(27):
            Assignment.objects.create(
                user=self.user,
                status=self.status_todo,
                priority=self.priority_med,
                title=f"Paginated Task {i:02d}",
            )

        url = reverse("api_v1_assignments:assignment-list")
        page1 = self.client.get(url)
        self.assertEqual(page1.status_code, 200)
        self.assertEqual(page1.data["count"], 28)
        self.assertIsNotNone(page1.data["next"])
        self.assertIsNone(page1.data["previous"])
        self.assertEqual(len(page1.data["results"]), 25)

        page2 = self.client.get(url, {"page": 2})
        self.assertEqual(page2.status_code, 200)
        self.assertEqual(len(page2.data["results"]), 3)

        custom_page = self.client.get(url, {"page_size": 10})
        self.assertEqual(custom_page.status_code, 200)
        self.assertEqual(len(custom_page.data["results"]), 10)

        # Ensure page_size=500 is capped at 100
        for i in range(80):
            Assignment.objects.create(
                user=self.user,
                status=self.status_todo,
                priority=self.priority_med,
                title=f"Extra Task {i:02d}",
            )
        capped = self.client.get(url, {"page_size": 500})
        self.assertEqual(capped.status_code, 200)
        self.assertEqual(len(capped.data["results"]), 100)

    def test_create_assignment_on_empty_status_and_priority_tables(self):
        Assignment.objects.all().delete()
        Status.objects.all().delete()
        Priority.objects.all().delete()

        url = reverse("api_v1_assignments:assignment-list")
        resp = self.client.post(url, {"title": "Fresh DB Assignment"}, format="json")
        self.assertEqual(resp.status_code, 201)

        created = Assignment.objects.get(id=resp.data["id"])
        self.assertEqual(created.status.code, "NOT_STARTED")
        self.assertEqual(created.priority.code, "MEDIUM")
        self.assertEqual(created.priority.rank, 2)

        # Also verify explicit default codes on empty lookup tables (mobile payload)
        Assignment.objects.all().delete()
        Status.objects.all().delete()
        Priority.objects.all().delete()
        explicit_resp = self.client.post(
            url,
            {
                "title": "Explicit Defaults Assignment",
                "status_code": "NOT_STARTED",
                "priority_code": "MEDIUM",
            },
            format="json",
        )
        self.assertEqual(explicit_resp.status_code, 201)
        explicit_created = Assignment.objects.get(id=explicit_resp.data["id"])
        self.assertEqual(explicit_created.status.code, "NOT_STARTED")
        self.assertEqual(explicit_created.priority.code, "MEDIUM")

    def test_create_manual_subtask_and_reject_blank_or_other_user(self):
        url = reverse(
            "api_v1_assignments:assignment-subtasks", args=[self.assignment.id]
        )
        resp = self.client.post(url, {"title": "  Write edge cases  "}, format="json")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["title"], "Write edge cases")
        self.assertFalse(resp.data["is_done"])
        self.assertEqual(resp.data["sort_order"], 1)

        blank_resp = self.client.post(url, {"title": "   "}, format="json")
        self.assertEqual(blank_resp.status_code, 400)

        other_url = reverse(
            "api_v1_assignments:assignment-subtasks", args=[self.other_assignment.id]
        )
        other_resp = self.client.post(
            other_url, {"title": "Unauthorized"}, format="json"
        )
        self.assertEqual(other_resp.status_code, 404)

    def test_update_and_reorder_subtask_scoped_to_owner(self):
        url = reverse("api_v1_assignments:subtask-detail", args=[self.subtask.id])
        resp = self.client.patch(
            url,
            {"title": "  Refined scaffolding  ", "is_done": True, "sort_order": 3},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.subtask.refresh_from_db()
        self.assertEqual(self.subtask.title, "Refined scaffolding")
        self.assertTrue(self.subtask.is_done)
        self.assertEqual(self.subtask.sort_order, 3)

        blank_resp = self.client.patch(url, {"title": "   "}, format="json")
        self.assertEqual(blank_resp.status_code, 400)

        other_subtask = Subtask.objects.create(
            assignment=self.other_assignment, title="Secret Subtask"
        )
        other_url = reverse("api_v1_assignments:subtask-detail", args=[other_subtask.id])
        other_resp = self.client.patch(other_url, {"title": "Hijacked"}, format="json")
        self.assertEqual(other_resp.status_code, 404)
        other_subtask.refresh_from_db()
        self.assertEqual(other_subtask.title, "Secret Subtask")

    def test_delete_subtask_scoped_to_owner(self):
        url = reverse("api_v1_assignments:subtask-detail", args=[self.subtask.id])
        resp = self.client.delete(url)
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(Subtask.objects.filter(id=self.subtask.id).exists())

        other_subtask = Subtask.objects.create(
            assignment=self.other_assignment, title="Protected Subtask"
        )
        other_url = reverse("api_v1_assignments:subtask-detail", args=[other_subtask.id])
        other_resp = self.client.delete(other_url)
        self.assertEqual(other_resp.status_code, 404)
        self.assertTrue(Subtask.objects.filter(id=other_subtask.id).exists())

    def test_reorder_subtasks_bulk_endpoint_and_ownership(self):
        s2 = Subtask.objects.create(assignment=self.assignment, title="Second", sort_order=1)
        s3 = Subtask.objects.create(assignment=self.assignment, title="Third", sort_order=2)
        url = reverse(
            "api_v1_assignments:assignment-reorder-subtasks",
            args=[self.assignment.id],
        )

        resp = self.client.post(
            url,
            {"subtask_ids": [s3.id, self.subtask.id, s2.id]},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual([s["id"] for s in resp.data], [s3.id, self.subtask.id, s2.id])
        self.assertEqual([s["sort_order"] for s in resp.data], [0, 1, 2])
        self.assertEqual(
            list(self.assignment.subtasks.values_list("id", flat=True)),
            [s3.id, self.subtask.id, s2.id],
        )

        # Invalid payloads and foreign subtask IDs return 400
        self.assertEqual(self.client.post(url, {"subtask_ids": []}, format="json").status_code, 400)
        other_sub = Subtask.objects.create(assignment=self.other_assignment, title="Foreign")
        self.assertEqual(
            self.client.post(url, {"subtask_ids": [other_sub.id]}, format="json").status_code,
            400,
        )

        # Foreign assignment returns 404
        other_url = reverse(
            "api_v1_assignments:assignment-reorder-subtasks",
            args=[self.other_assignment.id],
        )
        self.assertEqual(
            self.client.post(other_url, {"subtask_ids": [other_sub.id]}, format="json").status_code,
            404,
        )

    def test_metrics_detail_create_update_and_subtask_query_counts(self):
        metrics_url = reverse("api_v1_assignments:assignment-metrics")
        with self.assertNumQueries(1):
            metrics_resp = self.client.get(metrics_url)
        self.assertEqual(metrics_resp.status_code, 200)

        detail_url = reverse(
            "api_v1_assignments:assignment-detail", args=[self.assignment.id]
        )
        with self.assertNumQueries(5):
            detail_resp = self.client.get(detail_url)
        self.assertEqual(detail_resp.status_code, 200)
        self.assertIn("ai_summary", detail_resp.data)

        list_url = reverse("api_v1_assignments:assignment-list")
        create_resp = self.client.post(
            list_url,
            {
                "title": "Full Detail Create",
                "subject_id": self.subject.id,
                "status_code": "NOT_STARTED",
                "priority_code": "HIGH",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, 201)
        self.assertEqual(create_resp.data["status"]["code"], "NOT_STARTED")
        self.assertEqual(create_resp.data["priority"]["code"], "HIGH")
        self.assertEqual(create_resp.data["subject"]["id"], self.subject.id)
        self.assertIn("subtasks", create_resp.data)
        self.assertIn("ai_summary", create_resp.data)

        patch_resp = self.client.patch(
            detail_url,
            {"title": "Updated Full Detail"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.data["title"], "Updated Full Detail")
        self.assertIn("status", patch_resp.data)
        self.assertIn("subtasks", patch_resp.data)

        subtask_url = reverse(
            "api_v1_assignments:assignment-subtasks", args=[self.assignment.id]
        )
        with self.assertNumQueries(3):
            sub_resp = self.client.post(
                subtask_url, {"title": "Fast subtask"}, format="json"
            )
        self.assertEqual(sub_resp.status_code, 201)

        adopt_url = reverse(
            "api_v1_assignments:assignment-adopt-subtask", args=[self.assignment.id]
        )
        adopt_resp = self.client.post(
            adopt_url, {"title": "Adopted last"}, format="json"
        )
        self.assertEqual(adopt_resp.status_code, 201)
        self.assertGreater(adopt_resp.data["sort_order"], sub_resp.data["sort_order"])

    def test_personal_notes_crud_and_ownership(self):
        teams_asg = Assignment.objects.create(
            user=self.user,
            title="Teams Lab",
            instructions="Read-only Teams instructions.",
            source=Assignment.Source.TEAMS,
            teams_id="teams-notes-001",
            status=self.status_todo,
            priority=self.priority_med,
        )
        notes_url = reverse("api_v1_assignments:assignment-notes", args=[teams_asg.id])

        # Blank body rejected
        blank_resp = self.client.post(notes_url, {"body": "   "}, format="json")
        self.assertEqual(blank_resp.status_code, 400)

        # Create personal note on Teams assignment (student-owned field)
        create_resp = self.client.post(
            notes_url,
            {"body": "  Prof said skip Q3.  "},
            format="json",
        )
        self.assertEqual(create_resp.status_code, 201)
        self.assertEqual(create_resp.data["body"], "Prof said skip Q3.")
        note_id = create_resp.data["id"]

        # Included in assignment detail
        detail_url = reverse("api_v1_assignments:assignment-detail", args=[teams_asg.id])
        detail_resp = self.client.get(detail_url)
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(len(detail_resp.data["notes"]), 1)
        self.assertEqual(detail_resp.data["notes"][0]["body"], "Prof said skip Q3.")

        # Another user cannot edit or delete this note
        other = User.objects.create_user(username="other_note_user", password="pw")
        self.client.force_authenticate(user=other)
        note_detail_url = reverse("api_v1_assignments:note-detail", args=[note_id])
        self.assertEqual(
            self.client.patch(note_detail_url, {"body": "Tamper"}, format="json").status_code,
            404,
        )
        self.assertEqual(self.client.delete(note_detail_url).status_code, 404)

        # Owner can edit (non-blank) and delete
        self.client.force_authenticate(user=self.user)
        self.assertEqual(
            self.client.patch(note_detail_url, {"body": "   "}, format="json").status_code,
            400,
        )
        patch_resp = self.client.patch(
            note_detail_url,
            {"body": "  Prof said skip Q3 and Q4.  "},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.data["body"], "Prof said skip Q3 and Q4.")
        self.assertEqual(self.client.delete(note_detail_url).status_code, 204)
        self.assertEqual(teams_asg.notes.count(), 0)



