import os
import ssl
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from teamly.settings import (
    build_allowed_hosts,
    build_cache_config,
    build_database_config,
    build_secret_key,
    parse_bool_env,
)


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


class SecurityAndCacheSettingsTests(SimpleTestCase):
    def test_parse_bool_env(self):
        for truthy in ("1", "true", "TRUE", "yes", " Yes "):
            self.assertTrue(parse_bool_env(truthy))
        for falsy in ("", "0", "false", "no", "off", "random"):
            self.assertFalse(parse_bool_env(falsy))

    def test_build_secret_key_uses_env_when_provided(self):
        self.assertEqual(
            build_secret_key(
                raw_secret_key="  super-secret-value  ",
                debug=False,
                testing=False,
            ),
            "super-secret-value",
        )

    def test_build_secret_key_uses_dev_fallback_when_debug_or_testing(self):
        fallback_debug = build_secret_key(raw_secret_key="", debug=True, testing=False)
        fallback_test = build_secret_key(raw_secret_key="", debug=False, testing=True)
        self.assertTrue(fallback_debug)
        self.assertEqual(fallback_debug, fallback_test)
        self.assertNotIn("b&acvms", fallback_debug)

    def test_build_secret_key_raises_when_missing_in_production(self):
        with self.assertRaises(ImproperlyConfigured):
            build_secret_key(raw_secret_key="", debug=False, testing=False)

    def test_build_allowed_hosts_parses_comma_separated_list(self):
        self.assertEqual(
            build_allowed_hosts(
                raw_hosts=" api.teamly.app , , localhost , 10.0.2.2 ",
                debug=False,
                testing=False,
            ),
            ["api.teamly.app", "localhost", "10.0.2.2"],
        )

    def test_build_allowed_hosts_defaults_for_dev_and_empty_for_prod(self):
        self.assertEqual(
            build_allowed_hosts(raw_hosts="", debug=True, testing=False),
            ["localhost", "127.0.0.1", "10.0.2.2", "testserver"],
        )
        self.assertEqual(
            build_allowed_hosts(raw_hosts="", debug=False, testing=True),
            ["localhost", "127.0.0.1", "10.0.2.2", "testserver"],
        )
        self.assertEqual(
            build_allowed_hosts(raw_hosts="", debug=False, testing=False),
            [],
        )

    def test_build_cache_config_selects_locmem_when_testing_or_no_broker(self):
        self.assertEqual(
            build_cache_config(broker_url="", testing=False),
            {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
        )
        self.assertEqual(
            build_cache_config(broker_url="redis://127.0.0.1:6379/0", testing=True),
            {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
        )

    def test_build_cache_config_selects_redis_and_handles_tls(self):
        plain = build_cache_config(
            broker_url=" redis://127.0.0.1:6379/0 ",
            testing=False,
        )
        self.assertEqual(
            plain,
            {
                "BACKEND": "django.core.cache.backends.redis.RedisCache",
                "LOCATION": "redis://127.0.0.1:6379/0",
            },
        )

        tls = build_cache_config(
            broker_url="rediss://default:pw@host:6379",
            testing=False,
        )
        self.assertEqual(
            tls,
            {
                "BACKEND": "django.core.cache.backends.redis.RedisCache",
                "LOCATION": "rediss://default:pw@host:6379",
                "OPTIONS": {"ssl_cert_reqs": ssl.CERT_REQUIRED},
            },
        )

        tls_with_param = build_cache_config(
            broker_url="rediss://default:pw@host:6379?ssl_cert_reqs=CERT_NONE",
            testing=False,
        )
        self.assertEqual(
            tls_with_param,
            {
                "BACKEND": "django.core.cache.backends.redis.RedisCache",
                "LOCATION": "rediss://default:pw@host:6379?ssl_cert_reqs=CERT_NONE",
            },
        )
