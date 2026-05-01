from __future__ import annotations

import json
from django.core.management.base import BaseCommand
from apps.integrations.salesforce.client import build_salesforce_client


class Command(BaseCommand):
    help = "Describe a Salesforce sObject. Supports filtering + compact output."

    def add_arguments(self, parser):
        parser.add_argument(
            "sobject", help="e.g. Account, Contact, Campaign, Custom__c"
        )

        parser.add_argument(
            "--fields-only",
            action="store_true",
            help="Output only the fields section (not full describe payload).",
        )
        parser.add_argument(
            "--names-only",
            action="store_true",
            help="Print field names only (one per line). Great for grep/terminal.",
        )
        parser.add_argument(
            "--contains",
            default="",
            help="Case-insensitive substring filter applied to field name and label.",
        )
        parser.add_argument(
            "--custom-only",
            action="store_true",
            help="Show only custom fields (ending in __c).",
        )
        parser.add_argument(
            "--out",
            default="",
            help="Write JSON output to a file instead of printing to terminal.",
        )

    def handle(self, *args, **options):
        sobject = options["sobject"]
        contains = (options["contains"] or "").lower()
        fields_only = options["fields_only"]
        names_only = options["names_only"]
        custom_only = options["custom_only"]
        out_path = options["out"]

        sf = build_salesforce_client().connect()

        obj = getattr(sf, sobject)
        desc = obj.describe()

        if not fields_only and not names_only and not contains and not custom_only:
            # full describe output
            payload = desc
        else:
            fields = desc.get("fields", [])

            if custom_only:
                fields = [f for f in fields if str(f.get("name", "")).endswith("__c")]

            if contains:

                def matches(f):
                    name = str(f.get("name", "")).lower()
                    label = str(f.get("label", "")).lower()
                    return contains in name or contains in label

                fields = [f for f in fields if matches(f)]

            if names_only:
                for f in fields:
                    self.stdout.write(f.get("name", ""))
                return

            # compact field payload
            payload = [
                {
                    "name": f.get("name"),
                    "label": f.get("label"),
                    "type": f.get("type"),
                    "filterable": f.get("filterable"),
                    "sortable": f.get("sortable"),
                    "nillable": f.get("nillable"),
                    "length": f.get("length"),
                }
                for f in fields
            ]

        text = json.dumps(payload, indent=2, default=str)

        if out_path:
            with open(out_path, "w", encoding="utf-8") as fp:
                fp.write(text)
            self.stdout.write(self.style.SUCCESS(f"Wrote output to {out_path} ✅"))
        else:
            self.stdout.write(text)
