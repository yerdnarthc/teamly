import datetime

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.academic.models import AcademicTerm, Subject
from apps.assignments.models import Assignment, PersonalNote, Priority, Status, Subtask
from apps.notifications.models import NotificationPreference, Reminder
from apps.sync.ingestion import SyncReport, ingest_subject_assignments
from .models import AssignmentEvent, SyncCursor, SyncRun


class SyncSliceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="sync_user", password="Testpass123!"
        )

    def test_anonymous_sync_redirects_to_login(self):
        response = self.client.get(reverse("sync:sync"))
        self.assertRedirects(response, reverse("login:login") + "?next=/sync/")

    def test_sync_run_str_mentions_user(self):
        run = SyncRun.objects.create(user=self.user, new_count=2)
        self.assertIn("sync_user", str(run))

    def test_sync_view_authenticated_renders_subjects_and_cursors(self):
        self.client.login(username="sync_user", password="Testpass123!")
        response = self.client.get(reverse("sync:sync"))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "sync/sync.html")

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_sync_trigger_post_executes_ingestion(self):
        term = AcademicTerm.objects.create(
            name="2026-Term-Sync",
            starts_on=datetime.date(2026, 1, 1),
            ends_on=datetime.date(2026, 6, 30),
        )
        Subject.objects.create(
            user=self.user,
            term=term,
            name="Operating Systems",
            teams_group_id="os-group-101",
        )
        self.client.login(username="sync_user", password="Testpass123!")
        response = self.client.post(reverse("sync:trigger"))
        self.assertRedirects(response, reverse("sync:sync"))

        self.assertTrue(
            Assignment.objects.filter(
                user=self.user, teams_id="teams-os-group-101-milestone"
            ).exists()
        )



class AssignmentIngestionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="ingest_user", password="Pw!")
        self.term = AcademicTerm.objects.create(
            name="2026-Term1",
            starts_on=datetime.date(2026, 1, 1),
            ends_on=datetime.date(2026, 6, 30),
        )
        self.subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="CSIT321 - Applications Dev",
            teams_group_id="teams-group-321",
        )
        self.status_not_started = Status.objects.create(code="NOT_STARTED", label="Not Started")
        self.status_in_progress = Status.objects.create(code="IN_PROGRESS", label="In Progress")
        self.priority_medium = Priority.objects.create(code="MEDIUM", rank=2)
        self.priority_urgent = Priority.objects.create(code="URGENT", rank=4)
        NotificationPreference.objects.create(user=self.user, deadline_enabled=True, lead_hours=24)

    def test_ingest_new_assignments_creates_records_and_emits_events(self):
        due = timezone.now() + datetime.timedelta(days=3)
        raw_payload = [
            {
                "id": "teams-asg-101",
                "displayName": "Midterm Lab Assignment",
                "instructions": {"content": "<p>Build a deep module.</p>"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/l/assignment/101",
            }
        ]
        report = ingest_subject_assignments(self.user, self.subject, raw_payload)

        self.assertEqual(report.created_count, 1)
        self.assertEqual(report.updated_count, 0)
        self.assertEqual(report.events_emitted, 1)

        assignment = Assignment.objects.get(teams_id="teams-asg-101")
        self.assertEqual(assignment.user, self.user)
        self.assertEqual(assignment.subject, self.subject)
        self.assertEqual(assignment.title, "Midterm Lab Assignment")
        self.assertIn("Build a deep module.", assignment.instructions)
        self.assertEqual(assignment.source, Assignment.Source.TEAMS)
        self.assertEqual(assignment.status, self.status_not_started)
        self.assertEqual(assignment.priority, self.priority_medium)

        # Check that an AssignmentEvent was emitted
        event = AssignmentEvent.objects.get(assignment=assignment)
        self.assertEqual(event.kind, "ASSIGNMENT_CREATED")

        # Check reminder was scheduled
        self.assertTrue(Reminder.objects.filter(assignment=assignment).exists())

    def test_ingest_preserves_student_managed_fields(self):
        due = timezone.now() + datetime.timedelta(days=4)
        # 1. First sync creates the assignment
        raw_payload = [
            {
                "id": "teams-asg-102",
                "displayName": "Original Title",
                "instructions": {"content": "Original instructions"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/102",
            }
        ]
        ingest_subject_assignments(self.user, self.subject, raw_payload)
        asg = Assignment.objects.get(teams_id="teams-asg-102")

        # 2. Student updates status, priority, and adds a subtask
        asg.status = self.status_in_progress
        asg.priority = self.priority_urgent
        asg.save()
        Subtask.objects.create(assignment=asg, title="Personal step 1", is_done=False)

        # 3. Next sync has updated external title and instructions
        updated_payload = [
            {
                "id": "teams-asg-102",
                "displayName": "Updated Title By Professor",
                "instructions": {"content": "Updated instructions with rubric"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/102-v2",
            }
        ]
        report = ingest_subject_assignments(self.user, self.subject, updated_payload)
        self.assertEqual(report.created_count, 0)
        self.assertEqual(report.updated_count, 1)

        asg.refresh_from_db()
        # External fields updated
        self.assertEqual(asg.title, "Updated Title By Professor")
        self.assertEqual(asg.instructions, "Updated instructions with rubric")
        self.assertEqual(asg.teams_url, "https://teams.microsoft.com/102-v2")

        # Student-managed fields STRICTLY preserved
        self.assertEqual(asg.status, self.status_in_progress)
        self.assertEqual(asg.priority, self.priority_urgent)
        self.assertEqual(asg.subtasks.count(), 1)
        self.assertEqual(asg.subtasks.first().title, "Personal step 1")

    def test_ingest_deadline_shift_reschedules_reminder(self):
        due_old = timezone.now() + datetime.timedelta(days=2)
        raw_payload = [
            {
                "id": "teams-asg-103",
                "displayName": "Project Proposal",
                "instructions": {"content": "Submit proposal"},
                "dueDateTime": due_old.isoformat(),
                "webUrl": "https://teams.microsoft.com/103",
            }
        ]
        ingest_subject_assignments(self.user, self.subject, raw_payload)
        asg = Assignment.objects.get(teams_id="teams-asg-103")
        reminder_old = Reminder.objects.get(assignment=asg)
        expected_old_remind = due_old - datetime.timedelta(hours=24)
        self.assertAlmostEqual(
            reminder_old.remind_at.timestamp(), expected_old_remind.timestamp(), delta=5
        )

        # Professor extends deadline by 3 days
        due_new = due_old + datetime.timedelta(days=3)
        raw_payload[0]["dueDateTime"] = due_new.isoformat()
        ingest_subject_assignments(self.user, self.subject, raw_payload)

        reminder_new = Reminder.objects.get(assignment=asg)
        expected_new_remind = due_new - datetime.timedelta(hours=24)
        self.assertAlmostEqual(
            reminder_new.remind_at.timestamp(), expected_new_remind.timestamp(), delta=5
        )

    def test_ingest_idempotency_and_cursor_accounting(self):
        due = timezone.now() + datetime.timedelta(days=5)
        raw_payload = [
            {
                "id": "teams-asg-104",
                "displayName": "Quiz 1",
                "instructions": {"content": "MCQ Quiz"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/104",
            }
        ]
        # Run 1
        report1 = ingest_subject_assignments(
            self.user, self.subject, raw_payload, delta_token="delta-abc"
        )
        self.assertEqual(report1.created_count, 1)

        # Run 2: Exact same payload
        report2 = ingest_subject_assignments(
            self.user, self.subject, raw_payload, delta_token="delta-xyz"
        )
        self.assertEqual(report2.created_count, 0)
        self.assertEqual(report2.updated_count, 0)
        self.assertEqual(report2.unchanged_count, 1)

        # Zero duplicates
        self.assertEqual(Assignment.objects.filter(teams_id="teams-asg-104").count(), 1)

        # SyncCursor is updated
        cursor = SyncCursor.objects.get(subject=self.subject)
        self.assertEqual(cursor.delta_link_ref, "delta-xyz")
        self.assertIsNotNone(cursor.last_ok_at)

        # SyncRun records exist
        self.assertEqual(SyncRun.objects.filter(user=self.user).count(), 2)

    def test_ingest_isolates_shared_teams_id_and_managed_data_across_users(self):
        classmate = User.objects.create_user(username="classmate_user", password="Pw!")
        classmate_subject = Subject.objects.create(
            user=classmate,
            term=self.term,
            name="CSIT321 - Applications Dev",
            teams_group_id="teams-group-321",
        )
        due = timezone.now() + datetime.timedelta(days=4)
        payload_a = [
            {
                "id": "teams-shared-201",
                "displayName": "Shared Lab 1",
                "instructions": {"content": "User A instructions"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/shared-201",
            }
        ]
        ingest_subject_assignments(
            self.user, self.subject, payload_a, delta_token="delta-user-a"
        )
        asg_a = Assignment.objects.get(user=self.user, teams_id="teams-shared-201")
        asg_a.status = self.status_in_progress
        asg_a.priority = self.priority_urgent
        asg_a.save()
        Subtask.objects.create(assignment=asg_a, title="A subtask", is_done=False)
        PersonalNote.objects.create(assignment=asg_a, body="A private note")
        user_a_events_before = AssignmentEvent.objects.filter(user=self.user).count()
        cursor_a = SyncCursor.objects.get(subject=self.subject)
        cursor_a_last_ok_before = cursor_a.last_ok_at

        # Classmate ingests the identical teams_id into their own subject
        payload_b = [
            {
                "id": "teams-shared-201",
                "displayName": "Shared Lab 1 (B view)",
                "instructions": {"content": "User B instructions"},
                "dueDateTime": due.isoformat(),
                "webUrl": "https://teams.microsoft.com/shared-201",
            }
        ]
        report_b = ingest_subject_assignments(
            classmate, classmate_subject, payload_b, delta_token="delta-user-b"
        )
        self.assertEqual(report_b.created_count, 1)
        self.assertEqual(report_b.updated_count, 0)

        asg_b = Assignment.objects.get(user=classmate, teams_id="teams-shared-201")
        self.assertNotEqual(asg_a.id, asg_b.id)
        self.assertEqual(asg_b.subject, classmate_subject)
        self.assertEqual(asg_b.status, self.status_not_started)
        self.assertEqual(asg_b.priority, self.priority_medium)
        self.assertEqual(
            AssignmentEvent.objects.filter(
                user=classmate, assignment=asg_b, kind="ASSIGNMENT_CREATED"
            ).count(),
            1,
        )

        # User A's subject, cursor, assignment, managed state, and event stream are untouched
        self.subject.refresh_from_db()
        cursor_a.refresh_from_db()
        self.assertEqual(self.subject.teams_group_id, "teams-group-321")
        self.assertEqual(self.subject.name, "CSIT321 - Applications Dev")
        self.assertEqual(cursor_a.delta_link_ref, "delta-user-a")
        self.assertEqual(cursor_a.last_ok_at, cursor_a_last_ok_before)
        asg_a.refresh_from_db()
        self.assertEqual(asg_a.user, self.user)
        self.assertEqual(asg_a.subject, self.subject)
        self.assertEqual(asg_a.title, "Shared Lab 1")
        self.assertEqual(asg_a.status, self.status_in_progress)
        self.assertEqual(asg_a.priority, self.priority_urgent)
        self.assertEqual(asg_a.subtasks.count(), 1)
        self.assertEqual(asg_a.notes.count(), 1)
        self.assertEqual(
            AssignmentEvent.objects.filter(user=self.user).count(),
            user_a_events_before,
        )

        # Repeated sync remains idempotent for both users
        repeat_a = ingest_subject_assignments(self.user, self.subject, payload_a)
        repeat_b = ingest_subject_assignments(classmate, classmate_subject, payload_b)
        self.assertEqual((repeat_a.created_count, repeat_a.updated_count, repeat_a.unchanged_count), (0, 0, 1))
        self.assertEqual((repeat_b.created_count, repeat_b.updated_count, repeat_b.unchanged_count), (0, 0, 1))
        self.assertEqual(Assignment.objects.filter(teams_id="teams-shared-201").count(), 2)

