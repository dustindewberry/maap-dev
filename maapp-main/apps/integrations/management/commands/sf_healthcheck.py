from __future__ import annotations

import json
from django.core.management.base import BaseCommand
from apps.integrations.salesforce.client import build_salesforce_client


class Command(BaseCommand):
    help = "Checks Salesforce connectivity using JWT bearer auth and prints key org limits."

    def handle(self, *args, **options):
        sf = build_salesforce_client().connect()
        limits = sf.restful("limits")

        self.stdout.write(self.style.SUCCESS("Salesforce connection OK ✅"))

        # Print only the keys we care about most for ingestion/rate planning
        keys = [
            "DailyApiRequests",
            "DailyBulkApiBatches",
            "DailyBulkV2QueryJobs",
            "DailyStreamingApiEvents",
            "DataStorageMB",
            "FileStorageMB",
        ]
        important = {k: limits.get(k) for k in keys if k in limits}
        self.stdout.write(json.dumps(important, indent=2, default=str))
