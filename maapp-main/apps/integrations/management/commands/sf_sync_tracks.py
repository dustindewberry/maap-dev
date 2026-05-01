# apps/integrations/management/commands/sf_sync_tracks.py
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from django.core.management.base import BaseCommand
from django.db import transaction

from conferences.models import Conference, Track
from apps.integrations.salesforce.client import build_salesforce_client


@dataclass
class SyncStats:
    scanned: int = 0
    created: int = 0
    updated: int = 0
    skipped_missing_conference: int = 0
    skipped_missing_event_ref: int = 0


class Command(BaseCommand):
    help = "Sync Salesforce Track__c into Django Track (FK -> Conference)"

    def add_arguments(self, parser):
        parser.add_argument(
            "--event-id",
            dest="event_id",
            help="Salesforce Event__c.Id to sync tracks for a single event",
        )
        parser.add_argument(
            "--limit",
            type=int,
            default=5000,
            help="Max Track__c records to fetch (safety limit).",
        )

    def handle(self, *args, **options):
        event_id: str | None = options.get("event_id")
        limit: int = int(options["limit"])

        sf = build_salesforce_client().connect()

        where = "WHERE IsDeleted = false"
        if event_id:
            # IMPORTANT: event_id is a Salesforce Id string, so quote it in SOQL
            where += f" AND Event__c = '{event_id}'"

        # We sort by CreatedDate to get a stable ordering, then apply that as Track.order.
        soql = f"""
            SELECT Id, Name, Event__c, CreatedDate, LastModifiedDate
            FROM Track__c
            {where}
            ORDER BY CreatedDate ASC
            LIMIT {limit}
        """.strip()

        # Your client likely exposes something like query_all() or query().
        # If your method name differs, adapt here.
        result: dict[str, Any] = sf.query_all(soql)
        records: list[dict[str, Any]] = result.get("records", [])

        stats = SyncStats(scanned=len(records))

        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for r in records:
            ev = r.get("Event__c")
            if not ev:
                stats.skipped_missing_event_ref += 1
                continue
            grouped[ev].append(r)

        # Write in DB with small per-event transactions
        for ev_id, rows in grouped.items():
            try:
                conference = Conference.objects.get(salesforce_id=ev_id)
            except Conference.DoesNotExist:
                stats.skipped_missing_conference += len(rows)
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping {len(rows)} tracks: no Conference with salesforce_id={ev_id}"
                    )
                )
                continue

            # Deterministic order within this conference
            rows.sort(
                key=lambda x: (x.get("CreatedDate") or "", x.get("Name") or "", x["Id"])
            )

            with transaction.atomic():
                for idx, r in enumerate(rows):
                    name = r.get("Name") or f"Track {r['Id']}"
                    sf_track_id = r["Id"]

                    obj, created = Track.objects.update_or_create(
                        salesforce_id=sf_track_id,
                        defaults={
                            "conference": conference,
                            "name": name,
                            "order": idx,
                        },
                    )
                    if created:
                        stats.created += 1
                    else:
                        stats.updated += 1

        self.stdout.write(self.style.SUCCESS("sf_sync_tracks done"))
        self.stdout.write(
            f"Scanned={stats.scanned} Created={stats.created} Updated={stats.updated} "
            f"Skipped(missing conference)={stats.skipped_missing_conference} "
            f"Skipped(missing Event__c)={stats.skipped_missing_event_ref}"
        )
