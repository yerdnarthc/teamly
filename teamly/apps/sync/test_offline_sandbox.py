import datetime
from io import StringIO

from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.academic.models import AcademicTerm, Subject
from apps.accounts.models import MicrosoftAccount
from apps.ai_assistant.models import DeadlineHistory
from apps.assignments.models import (
    Assignment,
    AssignmentTag,
    Attachment,
    PersonalNote,
    Priority,
    Status,
    Subtask,
    Tag,
)
from apps.notifications.models import NotificationPreference, Reminder
from apps.sync.demo_sandbox import (
    _DROP_POOL_ASSIGNMENTS,
    _NOTIFICATION_UPGRADE_ASSIGNMENT,
    mutate_sandbox_for_user,
)
from apps.sync.graph_client import MicrosoftAccountNotConnectedError
from apps.sync.ingestion import ingest_teams_notification
from apps.sync.microsoft_oauth import encrypt_token
from apps.sync.models import AssignmentEvent, GraphSandboxState, SyncCursor, SyncRun
from apps.sync.services import sync_demo_teams_for_user, sync_teams_for_user


class OfflineSandboxSyncTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="sandbox_student", password="Password123!"
        )
        self.status_not_started, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        self.status_in_progress, _ = Status.objects.get_or_create(
            code="IN_PROGRESS", defaults={"label": "In Progress"}
        )
        self.priority_medium, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        self.priority_urgent, _ = Priority.objects.get_or_create(
            code="URGENT", defaults={"rank": 4}
        )
        NotificationPreference.objects.get_or_create(
            user=self.user, defaults={"deadline_enabled": True, "lead_hours": 24}
        )
        self.base_now = timezone.make_aware(
            datetime.datetime(2026, 10, 12, 9, 0, 0),
            datetime.timezone.utc,
        )

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_first_sync_enrolls_four_classes_and_seven_diverse_assignments(self):
        report = sync_teams_for_user(self.user, now=self.base_now)

        self.assertEqual(report["result"], SyncRun.Result.SUCCESS)
        self.assertEqual(report["created_count"], 7)
        self.assertEqual(report["updated_count"], 0)
        self.assertEqual(report["unchanged_count"], 0)
        self.assertEqual(report["events_emitted"], 7)

        subjects = list(
            Subject.objects.filter(user=self.user).order_by("name").values_list("name", flat=True)
        )
        self.assertEqual(
            subjects,
            [
                "CS 301 - Data Structures",
                "ENG 201 - Technical Writing",
                "IT 312 - Software Engineering",
                "MATH 204 - Discrete Mathematics",
            ],
        )
        self.assertTrue(AcademicTerm.objects.filter(is_active=True).exists())

        assignments = Assignment.objects.filter(user=self.user)
        self.assertEqual(assignments.count(), 7)
        self.assertEqual(assignments.filter(due_at__isnull=True).count(), 1)
        self.assertTrue(
            assignments.filter(teams_url__startswith="https://teams.microsoft.com/").count() == 7
        )

        # Polymorphic read-only Teams attachments cover all 4 kinds
        attachments = Attachment.objects.filter(
            assignment__user=self.user, added_by=Attachment.AddedBy.TEAMS
        )
        kinds = set(attachments.values_list("kind", flat=True))
        self.assertEqual(
            kinds,
            {
                Attachment.Kind.SPEC,
                Attachment.Kind.RUBRIC,
                Attachment.Kind.TEMPLATE,
                Attachment.Kind.LINK,
            },
        )

        cursors = SyncCursor.objects.filter(subject__user=self.user)
        self.assertEqual(cursors.count(), 4)
        for cursor in cursors:
            self.assertIn("$deltatoken=sandbox-r1", cursor.delta_link_ref)

        self.assertEqual(
            SyncRun.objects.filter(user=self.user, result=SyncRun.Result.SUCCESS).count(),
            1,
        )

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_repeated_syncs_immediate_and_delayed_are_strictly_idempotent(self):
        sync_teams_for_user(self.user, now=self.base_now)
        initial_events = AssignmentEvent.objects.filter(user=self.user).count()
        initial_reminders = Reminder.objects.filter(assignment__user=self.user).count()

        immediate = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(immediate["created_count"], 0)
        self.assertEqual(immediate["updated_count"], 0)
        self.assertEqual(immediate["unchanged_count"], 7)
        self.assertEqual(immediate["events_emitted"], 0)

        delayed = sync_teams_for_user(
            self.user, now=self.base_now + datetime.timedelta(days=2, hours=3)
        )
        self.assertEqual(delayed["created_count"], 0)
        self.assertEqual(delayed["updated_count"], 0)
        self.assertEqual(delayed["unchanged_count"], 7)
        self.assertEqual(delayed["events_emitted"], 0)

        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 7)
        self.assertEqual(AssignmentEvent.objects.filter(user=self.user).count(), initial_events)
        self.assertEqual(Reminder.objects.filter(assignment__user=self.user).count(), initial_reminders)

    @override_settings(TEAMS_DEMO_FALLBACK=False)
    def test_sandbox_state_untouched_when_demo_fallback_disabled(self):
        with self.assertRaises(MicrosoftAccountNotConnectedError):
            sync_teams_for_user(self.user, now=self.base_now)
        self.assertFalse(GraphSandboxState.objects.filter(user=self.user).exists())

        MicrosoftAccount.objects.create(
            user=self.user,
            teams_user_id="ms-live-user-1",
            tenant_id="tenant-edu-1",
            scopes_granted="openid offline_access User.Read EduRoster.ReadBasic EduAssignments.ReadBasic",
            encrypted_access_token=encrypt_token("live-access"),
            encrypted_refresh_token=encrypt_token("live-refresh"),
            token_expires_at=self.base_now + datetime.timedelta(hours=1),
        )

        def fake_transport(method, url, headers, body):
            if url.endswith("/education/me/classes"):
                return 200, {
                    "value": [{"id": "live-cls-1", "displayName": "Live Bio 101"}]
                }
            if "/assignments/delta" in url:
                return 200, {
                    "value": [],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/education/classes/live-cls-1/assignments/delta?$deltatoken=live1",
                }
            return 200, {"value": []}

        report = sync_teams_for_user(
            self.user, http_transport=fake_transport, now=self.base_now
        )
        self.assertEqual(report["result"], SyncRun.Result.SUCCESS)
        self.assertFalse(GraphSandboxState.objects.filter(user=self.user).exists())

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_direct_sync_demo_teams_for_user_delegates_to_unified_pipeline(self):
        report = sync_demo_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(report["created_count"], 7)
        self.assertEqual(Subject.objects.filter(user=self.user).count(), 4)

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_graph_sync_upgrades_provisional_notif_subject_assignment_in_place(self):
        notif_report = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 3: Balanced AVL Tree Implementation. Due Oct 15 at 11:59 PM",
            posted_at=self.base_now,
            channel_id="edu_assignments",
            package_name="com.microsoft.teams",
            now=self.base_now,
        )
        self.assertEqual(notif_report.status, "created")

        notif_asg = Assignment.objects.get(pk=notif_report.assignment_id)
        provisional_subject = notif_asg.subject
        self.assertTrue(provisional_subject.teams_group_id.startswith("notif-subj:"))

        # Attach student Teamly-Managed Data
        notif_asg.status = self.status_in_progress
        notif_asg.priority = self.priority_urgent
        notif_asg.save(update_fields=["status", "priority"])
        Subtask.objects.create(assignment=notif_asg, title="Implement rotations", is_done=True)
        PersonalNote.objects.create(assignment=notif_asg, body="Check edge case on empty tree")
        tag = Tag.objects.create(user=self.user, name="Lab")
        AssignmentTag.objects.create(assignment=notif_asg, tag=tag)

        # Authoritative Graph sync runs and must upgrade in-place onto edu-class-cs301
        sync_report = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(sync_report["created_count"], 6)
        self.assertEqual(sync_report["updated_count"], 1)

        upgraded = Assignment.objects.get(pk=notif_asg.pk)
        auth_subject = Subject.objects.get(user=self.user, teams_group_id="edu-class-cs301")

        # Provisional notif-subj: Subject merged cleanly — zero duplicate CS 301 cards
        self.assertEqual(
            Subject.objects.filter(user=self.user, name__iexact="CS 301 - Data Structures").count(),
            1,
        )
        self.assertEqual(
            Subject.objects.filter(user=self.user, teams_group_id__startswith="notif-subj:").count(),
            0,
        )

        self.assertEqual(upgraded.subject_id, auth_subject.id)
        self.assertEqual(upgraded.teams_id, "edu-asg-cs301-avl")
        self.assertIn("AVL tree insertion", upgraded.instructions)
        self.assertEqual(
            Assignment.objects.filter(
                user=self.user, title="Lab 3: Balanced AVL Tree Implementation"
            ).count(),
            1,
        )
        self.assertGreaterEqual(
            upgraded.attachments.filter(added_by=Attachment.AddedBy.TEAMS).count(), 2
        )

        # All Teamly-Managed Data strictly preserved
        self.assertEqual(upgraded.status_id, self.status_in_progress.id)
        self.assertEqual(upgraded.priority_id, self.priority_urgent.id)
        self.assertEqual(upgraded.subtasks.count(), 1)
        self.assertTrue(upgraded.subtasks.first().is_done)
        self.assertEqual(upgraded.notes.count(), 1)
        self.assertEqual(upgraded.tags.count(), 1)

    def test_curated_pool_and_upgrade_fixture_coverage(self):
        self.assertGreaterEqual(len(_DROP_POOL_ASSIGNMENTS), 12)
        pool_classes = {item["class_id"] for item in _DROP_POOL_ASSIGNMENTS}
        self.assertEqual(
            pool_classes,
            {
                "edu-class-cs301",
                "edu-class-it312",
                "edu-class-math204",
                "edu-class-eng201",
            },
        )
        self.assertEqual(_NOTIFICATION_UPGRADE_ASSIGNMENT["class_id"], "edu-class-cs301")
        self.assertEqual(_NOTIFICATION_UPGRADE_ASSIGNMENT["displayName"], "Lab 4: Binary Trees")

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_drop_assignment_shift_deadline_update_instructions_and_reset(self):
        sync_teams_for_user(self.user, now=self.base_now)
        other_user = User.objects.create_user(username="other_sandbox", password="Pw!")

        drop_res = mutate_sandbox_for_user(
            self.user, action="drop_assignment", seed=42, now=self.base_now
        )
        self.assertEqual(drop_res["sandbox"]["revision"], 2)
        self.assertEqual(drop_res["sandbox"]["dropped_count"], 1)
        self.assertFalse(GraphSandboxState.objects.filter(user=other_user).exists())

        rep_drop = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(rep_drop["created_count"], 1)
        self.assertEqual(rep_drop["unchanged_count"], 7)
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 8)
        self.assertIn(
            "$deltatoken=sandbox-r2",
            SyncCursor.objects.filter(subject__user=self.user).first().delta_link_ref,
        )

        self.assertEqual(sync_teams_for_user(self.user, now=self.base_now)["created_count"], 0)

        target_asg = Assignment.objects.get(user=self.user, teams_id="edu-asg-cs301-avl")
        target_asg.status = self.status_in_progress
        target_asg.priority = self.priority_urgent
        target_asg.save(update_fields=["status", "priority"])
        Subtask.objects.create(assignment=target_asg, title="Keep subtask", is_done=True)
        PersonalNote.objects.create(assignment=target_asg, body="Keep note")
        tag = Tag.objects.create(user=self.user, name="Important")
        AssignmentTag.objects.create(assignment=target_asg, tag=tag)

        reminders_before = {
            r.assignment_id: r.remind_at
            for r in Reminder.objects.filter(assignment__user=self.user)
        }
        shift_res = mutate_sandbox_for_user(
            self.user, action="shift_deadline", seed=7, now=self.base_now
        )
        shifted_asg = Assignment.objects.get(
            user=self.user,
            teams_id=shift_res["sandbox"]["last_action"]["target_assignment_id"],
        )
        rep_shift = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(rep_shift["updated_count"], 1)
        self.assertTrue(
            AssignmentEvent.objects.filter(user=self.user, kind="DEADLINE_CHANGED").exists()
        )
        self.assertTrue(DeadlineHistory.objects.filter(source="GRAPH").exists())
        self.assertNotEqual(
            Reminder.objects.get(assignment=shifted_asg).remind_at,
            reminders_before[shifted_asg.id],
        )

        target_asg.refresh_from_db()
        self.assertEqual(target_asg.status_id, self.status_in_progress.id)
        self.assertEqual(target_asg.priority_id, self.priority_urgent.id)
        self.assertEqual(target_asg.subtasks.count(), 1)
        self.assertEqual(target_asg.notes.count(), 1)
        self.assertEqual(target_asg.tags.count(), 1)

        Attachment.objects.create(
            assignment=target_asg,
            label="My Personal Notes.pdf",
            url_or_drive_id="https://personal.example.com/notes.pdf",
            kind=Attachment.Kind.LINK,
            added_by=Attachment.AddedBy.USER,
        )
        mutate_sandbox_for_user(
            self.user, action="update_instructions", seed=9, now=self.base_now
        )
        rep_upd = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(rep_upd["updated_count"], 1)
        self.assertTrue(
            AssignmentEvent.objects.filter(user=self.user, kind="ASSIGNMENT_UPDATED").exists()
        )
        self.assertTrue(
            Attachment.objects.filter(
                assignment__user=self.user,
                added_by=Attachment.AddedBy.USER,
                label="My Personal Notes.pdf",
            ).exists()
        )

        reset_res = mutate_sandbox_for_user(self.user, action="reset", now=self.base_now)
        self.assertEqual(reset_res["sandbox"]["dropped_count"], 0)
        self.assertEqual(reset_res["sandbox"]["active_assignment_count"], 7)
        self.assertGreater(reset_res["sandbox"]["revision"], 3)

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_upgrade_notification_action_upgrades_lab4_binary_trees_in_place(self):
        notif = ingest_teams_notification(
            self.user,
            title="CS 301 - Data Structures",
            body="New assignment: Lab 4: Binary Trees. Due Oct 18 at 11:59 PM",
            posted_at=self.base_now,
            channel_id="edu_assignments",
            package_name="com.microsoft.teams",
            now=self.base_now,
        )
        asg = Assignment.objects.get(pk=notif.assignment_id)
        self.assertTrue(asg.subject.teams_group_id.startswith("notif-subj:"))

        mutate_sandbox_for_user(self.user, action="upgrade_notification", now=self.base_now)
        report = sync_teams_for_user(self.user, now=self.base_now)
        self.assertEqual(report["created_count"], 7)
        self.assertEqual(report["updated_count"], 1)

        upgraded = Assignment.objects.get(pk=asg.pk)
        self.assertEqual(upgraded.teams_id, "edu-asg-cs301-lab4-binary-trees")
        self.assertEqual(upgraded.subject.teams_group_id, "edu-class-cs301")
        self.assertEqual(
            Assignment.objects.filter(user=self.user, title="Lab 4: Binary Trees").count(),
            1,
        )

    @override_settings(TEAMS_DEMO_FALLBACK=True)
    def test_management_command_supports_all_actions_and_sync_flag(self):
        out = StringIO()
        call_command(
            "simulate_graph_sandbox",
            "--user",
            self.user.username,
            "--action",
            "drop_assignment",
            "--seed",
            "1",
            "--sync",
            stdout=out,
        )
        self.assertIn("sync_report", out.getvalue())
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 8)

        for action in ("shift_deadline", "update_instructions", "upgrade_notification", "reset", "status"):
            buf = StringIO()
            call_command(
                "simulate_graph_sandbox",
                "--user",
                self.user.username,
                "--action",
                action,
                "--seed",
                "1",
                stdout=buf,
            )
            self.assertIn("sandbox", buf.getvalue())

    @override_settings(TEAMS_DEMO_FALLBACK=False)
    def test_management_command_rejects_when_demo_fallback_disabled(self):
        with self.assertRaises(CommandError):
            call_command(
                "simulate_graph_sandbox",
                "--user",
                self.user.username,
                "--action",
                "status",
            )
