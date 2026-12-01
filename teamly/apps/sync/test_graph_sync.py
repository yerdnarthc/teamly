import datetime
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.accounts.models import MicrosoftAccount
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
from apps.sync.graph_client import (
    GRAPH_EDUCATION_CLASSES_URL,
    MicrosoftReconnectRequiredError,
)
from apps.sync.microsoft_oauth import decrypt_token, encrypt_token
from apps.sync.models import AssignmentEvent, SyncCursor, SyncRun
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
            if url.endswith("/resources"):
                return 200, {"value": []}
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
            if url.endswith("/resources"):
                return 200, {"value": []}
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
            if url.endswith("/resources"):
                return 200, {"value": []}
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
            if url.endswith("/resources"):
                return 200, {"value": []}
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
            if url.endswith("/resources"):
                return 200, {"value": []}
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

    def test_deadline_shift_records_history_emits_deadline_changed_and_reschedules_reminder(self):
        self._connect_account()
        NotificationPreference.objects.create(
            user=self.user, deadline_enabled=True, lead_hours=24
        )
        due_1 = timezone.now().replace(microsecond=0) + datetime.timedelta(days=3)
        due_2 = due_1 + datetime.timedelta(days=4)

        def initial_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-dh", "displayName": "Databases", "term": None}]}
            if url.endswith("/classes/cls-dh/assignments/delta"):
                return 200, {
                    "value": [
                        {
                            "id": "asg-dh-1",
                            "displayName": "ER Diagram",
                            "instructions": {"content": "Submit PDF"},
                            "dueDateTime": due_1.isoformat(),
                        }
                    ],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-dh-1",
                }
            if url.endswith("/resources"):
                return 200, {"value": []}
            raise AssertionError(f"Unexpected URL: {url}")

        sync_teams_for_user(self.user, http_transport=initial_transport)
        asg = Assignment.objects.get(user=self.user, teams_id="asg-dh-1")
        self.assertEqual(DeadlineHistory.objects.filter(assignment=asg).count(), 0)

        # Non-deadline edit: title changes, due_at unchanged -> ASSIGNMENT_UPDATED, NO DeadlineHistory
        def title_only_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-dh", "displayName": "Databases", "term": None}]}
            if url == "https://graph.microsoft.com/v1.0/delta-dh-1":
                return 200, {
                    "value": [
                        {
                            "id": "asg-dh-1",
                            "displayName": "ER Diagram (Clarified)",
                            "instructions": {"content": "Submit PDF + SQL"},
                            "dueDateTime": due_1.isoformat(),
                        }
                    ],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-dh-2",
                }
            if url.endswith("/resources"):
                return 200, {"value": []}
            raise AssertionError(f"Unexpected URL: {url}")

        sync_teams_for_user(self.user, http_transport=title_only_transport)
        self.assertEqual(DeadlineHistory.objects.filter(assignment=asg).count(), 0)
        self.assertEqual(
            AssignmentEvent.objects.filter(assignment=asg, kind="DEADLINE_CHANGED").count(),
            0,
        )
        self.assertEqual(
            AssignmentEvent.objects.filter(assignment=asg, kind="ASSIGNMENT_UPDATED").count(),
            1,
        )

        # Deadline shift: due_1 -> due_2 -> DeadlineHistory(source="GRAPH") + DEADLINE_CHANGED + Reminder rescheduled
        def deadline_shift_transport(method, url, headers, body):
            if url == GRAPH_EDUCATION_CLASSES_URL:
                return 200, {"value": [{"id": "cls-dh", "displayName": "Databases", "term": None}]}
            if url == "https://graph.microsoft.com/v1.0/delta-dh-2":
                return 200, {
                    "value": [
                        {
                            "id": "asg-dh-1",
                            "displayName": "ER Diagram (Clarified)",
                            "instructions": {"content": "Submit PDF + SQL"},
                            "dueDateTime": due_2.isoformat(),
                        }
                    ],
                    "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-dh-3",
                }
            if url.endswith("/resources"):
                return 200, {"value": []}
            raise AssertionError(f"Unexpected URL: {url}")

        sync_teams_for_user(self.user, http_transport=deadline_shift_transport)
        history = list(DeadlineHistory.objects.filter(assignment=asg).order_by("detected_at", "id"))
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0].old_due, due_1)
        self.assertEqual(history[0].new_due, due_2)
        self.assertEqual(history[0].source, "GRAPH")
        self.assertEqual(
            AssignmentEvent.objects.filter(assignment=asg, kind="DEADLINE_CHANGED").count(),
            1,
        )
        reminder = Reminder.objects.get(assignment=asg)
        self.assertAlmostEqual(
            reminder.remind_at.timestamp(),
            (due_2 - datetime.timedelta(hours=24)).timestamp(),
            delta=5,
        )

    def test_polymorphic_teams_attachments_idempotent_preserves_user_data_and_detail_api(self):
        self._connect_account()
        due_1 = timezone.now().replace(microsecond=0) + datetime.timedelta(days=5)
        due_2 = due_1 + datetime.timedelta(days=2)

        resources_payload = [
            {
                "id": "res-1",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationLinkResource",
                    "displayName": "Course Reference Site",
                    "link": "https://docs.example.edu/reference",
                },
            },
            {
                "id": "res-2",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Grading Rubric.pdf",
                    "fileUrl": "https://contoso.sharepoint.com/rubric.pdf",
                },
            },
            {
                "id": "res-3",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationMediaResource",
                    "displayName": "Lecture Walkthrough.mp4",
                    "fileUrl": "https://contoso.sharepoint.com/walkthrough.mp4",
                },
            },
            {
                "id": "res-4",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationWordResource",
                    "displayName": "Lab Template.docx",
                    "fileUrl": "https://contoso.sharepoint.com/template.docx",
                },
            },
        ]

        def make_transport(due_dt, delta_in, delta_out):
            def _transport(method, url, headers, body):
                if url == GRAPH_EDUCATION_CLASSES_URL:
                    return 200, {"value": [{"id": "cls-att", "displayName": "Web Dev", "term": None}]}
                if url == delta_in:
                    return 200, {
                        "value": [
                            {
                                "id": "asg-att-1",
                                "displayName": "Final Project",
                                "instructions": {"content": "Build web app"},
                                "dueDateTime": due_dt.isoformat(),
                            }
                        ],
                        "@odata.deltaLink": delta_out,
                    }
                if url.endswith("/classes/cls-att/assignments/asg-att-1/resources"):
                    return 200, {"value": resources_payload}
                raise AssertionError(f"Unexpected URL: {url}")

            return _transport

        # 1. Initial sync ingests all 4 polymorphic Teams attachments
        sync_teams_for_user(
            self.user,
            http_transport=make_transport(
                due_1,
                "https://graph.microsoft.com/v1.0/education/classes/cls-att/assignments/delta",
                "https://graph.microsoft.com/v1.0/delta-att-1",
            ),
        )
        asg = Assignment.objects.get(user=self.user, teams_id="asg-att-1")
        teams_atts = list(
            Attachment.objects.filter(assignment=asg, added_by=Attachment.AddedBy.TEAMS)
        )
        self.assertEqual(len(teams_atts), 4)
        by_url = {a.url_or_drive_id: a for a in teams_atts}
        self.assertEqual(by_url["https://docs.example.edu/reference"].kind, Attachment.Kind.LINK)
        self.assertEqual(by_url["https://contoso.sharepoint.com/rubric.pdf"].kind, Attachment.Kind.RUBRIC)
        self.assertEqual(by_url["https://contoso.sharepoint.com/walkthrough.mp4"].kind, Attachment.Kind.SPEC)
        self.assertEqual(by_url["https://contoso.sharepoint.com/template.docx"].kind, Attachment.Kind.TEMPLATE)

        # Student adds personal attachment + managed data
        asg.status = self.status_in_progress
        asg.priority = self.priority_urgent
        asg.save(update_fields=["status", "priority"])
        Subtask.objects.create(assignment=asg, title="Set up repo", is_done=True)
        PersonalNote.objects.create(assignment=asg, body="Ask prof about rubric")
        user_att = Attachment.objects.create(
            assignment=asg,
            label="My Wireframes",
            url_or_drive_id="https://figma.com/file/mine",
            kind=Attachment.Kind.LINK,
            added_by=Attachment.AddedBy.USER,
        )

        # 2. Repeated sync with identical resources is idempotent & preserves USER attachment + managed data
        repeat_report = sync_teams_for_user(
            self.user,
            http_transport=make_transport(
                due_1,
                "https://graph.microsoft.com/v1.0/delta-att-1",
                "https://graph.microsoft.com/v1.0/delta-att-2",
            ),
        )
        self.assertEqual(repeat_report["unchanged_count"], 1)
        self.assertEqual(
            Attachment.objects.filter(assignment=asg, added_by=Attachment.AddedBy.TEAMS).count(),
            4,
        )
        self.assertTrue(Attachment.objects.filter(id=user_att.id, added_by=Attachment.AddedBy.USER).exists())
        asg.refresh_from_db()
        self.assertEqual(asg.status, self.status_in_progress)
        self.assertEqual(asg.priority, self.priority_urgent)
        self.assertEqual(asg.subtasks.count(), 1)
        self.assertEqual(asg.notes.count(), 1)

        # 3. Shift deadline twice to verify chronological deadline_history + attachments in detail API
        due_3 = due_2 + datetime.timedelta(days=3)
        sync_teams_for_user(
            self.user,
            http_transport=make_transport(
                due_2,
                "https://graph.microsoft.com/v1.0/delta-att-2",
                "https://graph.microsoft.com/v1.0/delta-att-3",
            ),
        )
        sync_teams_for_user(
            self.user,
            http_transport=make_transport(
                due_3,
                "https://graph.microsoft.com/v1.0/delta-att-3",
                "https://graph.microsoft.com/v1.0/delta-att-4",
            ),
        )
        detail_resp = self.api_client.get(
            reverse("api_v1_assignments:assignment-detail", args=[asg.id])
        )
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(len(detail_resp.data["attachments"]), 5)
        added_by_values = {a["added_by"] for a in detail_resp.data["attachments"]}
        self.assertEqual(added_by_values, {Attachment.AddedBy.TEAMS, Attachment.AddedBy.USER})

        self.assertEqual(len(detail_resp.data["deadline_history"]), 2)
        dh_first, dh_second = detail_resp.data["deadline_history"]
        self.assertEqual(dh_first["source"], "GRAPH")
        self.assertEqual(dh_second["source"], "GRAPH")
        self.assertEqual(dh_first["new_due"], dh_second["old_due"])
        self.assertLessEqual(dh_first["detected_at"], dh_second["detected_at"])
