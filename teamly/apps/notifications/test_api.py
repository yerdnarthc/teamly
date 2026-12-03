import datetime
from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academic.models import AcademicTerm, Subject
from apps.assignments.models import Assignment, Priority, Status
from apps.notifications.models import NotificationLog, NotificationPreference, Reminder


class NotificationPreferenceApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="notif_student",
            email="notif@univ.edu",
            password="Password123!",
        )
        self.client.force_authenticate(user=self.user)

    def test_anonymous_preferences_request_forbidden(self):
        unauth_client = APIClient()
        response = unauth_client.get(reverse("api_v1_notifications:preferences"))
        self.assertEqual(response.status_code, 401)

    def test_get_notification_preferences_creates_defaults(self):
        response = self.client.get(reverse("api_v1_notifications:preferences"))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["deadline_enabled"])
        self.assertTrue(response.data["new_assignment"])
        self.assertEqual(response.data["lead_hours"], 24)

    def test_patch_notification_preferences_updates_values(self):
        response = self.client.patch(
            reverse("api_v1_notifications:preferences"),
            {
                "deadline_enabled": False,
                "lead_hours": 12,
                "new_assignment": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        pref = NotificationPreference.objects.get(user=self.user)
        self.assertFalse(pref.deadline_enabled)
        self.assertEqual(pref.lead_hours, 12)
        self.assertTrue(pref.new_assignment)

    def test_notification_history_returns_scoped_reminders_and_logs(self):
        status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        term, _ = AcademicTerm.objects.get_or_create(
            name="Notif Term 2026",
            defaults={"starts_on": "2026-01-01", "ends_on": "2026-06-30"},
        )
        subject, _ = Subject.objects.get_or_create(
            user=self.user,
            term=term,
            name="Operating Systems",
            defaults={"color": "#2563EB", "teams_group_id": "teams_os_notif_test"},
        )
        assignment = Assignment.objects.create(
            user=self.user,
            subject=subject,
            status=status_todo,
            priority=priority_med,
            title="Kernel Scheduler Lab",
            due_at=timezone.now() + datetime.timedelta(days=2),
        )
        reminder = Reminder.objects.create(
            user=self.user,
            assignment=assignment,
            remind_at=timezone.now() + datetime.timedelta(days=1),
            channel=Reminder.Channel.IN_APP,
            is_sent=False,
        )
        NotificationLog.objects.create(
            user=self.user,
            assignment=assignment,
            kind="DEADLINE",
        )

        # Other user's data must not leak
        other_user = User.objects.create_user(
            username="other_notif_student", password="Password123!"
        )
        other_assignment = Assignment.objects.create(
            user=other_user,
            status=status_todo,
            priority=priority_med,
            title="Other Student Assignment",
        )
        other_reminder = Reminder.objects.create(
            user=other_user,
            assignment=other_assignment,
            remind_at=timezone.now() + datetime.timedelta(days=1),
            is_sent=False,
        )
        NotificationLog.objects.create(
            user=other_user,
            assignment=other_assignment,
            kind="DEADLINE",
        )

        url = reverse("api_v1_notifications:history")
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)

        self.assertEqual(response.data["summary"]["pending_count"], 1)
        self.assertEqual(response.data["summary"]["delivered_count"], 1)
        self.assertEqual(len(response.data["reminders"]), 1)
        self.assertEqual(response.data["reminders"][0]["id"], reminder.id)
        self.assertEqual(
            response.data["reminders"][0]["assignment"]["subject_name"],
            "Operating Systems",
        )
        self.assertEqual(len(response.data["logs"]), 1)
        self.assertEqual(response.data["logs"][0]["kind"], "DEADLINE")

        # Dismiss own reminder works; dismissing other user's reminder returns 404
        dismiss_url = reverse("api_v1_notifications:reminder-detail", args=[reminder.id])
        self.assertEqual(self.client.delete(dismiss_url).status_code, 204)
        self.assertFalse(Reminder.objects.filter(id=reminder.id).exists())

        other_dismiss_url = reverse(
            "api_v1_notifications:reminder-detail", args=[other_reminder.id]
        )
        self.assertEqual(self.client.delete(other_dismiss_url).status_code, 404)
        self.assertTrue(Reminder.objects.filter(id=other_reminder.id).exists())

    def test_unauthenticated_history_rejected(self):
        unauth = APIClient()
        self.assertEqual(
            unauth.get(reverse("api_v1_notifications:history")).status_code, 401
        )

    def test_updating_preferences_reschedules_and_toggles_reminders(self):
        from datetime import timedelta

        status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        due_at = (timezone.now() + timedelta(days=4)).replace(microsecond=0)
        assignment = Assignment.objects.create(
            user=self.user,
            title="Pref Reschedule Assignment",
            due_at=due_at,
            status=status_todo,
            priority=priority_med,
        )
        reminder = Reminder.objects.create(
            user=self.user,
            assignment=assignment,
            remind_at=due_at - timedelta(hours=24),
            is_sent=False,
        )

        pref_url = reverse("api_v1_notifications:preferences")
        resp_lead = self.client.patch(pref_url, {"lead_hours": 12}, format="json")
        self.assertEqual(resp_lead.status_code, 200)
        reminder.refresh_from_db()
        self.assertEqual(reminder.remind_at, due_at - timedelta(hours=12))

        resp_disable = self.client.patch(
            pref_url, {"deadline_enabled": False}, format="json"
        )
        self.assertEqual(resp_disable.status_code, 200)
        self.assertFalse(
            Reminder.objects.filter(assignment=assignment, is_sent=False).exists()
        )

    def test_updating_preferences_prevents_and_handles_duplicate_unsent_reminders(self):
        from datetime import timedelta
        from django.db import IntegrityError, transaction

        status_todo, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        priority_med, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
        due_at = (timezone.now() + timedelta(days=4)).replace(microsecond=0)
        assignment = Assignment.objects.create(
            user=self.user,
            title="Duplicate Reminder Assignment",
            due_at=due_at,
            status=status_todo,
            priority=priority_med,
        )

        # Historical sent reminder + one unsent reminder are both allowed
        Reminder.objects.create(
            user=self.user,
            assignment=assignment,
            remind_at=due_at - timedelta(hours=48),
            is_sent=True,
        )
        Reminder.objects.create(
            user=self.user,
            assignment=assignment,
            remind_at=due_at - timedelta(hours=24),
            is_sent=False,
        )

        # DB constraint forbids inserting a second unsent reminder
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Reminder.objects.create(
                    user=self.user,
                    assignment=assignment,
                    remind_at=due_at - timedelta(hours=24),
                    is_sent=False,
                )

        # Repeated PATCH calls remain idempotent and never raise MultipleObjectsReturned
        pref_url = reverse("api_v1_notifications:preferences")
        for hours in (12, 6, 48):
            response = self.client.patch(pref_url, {"lead_hours": hours}, format="json")
            self.assertEqual(response.status_code, 200)

        unsent = Reminder.objects.filter(assignment=assignment, is_sent=False)
        self.assertEqual(unsent.count(), 1)
        self.assertEqual(unsent.first().remind_at, due_at - timedelta(hours=48))

    def test_preference_update_query_count_is_bounded(self):
        status_todo = Status.objects.create(code="NOT_STARTED", label="Not Started")
        priority_med = Priority.objects.create(code="MEDIUM", rank=2)
        due_at = timezone.now() + datetime.timedelta(days=3)
        for i in range(10):
            Assignment.objects.create(
                user=self.user,
                title=f"Bulk Task {i}",
                due_at=due_at,
                status=status_todo,
                priority=priority_med,
            )
        NotificationPreference.objects.get_or_create(user=self.user)
        pref_url = reverse("api_v1_notifications:preferences")
        # Toggling new_assignment only should not touch reminders
        with self.assertNumQueries(2):
            resp = self.client.patch(pref_url, {"new_assignment": False}, format="json")
        self.assertEqual(resp.status_code, 200)

        # Changing lead_hours reconciles all 10 reminders in bulk (8 queries, constant for N)
        with self.assertNumQueries(8):
            resp2 = self.client.patch(pref_url, {"lead_hours": 12}, format="json")
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(
            Reminder.objects.filter(user=self.user, is_sent=False).count(), 10
        )

    def test_changing_lead_hours_does_not_requeue_already_sent_reminders(self):
        status_todo = Status.objects.create(code="NOT_STARTED", label="Not Started")
        priority_med = Priority.objects.create(code="MEDIUM", rank=2)
        now = timezone.now()

        already_notified_asg = Assignment.objects.create(
            user=self.user,
            title="Already Notified Task",
            due_at=now + datetime.timedelta(hours=10),
            status=status_todo,
            priority=priority_med,
        )
        Reminder.objects.create(
            user=self.user,
            assignment=already_notified_asg,
            remind_at=now - datetime.timedelta(hours=14),
            is_sent=True,
        )
        NotificationLog.objects.create(
            user=self.user,
            assignment=already_notified_asg,
            kind="DEADLINE",
        )

        future_asg = Assignment.objects.create(
            user=self.user,
            title="Future Task",
            due_at=now + datetime.timedelta(days=5),
            status=status_todo,
            priority=priority_med,
        )
        Reminder.objects.create(
            user=self.user,
            assignment=future_asg,
            remind_at=future_asg.due_at - datetime.timedelta(hours=24),
            is_sent=False,
        )

        pref_url = reverse("api_v1_notifications:preferences")
        self.client.patch(pref_url, {"lead_hours": 12}, format="json")
        self.client.patch(pref_url, {"lead_hours": 48}, format="json")

        self.assertFalse(
            Reminder.objects.filter(
                user=self.user, assignment=already_notified_asg, is_sent=False
            ).exists()
        )
        future_rem = Reminder.objects.get(
            user=self.user, assignment=future_asg, is_sent=False
        )
        self.assertEqual(
            future_rem.remind_at, future_asg.due_at - datetime.timedelta(hours=48)
        )

    def test_patch_lead_hours_rejects_out_of_range(self):
        pref_url = reverse("api_v1_notifications:preferences")
        for invalid in (0, -5, 169, 999999):
            with self.subTest(lead_hours=invalid):
                resp = self.client.patch(
                    pref_url, {"lead_hours": invalid}, format="json"
                )
                self.assertEqual(resp.status_code, 400)
                self.assertIn("lead_hours", resp.data)
        pref = NotificationPreference.objects.get(user=self.user)
        self.assertEqual(pref.lead_hours, 24)

    def test_patch_lead_hours_accepts_boundaries(self):
        pref_url = reverse("api_v1_notifications:preferences")
        for valid in (1, 168):
            with self.subTest(lead_hours=valid):
                resp = self.client.patch(
                    pref_url, {"lead_hours": valid}, format="json"
                )
                self.assertEqual(resp.status_code, 200)
                self.assertEqual(resp.data["lead_hours"], valid)


class DevicePushTokenApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user_a = User.objects.create_user(
            username="device_student_a",
            email="device_a@univ.edu",
            password="Password123!",
        )
        self.user_b = User.objects.create_user(
            username="device_student_b",
            email="device_b@univ.edu",
            password="Password123!",
        )
        self.url = reverse("api_v1_notifications:devices")

    def test_device_token_requires_authentication(self):
        post_resp = self.client.post(
            self.url,
            {"token": "ExponentPushToken[unauth]", "platform": "android"},
            format="json",
        )
        del_resp = self.client.delete(
            self.url,
            {"token": "ExponentPushToken[unauth]"},
            format="json",
        )
        self.assertEqual(post_resp.status_code, 401)
        self.assertEqual(del_resp.status_code, 401)

    def test_register_device_push_token_creates_and_reactivates(self):
        from apps.notifications.models import DevicePushToken

        self.client.force_authenticate(user=self.user_a)
        token_val = "ExponentPushToken[abc123]"

        resp1 = self.client.post(
            self.url,
            {"token": token_val, "platform": "android"},
            format="json",
        )
        self.assertEqual(resp1.status_code, 201)
        self.assertEqual(resp1.data["token"], token_val)
        self.assertEqual(resp1.data["platform"], "ANDROID")
        self.assertTrue(resp1.data["is_active"])

        row = DevicePushToken.objects.get(token=token_val)
        first_seen = row.last_seen_at
        row.is_active = False
        row.save(update_fields=["is_active"])

        resp2 = self.client.post(
            self.url,
            {"token": token_val, "platform": "ANDROID"},
            format="json",
        )
        self.assertEqual(resp2.status_code, 200)
        row.refresh_from_db()
        self.assertTrue(row.is_active)
        self.assertGreaterEqual(row.last_seen_at, first_seen)

    def test_register_device_push_token_reassigns_across_users(self):
        from apps.notifications.models import DevicePushToken

        token_val = "ExponentPushToken[shared-device]"
        self.client.force_authenticate(user=self.user_a)
        self.client.post(
            self.url, {"token": token_val, "platform": "ios"}, format="json"
        )

        self.client.force_authenticate(user=self.user_b)
        resp = self.client.post(
            self.url, {"token": token_val, "platform": "ios"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(DevicePushToken.objects.filter(token=token_val).count(), 1)
        row = DevicePushToken.objects.get(token=token_val)
        self.assertEqual(row.user, self.user_b)
        self.assertEqual(row.platform, "IOS")
        self.assertTrue(row.is_active)

    def test_delete_device_push_token_deactivates_owned_only_and_is_idempotent(self):
        from apps.notifications.models import DevicePushToken

        token_val = "ExponentPushToken[owned-by-a]"
        row = DevicePushToken.objects.create(
            user=self.user_a,
            token=token_val,
            platform=DevicePushToken.Platform.ANDROID,
            is_active=True,
        )

        # Other user cannot deactivate user_a's token
        self.client.force_authenticate(user=self.user_b)
        other_del = self.client.delete(
            self.url, {"token": token_val}, format="json"
        )
        self.assertEqual(other_del.status_code, 204)
        row.refresh_from_db()
        self.assertTrue(row.is_active)

        # Owner deactivates token
        self.client.force_authenticate(user=self.user_a)
        owner_del = self.client.delete(
            self.url, {"token": token_val}, format="json"
        )
        self.assertEqual(owner_del.status_code, 204)
        row.refresh_from_db()
        self.assertFalse(row.is_active)

        # Idempotent when already inactive or absent
        repeat_del = self.client.delete(
            self.url, {"token": token_val}, format="json"
        )
        absent_del = self.client.delete(
            self.url, {"token": "ExponentPushToken[missing]"}, format="json"
        )
        self.assertEqual(repeat_del.status_code, 204)
        self.assertEqual(absent_del.status_code, 204)

    def test_register_device_push_token_rejects_invalid_payload(self):
        self.client.force_authenticate(user=self.user_a)
        blank_resp = self.client.post(
            self.url, {"token": "   ", "platform": "android"}, format="json"
        )
        bad_platform_resp = self.client.post(
            self.url,
            {"token": "ExponentPushToken[x]", "platform": "symbian"},
            format="json",
        )
        self.assertEqual(blank_resp.status_code, 400)
        self.assertEqual(bad_platform_resp.status_code, 400)

