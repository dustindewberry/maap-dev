from __future__ import annotations

import re
from datetime import date
from typing import Any, Optional

from django.core.management.base import BaseCommand
from django.db import transaction

from conferences.models import Conference

# IMPORTANT:
# Use the SAME import path style that your working sf_healthcheck.py uses.
# If sf_healthcheck.py imports build_salesforce_client from apps.integrations..., copy that.
from apps.integrations.salesforce.client import build_salesforce_client


def parse_sf_date(value: Any) -> Optional[date]:
    """
    Salesforce Date fields usually come as 'YYYY-MM-DD' strings.
    """
    if not value:
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        # defensive: keep first 10 chars in case it ever includes time
        return date.fromisoformat(value[:10])
    raise TypeError(f"Unsupported date value type: {type(value)} value={value!r}")


def clean_location(value: Any) -> str:
    """
    Your sample shows Display_Location__c and Location__c as ',' which is junk.
    Treat commas/spaces-only as empty.
    """
    s = (value or "").strip()
    if not s:
        return ""
    if re.fullmatch(r"[,\s]+", s):
        return ""
    return s


class Command(BaseCommand):
    help = "Sync conferences (Event__c) from Salesforce into conferences.Conference"

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=200)
        parser.add_argument(
            "--where",
            type=str,
            default="",
            help="Optional SOQL WHERE clause (without the word WHERE). Example: \"Id = 'a43...'\"",
        )
        parser.add_argument("--active-only", action="store_true")
        parser.add_argument("--dry-run", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        limit: int = options["limit"]
        where: str = (options["where"] or "").strip()
        active_only: bool = options["active_only"]
        dry_run: bool = options["dry_run"]

        sf = build_salesforce_client().connect()

        fields = [
            "Id",
            "Name",  # short code like DETEU3
            "Display_Name__c",  # full name
            "Event_Start_Date__c",
            "Event_End_Date__c",
            "Active_Event__c",
            "Display_Location__c",
            "Location__c",
            "LastModifiedDate",
            "SystemModstamp",
        ]

        filters = []
        if active_only:
            filters.append("Active_Event__c = true")
        if where:
            filters.append(f"({where})")

        soql = f"SELECT {', '.join(fields)} FROM Event__c"
        if filters:
            soql += " WHERE " + " AND ".join(filters)
        soql += " ORDER BY LastModifiedDate DESC"
        soql += f" LIMIT {limit}"

        self.stdout.write(f"SOQL: {soql}")

        res = sf.query_all(soql)
        records = res.get("records", [])

        created = 0
        updated = 0
        skipped = 0

        today = date.today()

        for row in records:
            sf_id = row.get("Id")
            sf_code = row.get("Name")  # e.g. DETEU3
            sf_display = row.get("Display_Name__c")

            start_date = parse_sf_date(row.get("Event_Start_Date__c"))
            end_date = parse_sf_date(row.get("Event_End_Date__c"))

            if not sf_id or not sf_code or not start_date or not end_date:
                skipped += 1
                self.stderr.write(
                    f"SKIP: missing required fields Id/Name/start/end for row Id={sf_id}"
                )
                continue

            location = clean_location(row.get("Display_Location__c")) or clean_location(
                row.get("Location__c")
            )

            # status mapping
            is_active = bool(row.get("Active_Event__c"))
            if end_date < today:
                status = Conference.STATUS_ARCHIVED
            else:
                status = (
                    Conference.STATUS_ACTIVE
                    if is_active
                    else Conference.STATUS_ARCHIVED
                )

            defaults = {
                "code": sf_code,
                "name": (sf_display or sf_code).strip(),
                "start_date": start_date,
                "end_date": end_date,
                "location": location,
                # timezone remains model default unless you add an SF field later
                "status": status,
            }

            if dry_run:
                self.stdout.write(f"DRY RUN upsert {sf_id} -> {defaults}")
                continue

            obj, was_created = Conference.objects.update_or_create(
                salesforce_id=sf_id,
                defaults=defaults,
            )
            if was_created:
                created += 1
            else:
                updated += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Done. created={created} updated={updated} skipped={skipped} total={len(records)}"
            )
        )

        if dry_run:
            # rollback everything for dry-run safety
            transaction.set_rollback(True)
