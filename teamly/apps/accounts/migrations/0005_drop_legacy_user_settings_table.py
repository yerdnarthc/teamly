# Generated manually for ADR-0006 legacy table retirement (#88 / #90)

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_microsoftaccount_oauth_tokens"),
    ]

    operations = [
        migrations.RunSQL(
            sql="DROP TABLE IF EXISTS user_settings;",
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]
