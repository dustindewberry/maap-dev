from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from apps.integrations.salesforce.client import build_salesforce_client
from companies.models import Company, SponsorCompany
from conferences.models import Conference, ConferenceSponsorship, SponsorshipLevel


# ----------------------------
# Helpers
# ----------------------------


def sf_query_all(sf, soql: str) -> list[dict[str, Any]]:
    if hasattr(sf, "query_all"):
        return (sf.query_all(soql) or {}).get("records", [])
    # fallback (rare in your setup)
    res = sf.query(soql)
    records = res.get("records", [])
    while not res.get("done", True):
        nxt = res.get("nextRecordsUrl")
        if not nxt:
            break
        if hasattr(sf, "query_more"):
            res = sf.query_more(nxt, identifier_is_url=True)
        else:
            res = sf.restful(nxt)
        records.extend(res.get("records", []))
    return records


def chunked(seq: list[str], size: int) -> Iterable[list[str]]:
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


def choice_value_for_label(model, field_name: str, label: str) -> str:
    f = model._meta.get_field(field_name)
    for value, lbl in f.choices:
        if str(lbl).strip().lower() == label.strip().lower():
            return value
    raise CommandError(
        f"Could not find choice label '{label}' for {model.__name__}.{field_name}"
    )


def infer_level_code(level_text: str | None) -> str | None:
    if not level_text:
        return None
    t = level_text.lower()
    if "gold" in t:
        return "gold"
    if "silver" in t:
        return "silver"
    if "bronze" in t:
        return "bronze"
    return None


def get_or_create_level(code: str) -> SponsorshipLevel:
    # Your comment says: higher = better
    priority_map = {"gold": 3, "silver": 2, "bronze": 1}
    name = code.capitalize()
    obj, _ = SponsorshipLevel.objects.get_or_create(
        code=code,
        defaults={"name": name, "priority": priority_map.get(code, 0)},
    )
    return obj


def is_cancelled_value(v: Any) -> bool:
    if v is None:
        return False
    if isinstance(v, bool):
        return v
    s = str(v).strip().lower()
    return "cancel" in s or s in {"inactive", "void", "voided"}


@dataclass(frozen=True)
class FieldPick:
    sponsor_account_field: str
    event_field: str
    package_field: str | None
    status_field: str | None
    cancelled_field: str | None


def pick_sponsorship_fields(desc: dict[str, Any]) -> FieldPick:
    """
    Auto-detect the key fields on Sponsorship__c:
      - sponsor lookup -> Account
      - event lookup   -> Event__c
      - package/level  -> (text/picklist)
      - status/cancel  -> optional fields
    """
    fields = desc.get("fields") or []
    by_name = {f["name"]: f for f in fields if "name" in f}

    def is_ref_to(field_name: str, target: str) -> bool:
        f = by_name.get(field_name)
        if not f:
            return False
        if f.get("type") != "reference":
            return False
        ref_to = f.get("referenceTo") or []
        return target in ref_to

    def first_existing_ref(preferred: list[str], target: str) -> str | None:
        for n in preferred:
            if is_ref_to(n, target):
                return n
        # fallback: any reference field pointing to target
        for f in fields:
            if f.get("type") == "reference" and target in (f.get("referenceTo") or []):
                return f["name"]
        return None

    sponsor_field = first_existing_ref(
        [
            "Account_Name__c",
            "Account__c",
            "Sponsor_Account__c",
            "Sponsor__c",
            "Company__c",
        ],
        "Account",
    )
    if not sponsor_field:
        raise CommandError(
            "Could not find Sponsorship__c lookup field referencing Account."
        )

    event_field = first_existing_ref(
        ["Event_Name__c", "Event__c", "Conference__c", "Assembly__c"],
        "Event__c",
    )
    if not event_field:
        raise CommandError(
            "Could not find Sponsorship__c lookup field referencing Event__c."
        )

    # Package/level is optional; prefer common names
    package_field = None
    for n in [
        "Package__c",
        "Sponsorship_Package__c",
        "Sponsorship_Level__c",
        "Level__c",
        "Tier__c",
    ]:
        if n in by_name:
            package_field = n
            break

    # Status/cancel fields are optional
    status_field = None
    for n in ["Status__c", "Sponsorship_Status__c"]:
        if n in by_name:
            status_field = n
            break

    cancelled_field = None
    for n in ["Cancelled__c", "IsCancelled__c", "Canceled__c", "IsCanceled__c"]:
        if n in by_name:
            cancelled_field = n
            break

    return FieldPick(
        sponsor_account_field=sponsor_field,
        event_field=event_field,
        package_field=package_field,
        status_field=status_field,
        cancelled_field=cancelled_field,
    )


