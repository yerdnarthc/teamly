import datetime
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.ai_assistant.models import DeadlineHistory
from apps.assignments.models import (
    Assignment,
    Attachment,
    PersonalNote,
    Priority,
    Status,
    Subtask,
    Tag,
)
from apps.notifications.models import NotificationPreference, Reminder
from apps.sync.ingestion import (
    DEADLINE_SOURCE_NOTIF,
    EVENT_DEADLINE_CHANGED,
    EVENT_NOTIFICATION_CAPTURED,
    ingest_teams_notification,
)
from apps.sync.models import AssignmentEvent
from apps.sync.notification_parser import (
    INTENT_CREATED,
    INTENT_UPDATED,
    NotificationParseError,
    parse_teams_notification,
)


class TeamsNotificationParserTests(SimpleTestCase):
    def setUp(self):
        self.posted_at = timezone.make_aware(
            datetime.datetime(2026, 10, 10, 9, 30, 0),
            datetime.timezone.utc,
        )

    def test_parses_subject_title_and_explicit_due_date(self):
        parsed = parse_teams_notification(
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
            channel_id="edu_assignments",
            package_name="com.microsoft.teams",
        )
        self.assertEqual(parsed.subject_name, "CS 301 - Data Structures")
        self.assertEqual(parsed.assignment_title, "Lab 4: Binary Trees")
        self.assertEqual(parsed.intent, INTENT_CREATED)
        self.assertEqual(parsed.due_at.year, 2026)
        self.assertEqual(parsed.due_at.month, 10)
        self.assertEqual(parsed.due_at.day, 15)
        self.assertEqual(parsed.due_at.hour, 23)
        self.assertEqual(parsed.due_at.minute, 59)

    def test_parses_generic_assignments_title_with_colon_subject_and_posted_verb(self):
        parsed = parse_teams_notification(
            title="Assignments",
            body="CS 101: Problem Set 3 posted",
            posted_at=self.posted_at,
        )
        self.assertEqual(parsed.subject_name, "CS 101")
        self.assertEqual(parsed.assignment_title, "Problem Set 3")
        self.assertEqual(parsed.intent, INTENT_CREATED)
        self.assertIsNone(parsed.due_at)

    def test_parses_relative_tomorrow_due_date(self):
        parsed = parse_teams_notification(
            title="CS 301 - Data Structures",
            body="Lab 4: Binary Trees is due tomorrow at 11:59 PM",
            posted_at=self.posted_at,
            channel_id="edu_assignments",
        )
        self.assertEqual(parsed.subject_name, "CS 301 - Data Structures")
        self.assertEqual(parsed.assignment_title, "Lab 4: Binary Trees")
        self.assertEqual(parsed.due_at.date(), datetime.date(2026, 10, 11))
        self.assertEqual(parsed.due_at.hour, 23)
        self.assertEqual(parsed.due_at.minute, 59)

    def test_parses_due_date_changed_update_intent_with_matching_title(self):
        created = parse_teams_notification(
            title="IT 302",
            body="New assignment: Database Normalization",
            posted_at=self.posted_at,
        )
        updated = parse_teams_notification(
            title="IT 302",
            body="Database Normalization due date changed to Nov 5",
            posted_at=self.posted_at,
        )
        self.assertEqual(created.assignment_title, "Database Normalization")
        self.assertEqual(updated.assignment_title, created.assignment_title)
        self.assertEqual(updated.subject_name, "IT 302")
        self.assertEqual(updated.intent, INTENT_UPDATED)
        self.assertEqual(updated.due_at.month, 11)
        self.assertEqual(updated.due_at.day, 5)
        self.assertEqual(updated.due_at.hour, 23)
        self.assertEqual(updated.due_at.minute, 59)

    def test_parses_updated_assignment_with_full_year_and_sub_text(self):
        parsed = parse_teams_notification(
            title="Assignments",
            sub_text="Software Engineering 2",
            body="Updated assignment: Sprint 2 Demo due Oct 20, 2026 at 5:00 PM",
            posted_at=self.posted_at,
        )
        self.assertEqual(parsed.subject_name, "Software Engineering 2")
        self.assertEqual(parsed.assignment_title, "Sprint 2 Demo")
        self.assertEqual(parsed.intent, INTENT_UPDATED)
        self.assertEqual(parsed.due_at.year, 2026)
        self.assertEqual(parsed.due_at.month, 10)
        self.assertEqual(parsed.due_at.day, 20)
        self.assertEqual(parsed.due_at.hour, 17)
        self.assertEqual(parsed.due_at.minute, 0)

    def test_rejects_non_teams_package(self):
        with self.assertRaises(NotificationParseError) as ctx:
            parse_teams_notification(
                title="Assignments",
                body="New assignment: Essay 1",
                posted_at=self.posted_at,
                package_name="com.whatsapp",
                channel_id="edu_assignments",
            )
        self.assertEqual(ctx.exception.code, "unsupported_package")

    def test_rejects_private_chat_mentioning_assignment_word(self):
        with self.assertRaises(NotificationParseError) as ctx:
            parse_teams_notification(
                title="Juan Dela Cruz",
                body="Hey did you finish the assignment?",
                posted_at=self.posted_at,
                channel_id="chat_1on1",
            )
        self.assertEqual(ctx.exception.code, "non_assignment_notification")

        with self.assertRaises(NotificationParseError) as ctx2:
            parse_teams_notification(
                title="Maria Santos",
                body="Can you send me the assignment notes?",
                posted_at=self.posted_at,
            )
        self.assertEqual(ctx2.exception.code, "non_assignment_notification")

    def test_rejects_calls_meetings_and_reactions(self):
        for title, body, channel_id in [
            ("Prof. Reyes", "Incoming call", "calls"),
            ("CS 301", "Prof. Reyes started a meeting", "meetings"),
            ("Assignments", "Juan reacted to your message", ""),
        ]:
            with self.assertRaises(NotificationParseError) as ctx:
                parse_teams_notification(
                    title=title,
                    body=body,
                    posted_at=self.posted_at,
                    channel_id=channel_id,
                )
            self.assertEqual(ctx.exception.code, "non_assignment_notification")


class NotificationIngestionSeamTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="notif_seam_student", password="Password123!"
        )
        self.other_user = User.objects.create_user(
            username="notif_seam_other", password="Password123!"
        )
        self.term = AcademicTerm.objects.create(
            name="AY 2026-2027 1st Sem",
            starts_on=datetime.date(2026, 8, 1),
            ends_on=datetime.date(2026, 12, 20),
            is_active=True,
        )
        self.status_not_started, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        self.status_in_progress, _ = Status.objects.get_or_create(
            code="IN_PROGRESS", defaults={"label": "In Progress"}
        )
        self.priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        self.priority_high, _ = Priority.objects.get_or_create(
            code="HIGH", defaults={"rank": 3}
        )
        NotificationPreference.objects.create(
            user=self.user, new_assignment=True, deadline_enabled=True, lead_hours=24
        )
        self.posted_at = timezone.make_aware(
            datetime.datetime(2026, 10, 10, 9, 0, 0),
            datetime.timezone.utc,
        )

    def test_creates_subject_assignment_reminder_and_notification_captured_event(self):
        report = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
            channel_id="edu_assignments",
            package_name="com.microsoft.teams",
        )
        self.assertEqual(report.status, "created")
        self.assertEqual(report.event_kind, EVENT_NOTIFICATION_CAPTURED)
        self.assertFalse(report.deduplicated)
        self.assertFalse(report.graph_authoritative)

        subject = Subject.objects.get(user=self.user, name="CS 301 - Data Structures")
        self.assertEqual(subject.term, self.term)

        assignment = Assignment.objects.get(pk=report.assignment_id)
        self.assertEqual(assignment.source, Assignment.Source.TEAMS)
        self.assertTrue(assignment.teams_id.startswith("notif:"))
        self.assertEqual(assignment.title, "Lab 4: Binary Trees")
        self.assertEqual(
            AssignmentEvent.objects.filter(
                user=self.user, assignment=assignment, kind=EVENT_NOTIFICATION_CAPTURED
            ).count(),
            1,
        )
        self.assertTrue(
            Reminder.objects.filter(user=self.user, assignment=assignment, is_sent=False).exists()
        )

    def test_matches_existing_subject_case_insensitively_and_deduplicates_replay(self):
        existing_subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="cs 301 - data structures",
            teams_group_id="graph-cls-301",
        )
        first = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
        )
        second = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
        )
        self.assertEqual(first.subject_id, existing_subject.id)
        self.assertEqual(second.status, "deduplicated")
        self.assertTrue(second.deduplicated)
        self.assertEqual(second.assignment_id, first.assignment_id)
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 1)
        self.assertEqual(
            AssignmentEvent.objects.filter(user=self.user).count(), 1
        )

    def test_due_date_shift_records_notif_deadline_history_and_preserves_managed_data(self):
        first = ingest_teams_notification(
            self.user,
            title="IT 302",
            body="New assignment: Database Normalization. Due Oct 20 at 11:59 PM",
            posted_at=self.posted_at,
        )
        asg = Assignment.objects.get(pk=first.assignment_id)
        asg.status = self.status_in_progress
        asg.priority = self.priority_high
        asg.save(update_fields=["status", "priority"])
        Subtask.objects.create(assignment=asg, title="Draft ERD", is_done=True)
        PersonalNote.objects.create(assignment=asg, body="Ask prof about 3NF")
        tag = Tag.objects.create(user=self.user, name="database")
        asg.tags.add(tag)

        updated = ingest_teams_notification(
            self.user,
            title="IT 302",
            body="Database Normalization due date changed to Nov 5 at 5:00 PM",
            posted_at=self.posted_at + datetime.timedelta(hours=4),
        )
        self.assertEqual(updated.status, "updated")
        self.assertTrue(updated.deadline_changed)
        self.assertEqual(updated.event_kind, EVENT_DEADLINE_CHANGED)

        asg.refresh_from_db()
        self.assertEqual(asg.due_at.month, 11)
        self.assertEqual(asg.due_at.day, 5)
        self.assertEqual(asg.due_at.hour, 17)
        self.assertEqual(asg.status, self.status_in_progress)
        self.assertEqual(asg.priority, self.priority_high)
        self.assertEqual(asg.subtasks.count(), 1)
        self.assertEqual(asg.notes.count(), 1)
        self.assertEqual(list(asg.tags.values_list("name", flat=True)), ["database"])

        history = DeadlineHistory.objects.get(assignment=asg)
        self.assertEqual(history.source, DEADLINE_SOURCE_NOTIF)
        self.assertEqual(history.old_due.month, 10)
        self.assertEqual(history.new_due.month, 11)

        reminder = Reminder.objects.get(user=self.user, assignment=asg, is_sent=False)
        self.assertEqual(reminder.remind_at, asg.due_at - datetime.timedelta(hours=24))

    def test_graph_authoritative_assignment_takes_precedence_over_notification(self):
        subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="Software Engineering",
            teams_group_id="graph-se-101",
        )
        graph_due = timezone.make_aware(
            datetime.datetime(2026, 10, 25, 23, 59, 0), datetime.timezone.utc
        )
        graph_asg = Assignment.objects.create(
            user=self.user,
            subject=subject,
            status=self.status_in_progress,
            priority=self.priority_high,
            title="Sprint 1 Review",
            instructions="Authoritative Graph rubric",
            due_at=graph_due,
            source=Assignment.Source.TEAMS,
            teams_id="graph-asg-101",
            teams_url="https://teams.microsoft.com/l/assignment/101",
        )
        Attachment.objects.create(
            assignment=graph_asg,
            label="Rubric.pdf",
            url_or_drive_id="https://contoso.sharepoint.com/rubric.pdf",
            kind=Attachment.Kind.RUBRIC,
            added_by=Attachment.AddedBy.TEAMS,
        )

        report = ingest_teams_notification(
            self.user,
            title="Software Engineering",
            body="Sprint 1 Review due date changed to Nov 1 at 5:00 PM",
            posted_at=self.posted_at,
        )
        self.assertEqual(report.status, "ignored_graph_precedence")
        self.assertTrue(report.graph_authoritative)
        self.assertFalse(report.deadline_changed)
        self.assertEqual(report.assignment_id, graph_asg.id)

        graph_asg.refresh_from_db()
        self.assertEqual(graph_asg.due_at, graph_due)
        self.assertEqual(graph_asg.instructions, "Authoritative Graph rubric")
        self.assertEqual(graph_asg.teams_id, "graph-asg-101")
        self.assertEqual(graph_asg.teams_url, "https://teams.microsoft.com/l/assignment/101")
        self.assertEqual(graph_asg.attachments.count(), 1)
        self.assertEqual(DeadlineHistory.objects.filter(assignment=graph_asg).count(), 0)

    def test_multi_student_isolation(self):
        r1 = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
        )
        r2 = ingest_teams_notification(
            self.other_user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            posted_at=self.posted_at,
        )
        self.assertNotEqual(r1.assignment_id, r2.assignment_id)
        self.assertNotEqual(r1.subject_id, r2.subject_id)
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 1)
        self.assertEqual(Assignment.objects.filter(user=self.other_user).count(), 1)


class NotificationIngestApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="api_notif_student", password="Password123!"
        )
        self.client.force_authenticate(user=self.user)
        self.term = AcademicTerm.objects.create(
            name="AY 2026-2027 1st Sem",
            starts_on=datetime.date(2026, 8, 1),
            ends_on=datetime.date(2026, 12, 20),
            is_active=True,
        )
        self.status_in_progress, _ = Status.objects.get_or_create(
            code="IN_PROGRESS", defaults={"label": "In Progress"}
        )
        self.priority_high, _ = Priority.objects.get_or_create(
            code="HIGH", defaults={"rank": 3}
        )
        NotificationPreference.objects.create(
            user=self.user, new_assignment=True, deadline_enabled=True, lead_hours=24
        )
        self.url = reverse("api_v1_sync:sync-notifications-ingest")

    def test_unauthenticated_request_rejected_401(self):
        self.client.force_authenticate(user=None)
        resp = self.client.post(self.url, {}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_malformed_and_non_assignment_payloads_rejected_400_without_junk(self):
        bad_payloads = [
            {},
            {"title": "CS 301", "body": "", "posted_at": "2026-10-10T09:00:00Z"},
            {"title": "CS 301", "body": "New assignment: Lab 1", "posted_at": "not-a-date"},
            {
                "notification_key": "0|com.microsoft.teams|1|chat|0",
                "title": "Juan Dela Cruz",
                "body": "Hey did you finish the assignment?",
                "channel_id": "chat_1on1",
                "posted_at": "2026-10-10T09:00:00Z",
            },
            {
                "title": "Assignments",
                "body": "New assignment: Lab 1",
                "package_name": "com.whatsapp",
                "posted_at": "2026-10-10T09:00:00Z",
            },
        ]
        for payload in bad_payloads:
            resp = self.client.post(self.url, payload, format="json")
            self.assertEqual(resp.status_code, 400, msg=f"Expected 400 for {payload}")
        self.assertEqual(Subject.objects.filter(user=self.user).count(), 0)
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 0)
        self.assertEqual(AssignmentEvent.objects.filter(user=self.user).count(), 0)

    def test_valid_ingest_creates_assignment_surfaces_in_history_and_deduplicates(self):
        payload = {
            "notification_key": "0|com.microsoft.teams|42|edu_assignments|0",
            "posted_at": 1791622800000,
            "title": "CS 301 - Data Structures",
            "body": "New assignment: Lab 4: Binary Trees. Due Oct 15 at 11:59 PM",
            "sub_text": "Assignments",
            "channel_id": "edu_assignments",
            "package_name": "com.microsoft.teams",
        }
        resp1 = self.client.post(self.url, payload, format="json")
        self.assertEqual(resp1.status_code, 201)
        self.assertEqual(resp1.data["status"], "created")
        self.assertEqual(resp1.data["event_kind"], EVENT_NOTIFICATION_CAPTURED)
        self.assertFalse(resp1.data["deduplicated"])

        resp2 = self.client.post(self.url, payload, format="json")
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(resp2.data["status"], "deduplicated")
        self.assertTrue(resp2.data["deduplicated"])
        self.assertEqual(resp2.data["assignment_id"], resp1.data["assignment_id"])
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 1)

        history_resp = self.client.get(reverse("api_v1_sync:sync-history"))
        self.assertEqual(history_resp.status_code, 200)
        self.assertEqual(history_resp.data["events"][0]["kind"], EVENT_NOTIFICATION_CAPTURED)

    def test_due_date_shift_via_api_updates_deadline_history_and_preserves_managed_data(self):
        resp1 = self.client.post(
            self.url,
            {
                "posted_at": "2026-10-10T09:00:00Z",
                "title": "IT 302",
                "body": "New assignment: Database Normalization. Due Oct 20 at 11:59 PM",
            },
            format="json",
        )
        self.assertEqual(resp1.status_code, 201)
        asg = Assignment.objects.get(pk=resp1.data["assignment_id"])
        asg.status = self.status_in_progress
        asg.save(update_fields=["status"])
        PersonalNote.objects.create(assignment=asg, body="Keep this note")

        resp2 = self.client.post(
            self.url,
            {
                "posted_at": "2026-10-11T10:00:00Z",
                "title": "IT 302",
                "body": "Database Normalization due date changed to Nov 5 at 5:00 PM",
            },
            format="json",
        )
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(resp2.data["status"], "updated")
        self.assertTrue(resp2.data["deadline_changed"])

        asg.refresh_from_db()
        self.assertEqual(asg.status, self.status_in_progress)
        self.assertEqual(asg.notes.count(), 1)
        self.assertEqual(
            DeadlineHistory.objects.filter(
                assignment=asg, source=DEADLINE_SOURCE_NOTIF
            ).count(),
            1,
        )

    def test_graph_precedence_and_multi_student_isolation_via_api(self):
        subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="Software Engineering",
            teams_group_id="graph-se-101",
        )
        graph_due = timezone.make_aware(
            datetime.datetime(2026, 10, 25, 23, 59, 0), datetime.timezone.utc
        )
        graph_asg = Assignment.objects.create(
            user=self.user,
            subject=subject,
            status=self.status_in_progress,
            priority=self.priority_high,
            title="Sprint 1 Review",
            instructions="Authoritative Graph instructions",
            due_at=graph_due,
            source=Assignment.Source.TEAMS,
            teams_id="graph-asg-900",
            teams_url="https://teams.microsoft.com/l/asg-900",
        )

        resp = self.client.post(
            self.url,
            {
                "posted_at": "2026-10-12T08:00:00Z",
                "title": "Software Engineering",
                "body": "Sprint 1 Review due date changed to Nov 2 at 5:00 PM",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "ignored_graph_precedence")
        self.assertTrue(resp.data["graph_authoritative"])
        graph_asg.refresh_from_db()
        self.assertEqual(graph_asg.due_at, graph_due)
        self.assertEqual(graph_asg.instructions, "Authoritative Graph instructions")

        other_user = User.objects.create_user(
            username="api_notif_other", password="Password123!"
        )
        other_client = APIClient()
        other_client.force_authenticate(user=other_user)
        other_resp = other_client.post(
            self.url,
            {
                "posted_at": "2026-10-12T08:00:00Z",
                "title": "Software Engineering",
                "body": "New assignment: Sprint 1 Review. Due Nov 2 at 5:00 PM",
            },
            format="json",
        )
        self.assertEqual(other_resp.status_code, 201)
        self.assertNotEqual(other_resp.data["assignment_id"], graph_asg.id)
