from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError

from apps.integrations.salesforce.client import build_salesforce_client


def _is_empty_value(v: Any) -> bool:
    if v is None:
        return True
    if isinstance(v, str) and v.strip() == "":
        return True
    if isinstance(v, (list, dict)) and len(v) == 0:
        return True
    return False


class Command(BaseCommand):
    help = "Dump a Salesforce record to JSON (optionally only non-empty fields)."

    def add_arguments(self, parser):
        parser.add_argument("sobject", help="Salesforce sObject name, e.g. Account")
        parser.add_argument(
            "--id",
            dest="record_id",
            default=None,
            help="Record Id (e.g. 001...)",
        )
        parser.add_argument(
            "--where",
            dest="where",
            default=None,
            help='SOQL WHERE clause without the word WHERE, e.g. "Name = \'Perceptyx\'"',
        )
        parser.add_argument(
            "--non-empty",
            action="store_true",
            help="Keep only fields whose values are not null/empty",
        )
        parser.add_argument(
            "--out",
            dest="out_path",
            default=None,
            help="Output path for JSON (if omitted, prints to stdout)",
        )
        parser.add_argument(
            "--pick",
            choices=["first", "last_modified"],
            default="last_modified",
            help="How to pick a record when --where matches multiple rows",
        )

    def handle(self, *args, **options):
        sobject: str = options["sobject"]
        record_id: str | None = options["record_id"]
        where: str | None = options["where"]
        non_empty: bool = options["non_empty"]
        out_path: str | None = options["out_path"]
        pick: str = options["pick"]

        if not record_id and not where:
            raise CommandError("Provide either --id or --where")

        sf = build_salesforce_client().connect()

        # 1) Resolve record_id if user provided --where
        if not record_id:
            order_by = "LastModifiedDate DESC" if pick == "last_modified" else "Id ASC"
            soql_id = f"SELECT Id FROM {sobject} WHERE {where} ORDER BY {order_by} LIMIT 1"
            res = sf.query(soql_id)

            records = res.get("records", [])
            if not records:
                raise CommandError(f"No {sobject} records matched WHERE {where}")

            record_id = records[0]["Id"]

        # 2) Fetch the record with all accessible fields
        # FIELDS(ALL) is the key to getting a wide record without listing 400+ fields.
        soql = f"SELECT FIELDS(ALL) FROM {sobject} WHERE Id = '{record_id}' LIMIT 1"
        res = sf.query(soql)

        records = res.get("records", [])
        if not records:
            raise CommandError(f"Record not found: {sobject} {record_id}")

        record = dict(records[0])
        record.pop("attributes", None)  # remove SF metadata wrapper

        if non_empty:
            record = {k: v for k, v in record.items() if not _is_empty_value(v)}

        payload = {
            "sobject": sobject,
            "id": record_id,
            "non_empty": non_empty,
            "record": record,
        }

        out_json = json.dumps(payload, indent=2, ensure_ascii=False, default=str)

        if out_path:
            p = Path(out_path)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(out_json, encoding="utf-8")
            self.stdout.write(self.style.SUCCESS(f"Wrote {p}"))
        else:
            self.stdout.write(out_json)