# ----------------------------
# Command
# ----------------------------


class Command(BaseCommand):
    help = "Sync Salesforce Sponsorship__c into Django ConferenceSponsorship"

    def add_arguments(self, parser):
        parser.add_argument(
            "--event-id",
            default="",
            help="Optional Event__c.Id to sync a single event’s sponsorships",
        )
        parser.add_argument("--limit", type=int, default=5000, help="Safety limit")
        parser.add_argument(
            "--since",
            default="",
            help="Optional SystemModstamp lower bound (e.g. 2026-01-01T00:00:00Z)",
        )
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument(
            "--create-missing-companies",
            action="store_true",
            help="If sponsor Account is missing locally, fetch its Name from SF and create Company.",
        )

    def handle(self, *args, **opts):
        event_id = (opts["event_id"] or "").strip()
        since = (opts["since"] or "").strip()
        limit = int(opts["limit"])
        dry_run = bool(opts["dry_run"])
        create_missing_companies = bool(opts["create_missing_companies"])

        sf = build_salesforce_client().connect()

        # 1) Detect fields on Sponsorship__c (no hardcoding)
        desc = sf.Sponsorship__c.describe()
        picks = pick_sponsorship_fields(desc)

        self.stdout.write(
            f"Detected fields: sponsor={picks.sponsor_account_field} event={picks.event_field} "
            f"package={picks.package_field} status={picks.status_field} cancelled={picks.cancelled_field}"
        )

        select_fields = [
            "Id",
            picks.sponsor_account_field,
            picks.event_field,
            "SystemModstamp",
            "LastModifiedDate",
            "IsDeleted",
        ]
        if picks.package_field:
            select_fields.append(picks.package_field)
        if picks.status_field:
            select_fields.append(picks.status_field)
        if picks.cancelled_field:
            select_fields.append(picks.cancelled_field)

        where = [
            f"{picks.sponsor_account_field} != null",
            f"{picks.event_field} != null",
        ]
        if event_id:
            where.append(f"{picks.event_field} = '{event_id}'")
        if since:
            # SystemModstamp is usually a good incremental cursor
            where.append(f"SystemModstamp >= {since}")

        soql = (
            f"SELECT {', '.join(select_fields)} "
            f"FROM Sponsorship__c "
            f"WHERE {' AND '.join(where)} "
            f"ORDER BY LastModifiedDate DESC "
            f"LIMIT {limit}"
        )

        rows = sf_query_all(sf, soql)
        self.stdout.write(f"Fetched {len(rows)} Sponsorship__c rows")

        if not rows:
            return

        sponsor_account_ids = {
            r.get(picks.sponsor_account_field)
            for r in rows
            if r.get(picks.sponsor_account_field)
        }
        event_ids = {r.get(picks.event_field) for r in rows if r.get(picks.event_field)}

        # 2) Load referenced Conferences (must exist because start_date/end_date required)
        conferences = Conference.objects.in_bulk(event_ids, field_name="salesforce_id")

        # 3) Load referenced Companies
        companies = Company.objects.in_bulk(
            sponsor_account_ids, field_name="salesforce_id"
        )

        missing_company_ids = sorted(
            [aid for aid in sponsor_account_ids if aid not in companies]
        )
        if missing_company_ids:
            self.stdout.write(
                self.style.WARNING(
                    f"{len(missing_company_ids)} sponsor Accounts missing in local DB"
                )
            )

            if create_missing_companies:
                sponsor_value = choice_value_for_label(
                    Company, "company_type", "Sponsor"
                )
                # fetch names from SF in batches
                for batch in chunked(missing_company_ids, 100):
                    ids = ",".join([f"'{x}'" for x in batch])
                    acc_rows = sf_query_all(
                        sf, f"SELECT Id, Name FROM Account WHERE Id IN ({ids})"
                    )
                    for a in acc_rows:
                        cid = a["Id"]
                        nm = (a.get("Name") or "").strip()
                        if not nm:
                            continue
                        obj, _ = Company.objects.get_or_create(
                            salesforce_id=cid,
                            defaults={"name": nm, "company_type": sponsor_value},
                        )
                        companies[cid] = obj

        # 4) Ensure SponsorCompany rows exist for sponsor companies we have
        sponsor_company_by_company_sf: dict[str, SponsorCompany] = {}
        existing_scs = SponsorCompany.objects.select_related("company").filter(
            company__salesforce_id__in=list(companies.keys())
        )
        for sc in existing_scs:
            sponsor_company_by_company_sf[sc.company.salesforce_id] = sc

        to_create_sc = []
        for sf_company_id, comp in companies.items():
            if sf_company_id not in sponsor_company_by_company_sf:
                to_create_sc.append(SponsorCompany(company=comp))

        if to_create_sc and not dry_run:
            SponsorCompany.objects.bulk_create(to_create_sc, ignore_conflicts=True)

        # refresh map after bulk_create
        existing_scs = SponsorCompany.objects.select_related("company").filter(
            company__salesforce_id__in=list(companies.keys())
        )
        for sc in existing_scs:
            sponsor_company_by_company_sf[sc.company.salesforce_id] = sc

        # 5) Upsert ConferenceSponsorship rows
        created = 0
        updated = 0
        skipped_missing_conference = 0
        skipped_missing_company = 0
        integrity_merged = 0

        for r in rows:
            sf_id = r.get("Id")
            sponsor_acc_id = r.get(picks.sponsor_account_field)
            ev_id = r.get(picks.event_field)

            if not sf_id or not sponsor_acc_id or not ev_id:
                continue

            conference = conferences.get(ev_id)
            if not conference:
                skipped_missing_conference += 1
                continue

            company = companies.get(sponsor_acc_id)
            if not company:
                skipped_missing_company += 1
                continue

            sponsor_company = sponsor_company_by_company_sf.get(sponsor_acc_id)
            if not sponsor_company:
                # should not happen if company exists and bulk_create worked, but keep safe
                if dry_run:
                    continue
                sponsor_company, _ = SponsorCompany.objects.get_or_create(
                    company=company
                )
                sponsor_company_by_company_sf[sponsor_acc_id] = sponsor_company

            package = r.get(picks.package_field) if picks.package_field else None
            sponsorship_level_name = (package or "").strip()

            level_code = infer_level_code(sponsorship_level_name)
            level_obj = get_or_create_level(level_code) if level_code else None

            cancelled = bool(r.get("IsDeleted"))
            if picks.cancelled_field and is_cancelled_value(
                r.get(picks.cancelled_field)
            ):
                cancelled = True
            if picks.status_field and is_cancelled_value(r.get(picks.status_field)):
                cancelled = True

            status = (
                ConferenceSponsorship.STATUS_CANCELLED
                if cancelled
                else ConferenceSponsorship.STATUS_ACTIVE
            )

            defaults = {
                "conference": conference,
                "sponsor_company": sponsor_company,
                "sponsorship_level_name": sponsorship_level_name,
                "sponsorship_level": level_obj,
                "status": status,
            }

            if dry_run:
                continue

            try:
                obj, was_created = ConferenceSponsorship.objects.update_or_create(
                    salesforce_id=sf_id,
                    defaults=defaults,
                )
            except IntegrityError:
                # Handles rare case where SF has multiple Sponsorship__c rows for same (conference, sponsor_company).
                obj = ConferenceSponsorship.objects.get(
                    conference=conference, sponsor_company=sponsor_company
                )
                obj.salesforce_id = sf_id
                obj.sponsorship_level_name = sponsorship_level_name
                obj.sponsorship_level = level_obj
                obj.status = status
                obj.save(
                    update_fields=[
                        "salesforce_id",
                        "sponsorship_level_name",
                        "sponsorship_level",
                        "status",
                    ]
                )
                was_created = False
                integrity_merged += 1

            if was_created:
                created += 1
            else:
                updated += 1

        self.stdout.write(self.style.SUCCESS("sf_sync_sponsorships done"))
        self.stdout.write(
            f"created={created} updated={updated} merged_by_unique_pair={integrity_merged} "
            f"skipped_missing_conference={skipped_missing_conference} skipped_missing_company={skipped_missing_company}"
        )
