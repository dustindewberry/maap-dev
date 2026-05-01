from __future__ import annotations

from django.core.management.base import BaseCommand
from apps.integrations.salesforce.client import build_salesforce_client


class Command(BaseCommand):
    help = "List available Salesforce sObjects."

    def add_arguments(self, parser):
        parser.add_argument(
            "--contains", default="", help="Filter by substring (case-insensitive)"
        )

    def handle(self, *args, **options):
        contains = options["contains"].lower()
        sf = build_salesforce_client().connect()

        desc = sf.describe()
        names = sorted([o["name"] for o in desc.get("sobjects", [])])

        if contains:
            names = [n for n in names if contains in n.lower()]

        for n in names:
            self.stdout.write(n)
