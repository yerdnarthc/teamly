import datetime

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse

from .models import AcademicTerm, Subject


class AcademicSliceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="academic_user", password="Testpass123!"
        )
        self.term = AcademicTerm.objects.create(
            name="2026-1",
            starts_on=datetime.date(2026, 1, 1),
            ends_on=datetime.date(2026, 6, 30),
        )

    def test_anonymous_academic_redirects_to_login(self):
        response = self.client.get(reverse("academic:academic"))
        self.assertRedirects(
            response, reverse("login:login") + "?next=/academic/"
        )

    def test_subject_str_returns_name(self):
        subject = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="IM2",
            teams_group_id="team-123",
        )
        self.assertEqual(str(subject), "IM2")
        self.assertEqual(str(self.term), "2026-1")

    def test_two_users_can_share_teams_group_id(self):
        other_user = User.objects.create_user(
            username="academic_classmate", password="Testpass123!"
        )
        subject_a = Subject.objects.create(
            user=self.user,
            term=self.term,
            name="CSIT327",
            teams_group_id="shared-group-1",
        )
        subject_b = Subject.objects.create(
            user=other_user,
            term=self.term,
            name="CSIT327",
            teams_group_id="shared-group-1",
        )
        self.assertNotEqual(subject_a.id, subject_b.id)
        self.assertEqual(
            Subject.objects.filter(teams_group_id="shared-group-1").count(), 2
        )

    def test_same_user_cannot_duplicate_teams_group_id(self):
        Subject.objects.create(
            user=self.user,
            term=self.term,
            name="CSIT327",
            teams_group_id="dup-group-1",
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Subject.objects.create(
                    user=self.user,
                    term=self.term,
                    name="CSIT327 Duplicate",
                    teams_group_id="dup-group-1",
                )
