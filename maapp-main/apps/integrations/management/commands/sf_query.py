from __future__ import annotations

import json
from django.core.management.base import BaseCommand
from apps.integrations.salesforce.client import build_salesforce_client


class Command(BaseCommand):
    help = "Run a SOQL query and print results."

    def add_arguments(self, parser):
        # usage: python manage.py sf_query SELECT ... (collect tokens)
        parser.add_argument(
            "soql", nargs="+", help="SOQL query tokens (will be joined by spaces)"
        )
        parser.add_argument(
            "--limit", type=int, default=10, help="Max records to print"
        )

    def handle(self, *args, **options):
        soql = " ".join(options["soql"])
        sf = build_salesforce_client().connect()

        res = sf.query(soql)
        records = res.get("records", [])[: options["limit"]]

        self.stdout.write(
            self.style.SUCCESS(
                f"OK ✅ totalSize={res.get('totalSize')} shown={len(records)}"
            )
        )
        self.stdout.write(json.dumps(records, indent=2, default=str))
