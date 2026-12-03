import datetime
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.accounts.models import MicrosoftAccount
from apps.assignments.models import Assignment, Priority, Status
from apps.notifications.models import NotificationLog, NotificationPreference
from apps.notifications.services import NOTIFICATION_KIND_NEW_ASSIGNMENT
from apps.sync.graph_client import GRAPH_EDUCATION_CLASSES_URL
from apps.sync.microsoft_oauth import encrypt_token
from apps.sync.tasks import (
    dispatch_periodic_teams_sync,
    sync_student_teams_assignments,
)


@override_settings(
    CELERY_TASK_ALWAYS_EAGER=True,
    MICROSOFT_CLIENT_ID="test-client-id",
    MICROSOFT_CLIENT_SECRET="",
    MICROSOFT_TENANT_ID="organizations",
    TEAMS_DEMO_FALLBACK=False,
)
class CeleryPeriodicSyncTests(TestCase):
    def setUp(self):
        Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        Priority.objects.get_or_create(code="MEDIUM", defaults={"rank": 2})

        self.student_ok = User.objects.create_user(
            username="celery_student_ok", password="Password123!"
        )
        self.student_revoked = User.objects.create_user(
            username="celery_student_revoked", password="Password123!"
        )
        self.student_needs_reconnect = User.objects.create_user(
            username="celery_student_reconnect", password="Password123!"
        )
        self.student_disconnected = User.objects.create_user(
            username="celery_student_disconnected", password="Password123!"
        )

    def _connect(
        self,
        user,
        *,
        teams_user_id: str,
        access_token: str,
        refresh_token: str = "valid-refresh",
        expires_in_seconds: int = 3600,
        needs_reconnect: bool = False,
    ) -> MicrosoftAccount:
        return MicrosoftAccount.objects.create(
            user=user,
            teams_user_id=teams_user_id,
            tenant_id="cit-tenant-id",
            scopes_granted="openid offline_access User.Read EduRoster.ReadBasic EduAssignments.ReadBasic",
            encrypted_access_token=encrypt_token(access_token),
            encrypted_refresh_token=encrypt_token(refresh_token),
            token_expires_at=timezone.now()
            + datetime.timedelta(seconds=expires_in_seconds),
            needs_reconnect=needs_reconnect,
        )

    def test_celery_beat_schedule_configured_with_env_interval(self):
        schedule = settings.CELERY_BEAT_SCHEDULE
        self.assertIn("periodic-teams-assignment-sync", schedule)
        entry = schedule["periodic-teams-assignment-sync"]
        self.assertEqual(entry["task"], "apps.sync.tasks.dispatch_periodic_teams_sync")
        self.assertEqual(entry["schedule"], settings.SYNC_PERIODIC_INTERVAL_MINUTES * 60.0)
        self.assertGreaterEqual(settings.SYNC_PERIODIC_INTERVAL_MINUTES, 1)

    def test_sync_student_skips_disconnected_and_needs_reconnect_without_http(self):
        self._connect(
            self.student_needs_reconnect,
            teams_user_id="ms-reconnect-1",
            access_token="tok-reconnect",
            needs_reconnect=True,
        )

        def fail_if_called(*args, **kwargs):
            raise AssertionError("HTTP transport must not be called for skipped accounts")

        with patch("apps.sync.graph_client._default_http_transport", side_effect=fail_if_called):
            res_disconnected = sync_student_teams_assignments.delay(
                self.student_disconnected.id
            ).get()
            res_reconnect = sync_student_teams_assignments.delay(
                self.student_needs_reconnect.id
            ).get()

        self.assertEqual(res_disconnected["status"], "skipped")
        self.assertEqual(res_disconnected["reason"], "not_connected")
        self.assertEqual(res_reconnect["status"], "skipped")
        self.assertEqual(res_reconnect["reason"], "needs_reconnect")

    def test_periodic_dispatcher_fans_out_and_isolates_revoked_consent(self):
        ok_account = self._connect(
            self.student_ok,
            teams_user_id="ms-ok-1",
            access_token="tok-ok",
        )
        revoked_account = self._connect(
            self.student_revoked,
            teams_user_id="ms-revoked-1",
            access_token="tok-revoked",
            refresh_token="revoked-refresh",
            expires_in_seconds=-120,  # Expired -> triggers refresh -> invalid_grant
        )
        self._connect(
            self.student_needs_reconnect,
            teams_user_id="ms-reconnect-2",
            access_token="tok-skip",
            needs_reconnect=True,
        )

        def fake_transport(method, url, headers, body):
            if url.endswith("/oauth2/v2.0/token"):
                return 400, {
                    "error": "invalid_grant",
                    "error_description": "Consent revoked for student.",
                }
            if headers.get("Authorization") == "Bearer tok-ok":
                if url == GRAPH_EDUCATION_CLASSES_URL:
                    return 200, {
                        "value": [
                            {"id": "cls-bg-1", "displayName": "Distributed Systems", "term": None}
                        ]
                    }
                if url.endswith("/classes/cls-bg-1/assignments/delta"):
                    return 200, {
                        "value": [
                            {
                                "id": "asg-bg-1",
                                "displayName": "Consensus Lab",
                                "instructions": {"content": "Implement Raft"},
                            }
                        ],
                        "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-bg-1",
                    }
                if url.endswith("/resources"):
                    return 200, {"value": []}
            raise AssertionError(f"Unexpected HTTP call: {method} {url}")

        with patch("apps.sync.graph_client._default_http_transport", side_effect=fake_transport):
            with self.assertLogs("apps.sync.tasks", level="WARNING") as cm:
                summary = dispatch_periodic_teams_sync.delay().get()

        self.assertIn("invalid_grant", "\n".join(cm.output))

        # Dispatched only the 2 active accounts (skipped needs_reconnect & disconnected)
        self.assertEqual(summary["dispatched_count"], 2)
        self.assertEqual(summary["failed_count"], 0)
        self.assertEqual(
            set(summary["user_ids"]),
            {self.student_ok.id, self.student_revoked.id},
        )

        # Revoked student flagged needs_reconnect, healthy student still synced cleanly
        revoked_account.refresh_from_db()
        ok_account.refresh_from_db()
        self.assertTrue(revoked_account.needs_reconnect)
        self.assertFalse(ok_account.needs_reconnect)
        self.assertTrue(
            Assignment.objects.filter(user=self.student_ok, teams_id="asg-bg-1").exists()
        )

    def test_new_assignment_notification_preference_on_and_off(self):
        self._connect(
            self.student_ok,
            teams_user_id="ms-notif-on",
            access_token="tok-notif-on",
        )
        self._connect(
            self.student_revoked,
            teams_user_id="ms-notif-off",
            access_token="tok-notif-off",
        )
        NotificationPreference.objects.create(
            user=self.student_ok, new_assignment=True
        )
        NotificationPreference.objects.create(
            user=self.student_revoked, new_assignment=False
        )

        def fake_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {
                    "value": [{"id": "cls-n", "displayName": "AI Ethics", "term": None}]
                }
            if url.endswith("/classes/cls-n/assignments/delta") or "delta-n" in url:
                return 200, {
                    "value": [
                        {
                            "id": "asg-n-1",
                            "displayName": "Case Study 1",
                            "instructions": {"content": "Write 500 words"},
                        }
                    ],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-n-2",
                }
            if url.endswith("/resources"):
                return 200, {"value": []}
            raise AssertionError(f"Unexpected URL: {url}")

        with patch("apps.sync.graph_client._default_http_transport", side_effect=fake_transport):
            sync_student_teams_assignments.delay(self.student_ok.id).get()
            sync_student_teams_assignments.delay(self.student_revoked.id).get()
            # Re-sync unchanged assignment should not duplicate NotificationLog
            sync_student_teams_assignments.delay(self.student_ok.id).get()

        logs_on = list(
            NotificationLog.objects.filter(
                user=self.student_ok, kind=NOTIFICATION_KIND_NEW_ASSIGNMENT
            )
        )
        self.assertEqual(len(logs_on), 1)
        self.assertEqual(logs_on[0].assignment.teams_id, "asg-n-1")

        self.assertEqual(
            NotificationLog.objects.filter(
                user=self.student_revoked, kind=NOTIFICATION_KIND_NEW_ASSIGNMENT
            ).count(),
            0,
        )

    def test_optional_post_ingestion_ai_hook_invoked_and_non_blocking_on_failure(self):
        self._connect(
            self.student_ok,
            teams_user_id="ms-hook-1",
            access_token="tok-hook",
        )
        received_ids: list[int] = []

        def recording_hook(assignment_ids: list[int]) -> None:
            received_ids.extend(assignment_ids)

        def failing_hook(assignment_ids: list[int]) -> None:
            raise RuntimeError("AI queue temporarily unavailable")

        def make_transport(asg_id: str):
            def _transport(method, url, headers, body):
                if url == GRAPH_EDUCATION_CLASSES_URL:
                    return 200, {"value": [{"id": "cls-h", "displayName": "ML", "term": None}]}
                if "assignments/delta" in url or "delta-h" in url:
                    return 200, {
                        "value": [{"id": asg_id, "displayName": f"Task {asg_id}"}],
                        "@odata.deltaLink": f"https://graph.microsoft.com/v1.0/delta-h-{asg_id}",
                    }
                if url.endswith("/resources"):
                    return 200, {"value": []}
                raise AssertionError(f"Unexpected URL: {url}")

            return _transport

        with override_settings(SYNC_POST_INGESTION_AI_HOOK=recording_hook):
            with patch(
                "apps.sync.graph_client._default_http_transport",
                side_effect=make_transport("asg-hook-1"),
            ):
                res1 = sync_student_teams_assignments.delay(self.student_ok.id).get()

        self.assertEqual(res1["status"], "synced")
        asg1 = Assignment.objects.get(user=self.student_ok, teams_id="asg-hook-1")
        self.assertEqual(received_ids, [asg1.id])

        # A failing hook must NOT fail or roll back sync
        with override_settings(SYNC_POST_INGESTION_AI_HOOK=failing_hook):
            with patch(
                "apps.sync.graph_client._default_http_transport",
                side_effect=make_transport("asg-hook-2"),
            ):
                with self.assertLogs("apps.sync.ingestion", level="WARNING") as cm:
                    res2 = sync_student_teams_assignments.delay(self.student_ok.id).get()

        self.assertIn("Post-ingestion AI hook failed", "\n".join(cm.output))

        self.assertEqual(res2["status"], "synced")
        self.assertTrue(
            Assignment.objects.filter(user=self.student_ok, teams_id="asg-hook-2").exists()
        )

    def test_sync_instruction_change_reanalyzes_existing_ai_summary_on_commit(self):
        import datetime
        from apps.academic.models import AcademicTerm, Subject
        from apps.ai_assistant.advisor import DeterministicAiAdapter, analyze_assignment
        from apps.ai_assistant.models import AiSummary
        from apps.assignments.models import Assignment, Priority, Status
        from apps.sync.ingestion import ingest_subject_assignments

        term = AcademicTerm.objects.create(
            name="Term Sync AI",
            starts_on=datetime.date(2026, 8, 1),
            ends_on=datetime.date(2026, 12, 20),
            is_active=True,
        )
        subject = Subject.objects.create(
            user=self.student_ok,
            term=term,
            name="CS 401",
            teams_group_id="grp-sync-ai",
        )
        status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        asg = Assignment.objects.create(
            user=self.student_ok,
            subject=subject,
            status=status_todo,
            priority=priority_med,
            teams_id="teams-asg-reanalyze",
            title="Project 1",
            instructions="Initial instructions: build CLI.",
        )
        with patch(
            "apps.ai_assistant.advisor.get_default_adapter",
            return_value=DeterministicAiAdapter(),
        ):
            summary = analyze_assignment(asg)
            old_hash = summary.content_hash

            with self.captureOnCommitCallbacks(execute=True):
                ingest_subject_assignments(
                    self.student_ok,
                    subject,
                    [
                        {
                            "id": "teams-asg-reanalyze",
                            "displayName": "Project 1",
                            "instructions": {"content": "<p>Updated: build REST API and tests.</p>"},
                        }
                    ],
                )

        summary.refresh_from_db()
        self.assertEqual(summary.status, AiSummary.AnalysisStatus.COMPLETED)
        self.assertNotEqual(summary.content_hash, old_hash)
        self.assertIn("REST API", summary.summary + str(summary.suggested_subtasks))
