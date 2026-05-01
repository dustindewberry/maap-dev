# apps/integrations/management/commands/sf_sync_companies.py
from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import transaction

from companies.models import Company, SponsorCompany
from apps.integrations.salesforce.client import build_salesforce_client


def sf_query_all(sf, soql: str) -> list[dict]:
    """
    Works with simple_salesforce (query_all) and also supports a fallback REST approach.
    """
    if hasattr(sf, "query_all"):
        res = sf.query_all(soql)
        return res.get("records", [])

    # Fallback: if your client only exposes `restful`
    res = sf.restful("query", params={"q": soql})
    records = res.get("records", [])
    while not res.get("done", True):
        next_url = res.get("nextRecordsUrl")
        if not next_url:
            break
        res = sf.restful(next_url)  # nextRecordsUrl is usually a relative URL
        records.extend(res.get("records", []))
    return records


class Command(BaseCommand):
    help = "Sync Salesforce Account -> companies.Company (+ optional SponsorCompany creation)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=None, help="Limit number of Accounts fetched.")
        parser.add_argument("--dry-run", action="store_true", help="Do not write to DB.")
        parser.add_argument(
            "--create-sponsorcompanies",
            action="store_true",
            help="Also create SponsorCompany rows for accounts that look like sponsors.",
        )

    def handle(self, *args, **options):
        limit = options["limit"]
        dry_run = options["dry_run"]
        create_sponsorcompanies = options["create_sponsorcompanies"]

        sf_client = build_salesforce_client()
        sf = sf_client.connect()

        # Minimal fields we can always rely on
        fields = ["Id", "Name"]

        # If you want to *guess* sponsors from Account flags (optional):
        # (These were found by your earlier 'contains sponsor' output.)
        sponsor_hint_fields = [
            "Upcoming_Sponsorship_Count__c",
            "Current_Sponsored_Event__c",
        ]

        if create_sponsorcompanies:
            fields.extend(sponsor_hint_fields)

        soql = f"SELECT {', '.join(fields)} FROM Account WHERE IsDeleted = false"
        if limit:
            soql += f" LIMIT {limit}"

        records = sf_query_all(sf, soql)
        self.stdout.write(f"Fetched {len(records)} Account records from Salesforce")

        sf_ids = [r["Id"] for r in records if r.get("Id")]
        existing = Company.objects.in_bulk(sf_ids, field_name="salesforce_id")

        to_create: list[Company] = []
        to_update: list[Company] = []

        # Track “sponsor-like” accounts if requested
        sponsor_sf_ids: set[str] = set()

        for r in records:
            sfid = r.get("Id")
            if not sfid:
                continue

            name = (r.get("Name") or "").strip()

            if create_sponsorcompanies:
                upcoming = r.get("Upcoming_Sponsorship_Count__c") or 0
                current_event = r.get("Current_Sponsored_Event__c")
                if (isinstance(upcoming, (int, float)) and upcoming > 0) or bool(current_event):
                    sponsor_sf_ids.add(sfid)

            obj = existing.get(sfid)
            if obj is None:
                # NOTE: if Company.company_type is required/choices in your project,
                # set a safe default here.
                to_create.append(
                    Company(
                        salesforce_id=sfid,
                        name=name,
                        company_type="unknown",  # <-- adjust to your actual allowed values
                    )
                )
            else:
                changed = False
                if name and obj.name != name:
                    obj.name = name
                    changed = True
                # If you later map company_type from SF, update it here too.
                if changed:
                    to_update.append(obj)

        self.stdout.write(f"Would create {len(to_create)} Company rows")
        self.stdout.write(f"Would update {len(to_update)} Company rows")

        if dry_run:
            self.stdout.write(self.style.WARNING("Dry run: no DB writes performed."))
            return

        with transaction.atomic():
            if to_create:
                Company.objects.bulk_create(to_create, ignore_conflicts=True)
            if to_update:
                Company.objects.bulk_update(to_update, ["name"])

            if create_sponsorcompanies and sponsor_sf_ids:
                companies = Company.objects.filter(salesforce_id__in=sponsor_sf_ids).only("id")
                existing_sponsor_ids = set(
                    SponsorCompany.objects.filter(company__salesforce_id__in=sponsor_sf_ids)
                    .values_list("company__salesforce_id", flat=True)
                )
                missing = [c for c in companies if c.salesforce_id not in existing_sponsor_ids]
                SponsorCompany.objects.bulk_create([SponsorCompany(company=c) for c in missing])

                self.stdout.write(f"Created {len(missing)} SponsorCompany rows")

        self.stdout.write(self.style.SUCCESS("sf_sync_companies completed"))
