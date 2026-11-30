import io

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase


class SeedDemoDataCommandTests(TestCase):
    def test_seed_demo_data_runs_cleanly_and_is_idempotent(self):
        out = io.StringIO()
        call_command("seed_demo_data", stdout=out)
        call_command("seed_demo_data", stdout=out)
        demo_user = User.objects.get(username="student_demo")
        self.assertEqual(demo_user.subjects.count(), 3)
        self.assertEqual(demo_user.assignments.count(), 4)
