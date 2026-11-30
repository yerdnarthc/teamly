import os
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase

from teamly.settings import build_database_config


class DatabaseSettingsTests(SimpleTestCase):
    base_dir = Path("/tmp/teamly")
    postgres_url = "postgresql://postgres.demo:secret@pooler.supabase.com:5432/postgres"

    def test_testing_defaults_to_sqlite_even_with_postgres_url(self):
        cfg = build_database_config(
            database_url=self.postgres_url,
            testing=True,
            test_use_postgres=False,
            base_dir=self.base_dir,
        )
        self.assertEqual(cfg["ENGINE"], "django.db.backends.sqlite3")
        self.assertEqual(cfg["NAME"], self.base_dir / "db.sqlite3")
        self.assertNotIn("sslmode", cfg.get("OPTIONS", {}))

    def test_testing_with_postgres_opt_in_uses_postgres_and_ssl(self):
        cfg = build_database_config(
            database_url=self.postgres_url,
            testing=True,
            test_use_postgres=True,
            base_dir=self.base_dir,
        )
        self.assertEqual(cfg["ENGINE"], "django.db.backends.postgresql")
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")

    def test_runtime_with_postgres_url_uses_postgres_and_ssl(self):
        cfg = build_database_config(
            database_url=self.postgres_url,
            testing=False,
            test_use_postgres=False,
            base_dir=self.base_dir,
        )
        self.assertEqual(cfg["ENGINE"], "django.db.backends.postgresql")
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")

    def test_runtime_without_database_url_falls_back_to_sqlite(self):
        cfg = build_database_config(
            database_url="",
            testing=False,
            test_use_postgres=False,
            base_dir=self.base_dir,
        )
        self.assertEqual(cfg["ENGINE"], "django.db.backends.sqlite3")
        self.assertEqual(cfg["NAME"], self.base_dir / "db.sqlite3")

    def test_runtime_with_sqlite_url_omits_sslmode(self):
        cfg = build_database_config(
            database_url="sqlite:///:memory:",
            testing=False,
            test_use_postgres=False,
            base_dir=self.base_dir,
        )
        self.assertEqual(cfg["ENGINE"], "django.db.backends.sqlite3")
        self.assertNotIn("sslmode", cfg.get("OPTIONS", {}))

    def test_active_test_runner_uses_sqlite_unless_opted_in(self):
        if os.environ.get("TEST_USE_POSTGRES", "").strip().lower() in {"1", "true", "yes"}:
            self.assertEqual(
                settings.DATABASES["default"]["ENGINE"],
                "django.db.backends.postgresql",
            )
        else:
            self.assertEqual(
                settings.DATABASES["default"]["ENGINE"],
                "django.db.backends.sqlite3",
            )
