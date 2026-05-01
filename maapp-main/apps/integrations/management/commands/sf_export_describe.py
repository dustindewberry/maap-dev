from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError

# IMPORTANT: use a RELATIVE import so you never fight with PYTHONPATH again.
# This command module is: apps.integrations.management.commands
# ... goes to apps.integrations
from ...salesforce.client import build_salesforce_client


class Command(BaseCommand):
    help = (
        "Export Salesforce sObject describe() metadata to disk as JSON "
        "(optionally also export a fields CSV)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "sobjects",
            nargs="+",
            help="One or more Salesforce object API names (e.g. Account Contact Event__c Sponsorship__c).",
        )
        parser.add_argument(
            "--out-dir",
            default="var/salesforce_schema",
            help="Output directory (relative to project root). Default: var/salesforce_schema",
        )
        parser.add_argument(
            "--csv",
            action="store_true",
            help="Also export <Object>.fields.csv with a flattened view of fields.",
        )

    def handle(self, *args, **opts):
        out_dir = Path(opts["out_dir"])
        out_dir.mkdir(parents=True, exist_ok=True)

        sf = build_salesforce_client().connect()

        for obj_name in opts["sobjects"]:
            try:
                describe: dict[str, Any] = sf.restful(f"sobjects/{obj_name}/describe")
            except Exception as e:
                raise CommandError(f"Failed to describe {obj_name}: {e}") from e

            json_path = out_dir / f"{obj_name}.describe.json"
            json_path.write_text(
                json.dumps(describe, indent=2, ensure_ascii=False),
                encoding="utf-8",
            )
            self.stdout.write(self.style.SUCCESS(f"Wrote {json_path}"))

            if opts["csv"]:
                fields = describe.get("fields", [])
                csv_path = out_dir / f"{obj_name}.fields.csv"
                self._write_fields_csv(csv_path, fields)
                self.stdout.write(self.style.SUCCESS(f"Wrote {csv_path}"))

    def _write_fields_csv(self, path: Path, fields: list[dict[str, Any]]) -> None:
        # A sane default “flattened” set that’s useful for mapping + sync design.
        fieldnames = [
            "name",
            "label",
            "type",
            "length",
            "precision",
            "scale",
            "nillable",
            "createable",
            "updateable",
            "unique",
            "externalId",
            "defaultValue",
            "referenceTo",
            "relationshipName",
        ]

        with path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
            writer.writeheader()

            for fld in fields:
                row = dict(fld)

                # referenceTo is often a list; stringify for CSV usability.
                if isinstance(row.get("referenceTo"), list):
                    row["referenceTo"] = ",".join(row["referenceTo"])

                writer.writerow(row)
