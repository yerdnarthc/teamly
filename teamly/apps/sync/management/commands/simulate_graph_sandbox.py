import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.sync.demo_sandbox import (
    SANDBOX_ACTIONS,
    SandboxMutationError,
    get_sandbox_status_for_user,
    mutate_sandbox_for_user,
)
from apps.sync.services import sync_teams_for_user

CLI_ACTIONS = ("status",) + SANDBOX_ACTIONS


class Command(BaseCommand):
    help = "Inspect or mutate a user's offline Microsoft Graph v1.0 Education sandbox."

    def add_arguments(self, parser):
        parser.add_argument(
            "--user",
            required=True,
            help="Username of the student owning the sandbox state.",
        )
        parser.add_argument(
            "--action",
            choices=CLI_ACTIONS,
            default="status",
            help="Sandbox action to run (default: status).",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=None,
            help="Optional deterministic RNG seed for randomized professor actions.",
        )
        parser.add_argument(
            "--sync",
            action="store_true",
            help="Run sync_teams_for_user(user) immediately after the action.",
        )

    def handle(self, *args, **options):
        if not getattr(settings, "TEAMS_DEMO_FALLBACK", False):
            raise CommandError(
                "Offline Graph sandbox is disabled (TEAMS_DEMO_FALLBACK=False)."
            )

        User = get_user_model()
        username = options["user"]
        user = User.objects.filter(username=username).first()
        if user is None:
            raise CommandError(f"User '{username}' was not found.")

        action = options["action"]
        if action == "status":
            payload = {"sandbox": get_sandbox_status_for_user(user)}
        else:
            try:
                payload = mutate_sandbox_for_user(
                    user,
                    action=action,
                    seed=options["seed"],
                )
            except SandboxMutationError as exc:
                raise CommandError(exc.message) from exc

        if options["sync"]:
            payload["sync_report"] = sync_teams_for_user(user)

        self.stdout.write(json.dumps(payload, indent=2))
