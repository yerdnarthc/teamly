import datetime
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.accounts.models import MicrosoftAccount
from apps.assignments.models import (
    Assignment,
    PersonalNote,
    Priority,
    Status,
    Subtask,
    Tag,
)
from apps.sync.graph_client import (
    GRAPH_EDUCATION_CLASSES_URL,
    MicrosoftReconnectRequiredError,
)
from apps.sync.microsoft_oauth import decrypt_token, encrypt_token
from apps.sync.models import SyncCursor, SyncRun
from apps.sync.services import sync_teams_for_user


@override_settings(
    MICROSOFT_CLIENT_ID="test-client-id",
    MICROSOFT_CLIENT_SECRET="",
    MICROSOFT_TENANT_ID="organizations",
    TEAMS_DEMO_FALLBACK=False,
)
class LiveGraphSyncTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="graph_student", password="Password123!"
        )
        self.api_client = APIClient()
        self.api_client.force_authenticate(user=self.user)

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

    def _connect_account(
        self,
        *,
        access_token: str = "valid-access-token",
        refresh_token: str = "valid-refresh-token",
        expires_in_seconds: int = 3600,
        needs_reconnect: bool = False,
    ) -> MicrosoftAccount:
        return MicrosoftAccount.objects.create(
            user=self.user,
            teams_user_id="ms-user-123",
            tenant_id="cit-tenant-id",
            scopes_granted="openid offline_access User.Read EduRoster.ReadBasic EduAssignments.ReadBasic",
            encrypted_access_token=encrypt_token(access_token),
            encrypted_refresh_token=encrypt_token(refresh_token),
            token_expires_at=timezone.now()
            + datetime.timedelta(seconds=expires_in_seconds),
            needs_reconnect=needs_reconnect,
        )

    def test_paginated_classes_term_mapping_and_long_delta_link_persistence(self):
        self._connect_account()
        active_fallback = AcademicTerm.objects.create(
            name="2026 Active Fallback",
            starts_on=datetime.date(2026, 6, 1),
            ends_on=datetime.date(2026, 10, 31),
            is_active=True,
        )
        long_delta_link = (
            "https://graph.microsoft.com/v1.0/education/classes/cls-1/assignments/delta"
            "?$deltatoken=" + ("x" * 350)
        )
        self.assertGreater(len(long_delta_link), 400)

        classes_page_2 = f"{GRAPH_EDUCATION_CLASSES_URL}?$skiptoken=page2"
        calls: list[tuple[str, str]] = []

        def fake_transport(method, url, headers, body):
            calls.append((method, url))
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {
                    "value": [
                        {
                            "id": "cls-1",
                            "displayName": "CSIT321 - Apps Dev",
                            "term": {
                                "displayName": "2nd Sem 2026",
                                "startDate": "2026-01-12",
                                "endDate": "2026-05-22",
                            },
                        }
                    ],
                    "@odata.nextLink": classes_page_2,
                }
            if url == classes_page_2:
                return 200, {
                    "value": [
                        {
                            "id": "cls-2",
                            "displayName": "CSIT340 - Networks",
                            "term": None,
                        }
                    ]
                }
            if url.endswith("/classes/cls-1/assignments/delta"):
                return 200, {
                    "value": [
                        {
                            "id": "asg-1",
                            "displayName": "Lab 1",
                            "instructions": {"content": "<p>Build API</p>"},
                            "dueDateTime": "2026-04-01T23:59:00Z",
                            "webUrl": None,
                        }
                    ],
                    "@odata.deltaLink": long_delta_link,
                }
            if url.endswith("/classes/cls-2/assignments/delta"):
                return 200, {
                    "value": [],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/education/classes/cls-2/assignments/delta?$deltatoken=cls2-tok",
                }
            raise AssertionError(f"Unexpected URL: {url}")

        report = sync_teams_for_user(self.user, http_transport=fake_transport)
        self.assertEqual(report["result"], SyncRun.Result.SUCCESS)
        self.assertEqual(report["created_count"], 1)
        self.assertEqual(report["updated_count"], 0)
        self.assertEqual(report["events_emitted"], 1)
        self.assertEqual(SyncRun.objects.filter(user=self.user).count(), 1)

        subj1 = Subject.objects.get(user=self.user, teams_group_id="cls-1")
        subj2 = Subject.objects.get(user=self.user, teams_group_id="cls-2")
        self.assertEqual(subj1.term.name, "2nd Sem 2026")
        self.assertEqual(subj2.term, active_fallback)

        cursor1 = SyncCursor.objects.get(subject=subj1)
        self.assertEqual(cursor1.delta_link_ref, long_delta_link)
        self.assertEqual(cursor1.last_error, "")

        asg1 = Assignment.objects.get(user=self.user, teams_id="asg-1")
        self.assertEqual(asg1.teams_url, "")
        self.assertEqual(asg1.instructions, "Build API")

        # Second sync reuses the persisted deltaLink instead of full delta URL
        def incremental_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-1", "displayName": "CSIT321 - Apps Dev", "term": None}]}
            if url == long_delta_link:
                return 200, {
                    "value": [
                        {
                            "id": "asg-1",
                            "displayName": "Lab 1 (Updated)",
                            "instructions": {"content": "Build API v2"},
                            "dueDateTime": "2026-04-02T23:59:00Z",
                            "webUrl": "https://teams.microsoft.com/l/asg-1",
                        }
                    ],
                    "@odata.deltaLink": f"{long_delta_link}-v2",
                }
            raise AssertionError(f"Unexpected incremental URL: {url}")

        report2 = sync_teams_for_user(self.user, http_transport=incremental_transport)
        self.assertEqual(report2["updated_count"], 1)
        asg1.refresh_from_db()
        self.assertEqual(asg1.title, "Lab 1 (Updated)")
        self.assertEqual(asg1.teams_url, "https://teams.microsoft.com/l/asg-1")
        cursor1.refresh_from_db()
        self.assertEqual(cursor1.delta_link_ref, f"{long_delta_link}-v2")

    def test_expired_delta_410_gone_resets_cursor_and_retries_full_sync(self):
        self._connect_account()
        term = AcademicTerm.objects.create(
            name="Term 410",
            starts_on=datetime.date(2026, 1, 1),
            ends_on=datetime.date(2026, 6, 1),
        )
        subj = Subject.objects.create(
            user=self.user, term=term, name="Algorithms", teams_group_id="cls-410"
        )
        stale_delta = "https://graph.microsoft.com/v1.0/education/classes/cls-410/assignments/delta?$deltatoken=stale"
        SyncCursor.objects.create(subject=subj, delta_link_ref=stale_delta)
        fresh_delta = "https://graph.microsoft.com/v1.0/education/classes/cls-410/assignments/delta?$deltatoken=fresh"

        seen_urls: list[str] = []

        def fake_transport(method, url, headers, body):
            seen_urls.append(url)
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-410", "displayName": "Algorithms", "term": None}]}
            if url == stale_delta:
                return 410, {"error": {"code": "syncStateNotFound", "message": "Delta token expired"}}
            if url.endswith("/classes/cls-410/assignments/delta"):
                return 200, {
                    "value": [{"id": "asg-410", "displayName": "Fresh Assignment"}],
                    "@odata.deltaLink": fresh_delta,
                }
            raise AssertionError(f"Unexpected URL: {url}")

        report = sync_teams_for_user(self.user, http_transport=fake_transport)
        self.assertEqual(report["result"], SyncRun.Result.SUCCESS)
        self.assertEqual(report["created_count"], 1)
        self.assertIn(stale_delta, seen_urls)
        self.assertTrue(any(u.endswith("/classes/cls-410/assignments/delta") for u in seen_urls))

        cursor = SyncCursor.objects.get(subject=subj)
        self.assertEqual(cursor.delta_link_ref, fresh_delta)

    def test_silent_401_token_refresh_rotates_encrypted_tokens(self):
        account = self._connect_account(
            access_token="stale-access",
            refresh_token="old-refresh",
            expires_in_seconds=3600,
        )
        classes_attempts = {"count": 0}

        def fake_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                classes_attempts["count"] += 1
                if classes_attempts["count"] == 1:
                    self.assertEqual(headers["Authorization"], "Bearer stale-access")
                    return 401, {"error": {"code": "InvalidAuthenticationToken", "message": "Expired"}}
                self.assertEqual(headers["Authorization"], "Bearer rotated-access")
                return 200, {"value": []}
            if url.endswith("/oauth2/v2.0/token"):
                return 200, {
                    "access_token": "rotated-access",
                    "refresh_token": "rotated-refresh",
                    "expires_in": 3600,
                }
            raise AssertionError(f"Unexpected URL: {url}")

        report = sync_teams_for_user(self.user, http_transport=fake_transport)
        self.assertEqual(report["result"], SyncRun.Result.SUCCESS)
        self.assertEqual(classes_attempts["count"], 2)

        account.refresh_from_db()
        self.assertFalse(account.needs_reconnect)
        self.assertEqual(decrypt_token(account.encrypted_access_token), "rotated-access")
        self.assertEqual(decrypt_token(account.encrypted_refresh_token), "rotated-refresh")

    def test_revoked_consent_invalid_grant_marks_needs_reconnect_and_api_returns_409(self):
        account = self._connect_account(
            access_token="expired-access",
            refresh_token="revoked-refresh",
            expires_in_seconds=-60,  # Already expired -> triggers proactive refresh
        )

        def fake_transport(method, url, headers, body):
            if url.endswith("/oauth2/v2.0/token"):
                return 400, {
                    "error": "invalid_grant",
                    "error_description": "AADSTS65001: Consent revoked.",
                }
            raise AssertionError(f"Unexpected URL: {url}")

        with self.assertRaises(MicrosoftReconnectRequiredError):
            sync_teams_for_user(self.user, http_transport=fake_transport)

        account.refresh_from_db()
        self.assertTrue(account.needs_reconnect)

        # Calling API endpoint while needs_reconnect=True returns 409 (never 401)
        resp = self.api_client.post(reverse("api_v1_sync:sync-teams"), format="json")
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(resp.data["error_code"], "microsoft_reconnect_required")
        self.assertTrue(resp.data["needs_reconnect"])

    def test_partial_subject_failure_isolates_error_and_records_single_partial_run(self):
        self._connect_account()

        def fake_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {
                    "value": [
                        {"id": "cls-ok", "displayName": "Healthy Class", "term": None},
                        {"id": "cls-bad", "displayName": "Broken Class", "term": None},
                    ]
                }
            if url.endswith("/classes/cls-ok/assignments/delta"):
                return 200, {
                    "value": [{"id": "asg-ok-1", "displayName": "Healthy Task"}],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-ok",
                }
            if url.endswith("/classes/cls-bad/assignments/delta"):
                return 500, {"error": {"code": "InternalServerError", "message": "Graph hiccup"}}
            raise AssertionError(f"Unexpected URL: {url}")

        report = sync_teams_for_user(self.user, http_transport=fake_transport)
        self.assertEqual(report["result"], SyncRun.Result.PARTIAL)
        self.assertEqual(report["created_count"], 1)

        runs = list(SyncRun.objects.filter(user=self.user))
        self.assertEqual(len(runs), 1)
        self.assertEqual(runs[0].result, SyncRun.Result.PARTIAL)
        self.assertEqual(runs[0].new_count, 1)

        bad_subj = Subject.objects.get(user=self.user, teams_group_id="cls-bad")
        bad_cursor = SyncCursor.objects.get(subject=bad_subj)
        self.assertIn("Graph hiccup", bad_cursor.last_error)

        ok_subj = Subject.objects.get(user=self.user, teams_group_id="cls-ok")
        ok_cursor = SyncCursor.objects.get(subject=ok_subj)
        self.assertEqual(ok_cursor.last_error, "")

    def test_graph_authoritative_precedence_upgrades_notif_assignment_preserving_managed_data(self):
        self._connect_account()
        term = AcademicTerm.objects.create(
            name="Term Precedence",
            starts_on=datetime.date(2026, 1, 1),
            ends_on=datetime.date(2026, 6, 1),
        )
        subj = Subject.objects.create(
            user=self.user, term=term, name="Software Engineering", teams_group_id="cls-se"
        )
        # Pre-existing notification-captured assignment with student-managed data
        notif_asg = Assignment.objects.create(
            user=self.user,
            subject=subj,
            title="Sprint 1 Retrospective",
            instructions="Captured from Teams notification preview",
            due_at=timezone.now() + datetime.timedelta(days=2),
            source=Assignment.Source.TEAMS,
            teams_id="notif:cls-se:sprint-1",
            status=self.status_in_progress,
            priority=self.priority_urgent,
        )
        Subtask.objects.create(assignment=notif_asg, title="Draft slides", is_done=True)
        PersonalNote.objects.create(assignment=notif_asg, body="Focus on velocity chart")
        tag = Tag.objects.create(user=self.user, name="group-work")
        notif_asg.tags.add(tag)

        # Manual assignment with same title must NOT be hijacked
        manual_asg = Assignment.objects.create(
            user=self.user,
            subject=subj,
            title="Manual Study Note",
            source=Assignment.Source.MANUAL,
            teams_id=None,
            status=self.status_in_progress,
            priority=self.priority_medium,
        )

        def fake_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-se", "displayName": "Software Engineering", "term": None}]}
            if url.endswith("/classes/cls-se/assignments/delta"):
                return 200, {
                    "value": [
                        {
                            "id": "graph-asg-999",
                            "displayName": "Sprint 1 Retrospective",
                            "instructions": {"content": "<p>Authoritative Graph rubric</p>"},
                            "dueDateTime": "2026-04-10T17:00:00Z",
                            "webUrl": "https://teams.microsoft.com/l/asg-999",
                        },
                        {
                            "id": "graph-asg-manual-collision",
                            "displayName": "Manual Study Note",
                            "instructions": {"content": "Graph version"},
                        },
                    ],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-se",
                }
            raise AssertionError(f"Unexpected URL: {url}")

        report = sync_teams_for_user(self.user, http_transport=fake_transport)
        self.assertEqual(report["updated_count"], 1)
        self.assertEqual(report["created_count"], 1)

        # Upgraded in-place: no duplicate created for Sprint 1 Retrospective
        self.assertEqual(
            Assignment.objects.filter(user=self.user, title="Sprint 1 Retrospective").count(),
            1,
        )
        notif_asg.refresh_from_db()
        self.assertEqual(notif_asg.teams_id, "graph-asg-999")
        self.assertEqual(notif_asg.instructions, "Authoritative Graph rubric")
        self.assertEqual(notif_asg.teams_url, "https://teams.microsoft.com/l/asg-999")
        # Teamly-Managed Data strictly preserved
        self.assertEqual(notif_asg.status, self.status_in_progress)
        self.assertEqual(notif_asg.priority, self.priority_urgent)
        self.assertEqual(notif_asg.subtasks.count(), 1)
        self.assertEqual(notif_asg.notes.count(), 1)
        self.assertEqual(list(notif_asg.tags.values_list("name", flat=True)), ["group-work"])

        # Manual assignment untouched
        manual_asg.refresh_from_db()
        self.assertEqual(manual_asg.source, Assignment.Source.MANUAL)
        self.assertIsNone(manual_asg.teams_id)

    def test_unconnected_user_rejected_when_demo_fallback_disabled(self):
        resp = self.api_client.post(reverse("api_v1_sync:sync-teams"), format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.data["error_code"], "microsoft_not_connected")
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 0)

        # SSR trigger also redirects with error and creates no demo assignments
        self.client.login(username="graph_student", password="Password123!")
        ssr_resp = self.client.post(reverse("sync:trigger"))
        self.assertRedirects(ssr_resp, reverse("sync:sync"))
        self.assertEqual(Assignment.objects.filter(user=self.user).count(), 0)
