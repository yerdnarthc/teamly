import datetime
import json
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone

from apps.academic.models import AcademicTerm, Subject
from apps.assignments.models import Assignment, Priority, Status
from apps.notifications.models import (
    DevicePushToken,
    NotificationLog,
    NotificationPreference,
    Reminder,
)
from apps.sync.ingestion import (
    ingest_subject_assignments,
    ingest_teams_notification,
)


class NotificationPushDispatcherTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="push_student",
            email="push@univ.edu",
            password="Password123!",
        )
        self.status_todo = Status.objects.create(
            code="NOT_STARTED", label="Not Started"
        )
        self.status_done = Status.objects.create(
            code="COMPLETED", label="Completed"
        )
        self.priority = Priority.objects.create(code="MEDIUM", rank=2)
        self.term = AcademicTerm.objects.create(
            name="Spring 2026",
            starts_on="2026-01-01",
            ends_on="2026-06-30",
        )
        self.subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="Distributed Systems",
            teams_group_id="teams-dist-sys",
            color="#2563EB",
        )
        self.pref = NotificationPreference.objects.create(
            user=self.user,
            new_assignment=True,
            deadline_enabled=True,
            lead_hours=24,
        )
        self.active_token = DevicePushToken.objects.create(
            user=self.user,
            token="ExponentPushToken[active-1]",
            platform=DevicePushToken.Platform.ANDROID,
            is_active=True,
        )

    def test_celery_beat_schedule_includes_dispatch_due_notifications(self):
        schedule = settings.CELERY_BEAT_SCHEDULE
        self.assertIn("dispatch-due-notifications", schedule)
        entry = schedule["dispatch-due-notifications"]
        self.assertEqual(
            entry["task"],
            "apps.notifications.tasks.dispatch_due_notifications",
        )
        self.assertGreaterEqual(entry["schedule"], 1.0)

    def test_dispatch_due_notifications_sends_once_and_skips_completed(self):
        from apps.notifications.tasks import dispatch_due_notifications

        now = timezone.now()
        due_asg = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority,
            title="Raft Consensus Lab",
            due_at=now + datetime.timedelta(hours=12),
        )
        completed_asg = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_done,
            priority=self.priority,
            title="Finished Quiz",
            due_at=now + datetime.timedelta(hours=12),
        )
        future_asg = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority,
            title="Future Essay",
            due_at=now + datetime.timedelta(days=5),
        )

        rem_due = Reminder.objects.create(
            user=self.user,
            assignment=due_asg,
            remind_at=now - datetime.timedelta(minutes=5),
            is_sent=False,
        )
        rem_completed = Reminder.objects.create(
            user=self.user,
            assignment=completed_asg,
            remind_at=now - datetime.timedelta(minutes=5),
            is_sent=False,
        )
        rem_future = Reminder.objects.create(
            user=self.user,
            assignment=future_asg,
            remind_at=now + datetime.timedelta(days=4),
            is_sent=False,
        )

        sent_batches = []

        def stub_transport(messages):
            sent_batches.append(messages)
            return [{"status": "ok", "id": "ticket-1"} for _ in messages]

        with patch(
            "apps.notifications.expo_push._default_expo_transport",
            side_effect=stub_transport,
        ):
            res1 = dispatch_due_notifications.delay().get()
            res2 = dispatch_due_notifications.delay().get()

        self.assertEqual(len(sent_batches), 1)
        self.assertEqual(len(sent_batches[0]), 1)
        self.assertEqual(sent_batches[0][0]["to"], "ExponentPushToken[active-1]")
        self.assertEqual(sent_batches[0][0]["data"]["assignment_id"], due_asg.id)
        self.assertEqual(res1["dispatched_count"], 1)
        self.assertEqual(res2["dispatched_count"], 0)

        rem_due.refresh_from_db()
        rem_completed.refresh_from_db()
        rem_future.refresh_from_db()
        self.assertTrue(rem_due.is_sent)
        self.assertFalse(rem_completed.is_sent)
        self.assertFalse(rem_future.is_sent)

        self.assertEqual(
            NotificationLog.objects.filter(
                user=self.user, assignment=due_asg, kind="DEADLINE"
            ).count(),
            1,
        )
        self.assertFalse(
            NotificationLog.objects.filter(
                user=self.user, assignment=completed_asg, kind="DEADLINE"
            ).exists()
        )

    def test_device_not_registered_deactivates_token(self):
        from apps.notifications.tasks import dispatch_due_notifications

        now = timezone.now()
        due_asg = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority,
            title="Dead Token Task",
            due_at=now + datetime.timedelta(hours=6),
        )
        Reminder.objects.create(
            user=self.user,
            assignment=due_asg,
            remind_at=now - datetime.timedelta(minutes=1),
            is_sent=False,
        )

        def stub_unregistered(messages):
            return [
                {
                    "status": "error",
                    "message": "Not registered",
                    "details": {"error": "DeviceNotRegistered"},
                }
                for _ in messages
            ]

        with patch(
            "apps.notifications.expo_push._default_expo_transport",
            side_effect=stub_unregistered,
        ):
            dispatch_due_notifications.delay().get()

        self.active_token.refresh_from_db()
        self.assertFalse(self.active_token.is_active)

    def test_transient_error_triggers_retry_without_duplicating_sent_reminders(self):
        from apps.notifications.expo_push import ExpoPushTransientError
        from apps.notifications.tasks import dispatch_due_notifications

        now = timezone.now()
        asg1 = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority,
            title="Task 1",
            due_at=now + datetime.timedelta(hours=6),
        )
        asg2 = Assignment.objects.create(
            user=self.user,
            subject=self.subject,
            status=self.status_todo,
            priority=self.priority,
            title="Task 2",
            due_at=now + datetime.timedelta(hours=7),
        )
        rem1 = Reminder.objects.create(
            user=self.user,
            assignment=asg1,
            remind_at=now - datetime.timedelta(minutes=10),
            is_sent=False,
        )
        rem2 = Reminder.objects.create(
            user=self.user,
            assignment=asg2,
            remind_at=now - datetime.timedelta(minutes=5),
            is_sent=False,
        )

        attempts = 0
        delivered_titles = []

        def flaky_transport(messages):
            nonlocal attempts
            attempts += 1
            if attempts == 2:
                raise ExpoPushTransientError("503 Service Unavailable")
            delivered_titles.append(messages[0]["body"])
            return [{"status": "ok", "id": f"t-{attempts}"}]

        with patch(
            "apps.notifications.expo_push._default_expo_transport",
            side_effect=flaky_transport,
        ):
            res = dispatch_due_notifications.delay().get()

        self.assertEqual(attempts, 3)
        self.assertEqual(len(delivered_titles), 2)
        rem1.refresh_from_db()
        rem2.refresh_from_db()
        self.assertTrue(rem1.is_sent)
        self.assertTrue(rem2.is_sent)
        self.assertEqual(
            NotificationLog.objects.filter(user=self.user, kind="DEADLINE").count(),
            2,
        )

    def test_graph_sync_dispatches_new_assignment_push_via_on_commit(self):
        sent_messages = []

        def stub_transport(messages):
            sent_messages.extend(messages)
            return [{"status": "ok", "id": "new-1"} for _ in messages]

        due_iso = (timezone.now() + datetime.timedelta(days=3)).isoformat()
        with patch(
            "apps.notifications.expo_push._default_expo_transport",
            side_effect=stub_transport,
        ):
            with self.captureOnCommitCallbacks(execute=True):
                ingest_subject_assignments(
                    self.user,
                    self.subject,
                    [
                        {
                            "id": "graph-asg-1",
                            "displayName": "Graph Pushed Assignment",
                            "dueDateTime": due_iso,
                        }
                    ],
                )

        self.assertEqual(len(sent_messages), 1)
        self.assertEqual(sent_messages[0]["to"], "ExponentPushToken[active-1]")
        self.assertEqual(sent_messages[0]["data"]["kind"], "NEW_ASSIGNMENT")
        self.assertTrue(
            NotificationLog.objects.filter(
                user=self.user, kind="NEW_ASSIGNMENT"
            ).exists()
        )

    def test_android_notification_capture_logs_only_and_skips_expo_push(self):
        sent_messages = []

        def fail_if_push_sent(messages):
            sent_messages.extend(messages)
            return [{"status": "ok"} for _ in messages]

        with patch(
            "apps.notifications.expo_push._default_expo_transport",
            side_effect=fail_if_push_sent,
        ):
            with self.captureOnCommitCallbacks(execute=True):
                ingest_teams_notification(
                    self.user,
                    title="Distributed Systems",
                    body="New assignment: Paxos Lab. Due Dec 20 at 11:59 PM",
                    posted_at=timezone.now(),
                    package_name="com.microsoft.teams",
                )

        self.assertEqual(sent_messages, [])
        self.assertTrue(
            NotificationLog.objects.filter(
                user=self.user, kind="NEW_ASSIGNMENT"
            ).exists()
        )
