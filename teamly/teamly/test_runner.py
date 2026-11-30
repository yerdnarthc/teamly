from django.conf import settings
from django.db.utils import OperationalError
from django.test.runner import DiscoverRunner


class PostgresPoolerSafeTestRunner(DiscoverRunner):
    """
    Falls back to DROP DATABASE ... WITH (FORCE) when tearing down a Postgres
    test database behind a session pooler (e.g. Supabase Supavisor) that keeps
    Django's recently closed backend connection idle in its pool.
    """

    def teardown_databases(self, old_config, **kwargs):
        try:
            super().teardown_databases(old_config, **kwargs)
        except OperationalError as exc:
            if "is being accessed by other users" not in str(exc) or self.keepdb:
                raise
            for connection, old_name, destroy in old_config:
                if not destroy or connection.vendor != "postgresql":
                    continue
                test_db_name = connection.settings_dict["NAME"]
                connection.close()
                with connection.creation._nodb_cursor() as cursor:
                    cursor.execute(
                        f"DROP DATABASE IF EXISTS {connection.ops.quote_name(test_db_name)} WITH (FORCE)"
                    )
                if old_name is not None:
                    settings.DATABASES[connection.alias]["NAME"] = old_name
                    connection.settings_dict["NAME"] = old_name
