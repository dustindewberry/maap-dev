from __future__ import annotations

from datetime import date
from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django.db import DataError, IntegrityError

from conferences.models import Conference, ConferenceSponsorship
from delegates.models import (
    ConferenceDelegate,
    Delegate,
    DelegateProfile,
    NAWInformation,
)
from companies.models import SponsorCompany

from apps.integrations.salesforce.client import build_salesforce_client
from apps.integrations.management.commands.sf_sync_bundle_updated import (
    ALLOWED_REGISTRATION_TYPES,
    SPONSORSHIP_EMAIL_FIELD_CANDIDATES,
    as_sf_bool,
    build_curated_registration_field_list,
    build_naw_payload,
    clamp_to_field_max,
    clean_location,
    chunked,
    ensure_companies_exist_from_sf,
    extract_first_url,
    get_company_type_values,
    get_event_registration_fields_set,
    get_or_create_level,
    get_sponsorship_fields_set,
    infer_level_code,
    map_sf_registration_status,
    model_field_names,
    parse_email_list,
    parse_sf_date,
    pick_best_package,
    pick_sponsorship_paid_in_full_field,
    sf_query_all,
    soql_quote,
    upgrade_company_type,
    upsert_conference_sponsorship_safe,
)

# Dinner delegates should include regular delegate-style registrations
# plus the dedicated dinner registration type.
DINNER_ALLOWED_REGISTRATION_TYPES = sorted(
    set(ALLOWED_REGISTRATION_TYPES + ["Dinner Registration"])
)

# Extra fields we want for dinner exports / fallbacks even if they are not part of the
# dynamic curated-field builder.
DINNER_OPTIONAL_REG_FIELDS = [
    "Attendee_Email__c",
    "Attendee_Mobile_Phone__c",
    "Attendee_Office_Phone__c",
    "Company_Registration_Form__c",
    "Company_Logo__c",
    "Bio_Company__c",
    "Job_Title__c",
    "Headshot__c",
    "Who_do_you_report_to__c",
    "company_revenue__c",
]

# Different orgs may expose one of these names.
NUMBER_OF_EMPLOYEES_FIELD_CANDIDATES = [
    "Number_of_Employees__c",
    "Number_Of_Employees__c",
    "Employees__c",
    "Employee_Count__c",
    "Headcount__c",
]


def pick_first_existing_field(
    fields_set: set[str], candidates: list[str]
) -> str | None:
    for candidate in candidates:
        if candidate in fields_set:
            return candidate

    normalized = {
        str(field).lower().replace("_", ""): field
        for field in fields_set
        if isinstance(field, str)
    }

    for candidate in candidates:
        key = candidate.lower().replace("_", "")
        if key in normalized:
            return normalized[key]

    return None


def fetch_dinner_event_rows(sf, scope: str) -> list[dict[str, Any]]:
    where = [
        "IsDeleted = false",
        "Dinner_Event__c = true",
    ]

    if scope == "active":
        where.append("Active_Event__c = true")
    elif scope != "all":
        raise CommandError("scope must be 'active' or 'all'")

    fields = [
        "Id",
        "Name",
        "Display_Name__c",
        "Event_Code__c",
        "Event_Start_Date__c",
        "Event_End_Date__c",
        "Display_Location__c",
        "Location__c",
        "Active_Event__c",
        "Dinner_Event__c",
        "CreatedDate",
        "LastModifiedDate",
    ]

    soql = (
        f"SELECT {', '.join(fields)} "
        f"FROM Event__c "
        f"WHERE {' AND '.join(where)} "
        f"ORDER BY Event_Start_Date__c DESC, Name ASC"
    )

    rows = sf_query_all(sf, soql)
    for row in rows:
        row.pop("attributes", None)
    return rows


def upsert_dinner_conferences(dinner_rows: list[dict[str, Any]]) -> list[str]:
    today = date.today()
    imported: list[str] = []

    conference_fields = model_field_names(Conference)
    dinner_event_type = getattr(Conference, "EVENT_TYPE_DINNER", "dinner")
    sf_source_event = getattr(Conference, "SF_SOURCE_EVENT", "event")

    for row in dinner_rows:
        sf_event_id = row.get("Id")
        if not sf_event_id:
            continue

        start_date = parse_sf_date(row.get("Event_Start_Date__c"))
        end_date = parse_sf_date(row.get("Event_End_Date__c")) or start_date

        if not start_date or not end_date:
            continue

        is_active_event = bool(row.get("Active_Event__c"))
        if end_date < today:
            status = Conference.STATUS_ARCHIVED
        else:
            status = (
                Conference.STATUS_ACTIVE if is_active_event else Conference.STATUS_DRAFT
            )

        name = (row.get("Display_Name__c") or row.get("Name") or sf_event_id).strip()
        code = (row.get("Event_Code__c") or row.get("Name") or sf_event_id).strip()
        location = clean_location(row.get("Display_Location__c")) or clean_location(
            row.get("Location__c")
        )

        defaults = {
            "name": clamp_to_field_max(Conference, "name", name) or name[:255],
            "code": clamp_to_field_max(Conference, "code", code) or code[:255],
            "start_date": start_date,
            "end_date": end_date,
            "location": clamp_to_field_max(Conference, "location", location) or "",
            "status": status,
        }

        if "event_type" in conference_fields:
            defaults["event_type"] = dinner_event_type

        if "salesforce_source_type" in conference_fields:
            defaults["salesforce_source_type"] = sf_source_event

        Conference.objects.update_or_create(
            salesforce_id=sf_event_id,
            defaults=defaults,
        )
        imported.append(sf_event_id)

    return imported


def sync_dinner_sponsorships_for_conference(
    sf, conference: Conference, values
) -> tuple[int, int]:
    sponsorship_fields_set = get_sponsorship_fields_set(sf)
    sponsorship_email_fields = [
        field
        for field in SPONSORSHIP_EMAIL_FIELD_CANDIDATES
        if field in sponsorship_fields_set
    ]
    paid_in_full_field = pick_sponsorship_paid_in_full_field(sponsorship_fields_set)

    fields = [
        "Id",
        "Name",
        "Account_Name__c",
        "Event_Name__c",
        "Package__c",
        "IsDeleted",
        "CreatedDate",
        "LastModifiedDate",
    ]
    fields.extend(sponsorship_email_fields)
    if paid_in_full_field:
        fields.append(paid_in_full_field)

    soql = (
        f"SELECT {', '.join(fields)} "
        f"FROM Sponsorship__c "
        f"WHERE IsDeleted = false "
        f"AND Account_Name__c != null "
        f"AND Event_Name__c = '{soql_quote(conference.salesforce_id)}' "
        f"ORDER BY LastModifiedDate DESC"
    )

    rows = sf_query_all(sf, soql)

    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        aid = row.get("Account_Name__c")
        if not aid:
            continue
        grouped.setdefault(aid, []).append(row)

    sponsor_account_ids = set(grouped.keys())
    companies = ensure_companies_exist_from_sf(
        sf,
        sponsor_account_ids,
        default_type_label="Sponsor",
    )

    sponsor_company_by_account: dict[str, SponsorCompany] = {}
    existing = SponsorCompany.objects.select_related("company").filter(
        company__salesforce_id__in=list(companies.keys())
    )
    for sponsor_company in existing:
        sponsor_company_by_account[sponsor_company.company.salesforce_id] = (
            sponsor_company
        )

    for account_id, company in companies.items():
        if account_id not in sponsor_company_by_account:
            sponsor_company, _ = SponsorCompany.objects.get_or_create(company=company)
            sponsor_company_by_account[account_id] = sponsor_company

        upgrade_company_type(
            company,
            seen_as_sponsor=True,
            seen_as_assembly=False,
            values=values,
        )

    changed = 0
    skipped = 0

    for account_id, sponsor_rows in grouped.items():
        sponsor_company = sponsor_company_by_account.get(account_id)
        if not sponsor_company:
            skipped += len(sponsor_rows)
            continue

        sponsor_rows_sorted = sorted(
            sponsor_rows,
            key=lambda row: row.get("LastModifiedDate") or "",
            reverse=True,
        )

        latest_sf_id = sponsor_rows_sorted[0].get("Id")
        if not latest_sf_id:
            skipped += len(sponsor_rows)
            continue

        latest_paid_in_full = (
            as_sf_bool(sponsor_rows_sorted[0].get(paid_in_full_field))
            if paid_in_full_field
            else True
        )

        packages = [
            (row.get("Package__c") or "").strip()
            for row in sponsor_rows_sorted
            if (row.get("Package__c") or "").strip()
        ]
        best_package = pick_best_package(packages)
        best_package = (
            clamp_to_field_max(
                ConferenceSponsorship,
                "sponsorship_level_name",
                best_package,
            )
            or ""
        )

        level_code = infer_level_code(best_package)
        level_obj = get_or_create_level(level_code) if level_code else None

        deduped_emails: list[str] = []
        seen_emails: set[str] = set()
        for sponsor_row in sponsor_rows_sorted:
            for email_field in sponsorship_email_fields:
                for email in parse_email_list(sponsor_row.get(email_field)):
                    if email in seen_emails:
                        continue
                    seen_emails.add(email)
                    deduped_emails.append(email)

        if deduped_emails:
            sponsor_company.host_emails = ",".join(deduped_emails)
            sponsor_company.save(update_fields=["host_emails"])

        upsert_conference_sponsorship_safe(
            conference=conference,
            sponsor_company=sponsor_company,
            latest_sf_id=latest_sf_id,
            is_paid_in_full=latest_paid_in_full,
            best_package=best_package,
            level_obj=level_obj,
        )
        changed += 1

    return changed, skipped


def sync_dinner_registrations_for_conference(
    sf, conference: Conference, values
) -> tuple[int, int]:
    reg_fields_set = get_event_registration_fields_set(sf)
    curated_fields = build_curated_registration_field_list(reg_fields_set)

    number_of_employees_field = pick_first_existing_field(
        reg_fields_set,
        NUMBER_OF_EMPLOYEES_FIELD_CANDIDATES,
    )

    reg_fields = [
        "Id",
        "Name",
        "CreatedDate",
        "Event__c",
        "Contact__c",
        "Account__c",
        "Registration_Type__c",
        "Status__c",
        "Cancelled__c",
        "SystemModstamp",
        "LastModifiedDate",
    ]

    for field in curated_fields:
        if field not in reg_fields:
            reg_fields.append(field)

    for field in DINNER_OPTIONAL_REG_FIELDS:
        if field in reg_fields_set and field not in reg_fields:
            reg_fields.append(field)

    if number_of_employees_field and number_of_employees_field not in reg_fields:
        reg_fields.append(number_of_employees_field)

    allowed_types_sql = ", ".join(
        [f"'{soql_quote(value)}'" for value in DINNER_ALLOWED_REGISTRATION_TYPES]
    )

    soql = (
        f"SELECT {', '.join(reg_fields)} "
        f"FROM Event_Registration__c "
        f"WHERE IsDeleted = false "
        f"AND Contact__c != null "
        f"AND Event__c = '{soql_quote(conference.salesforce_id)}' "
        f"AND Registration_Type__c IN ({allowed_types_sql}) "
        f"ORDER BY SystemModstamp DESC"
    )

    regs = sf_query_all(sf, soql)

    latest_by_contact: dict[str, dict[str, Any]] = {}
    for row in regs:
        contact_id = row.get("Contact__c")
        if contact_id and contact_id not in latest_by_contact:
            latest_by_contact[contact_id] = row
    regs = list(latest_by_contact.values())

    contact_ids = [row["Contact__c"] for row in regs if row.get("Contact__c")]
    if not contact_ids:
        return (0, 0)

    contacts: dict[str, dict[str, Any]] = {}
    contact_fields = [
        "Id",
        "AccountId",
        "Email",
        "FirstName",
        "LastName",
        "Title",
        "Phone",
        "MobilePhone",
        "Headshot__c",
        "LinkedIn_Profile_Link__c",
    ]
    for batch in chunked(contact_ids, 200):
        ids = ",".join([f"'{cid}'" for cid in batch])
        rows = sf_query_all(
            sf,
            f"SELECT {', '.join(contact_fields)} FROM Contact WHERE Id IN ({ids})",
        )
        for contact in rows:
            contact.pop("attributes", None)
            contacts[contact["Id"]] = contact

    employer_ids: set[str] = set()
    for row in regs:
        contact_id = row.get("Contact__c")
        contact = contacts.get(contact_id) if contact_id else None
        account_id = (contact or {}).get("AccountId") or row.get("Account__c")
        if account_id:
            employer_ids.add(account_id)

    companies = ensure_companies_exist_from_sf(
        sf,
        employer_ids,
        default_type_label="Assembly",
    )

    changed = 0
    skipped = 0

    for row in regs:
        contact_id = row.get("Contact__c")
        if not contact_id:
            skipped += 1
            continue

        contact = contacts.get(contact_id)
        if not contact:
            skipped += 1
            continue

        employer_id = contact.get("AccountId") or row.get("Account__c")
        if not employer_id:
            skipped += 1
            continue

        company = companies.get(employer_id)
        if not company:
            skipped += 1
            continue

        upgrade_company_type(
            company,
            seen_as_sponsor=False,
            seen_as_assembly=True,
            values=values,
        )

        first_name = (contact.get("FirstName") or "").strip()
        last_name = (contact.get("LastName") or "").strip() or "Unknown"

        title = (contact.get("Title") or "").strip() or (
            row.get("Job_Title__c") or ""
        ).strip()
        phone = (contact.get("MobilePhone") or "").strip() or (
            contact.get("Phone") or ""
        ).strip()
        if not phone:
            phone = (row.get("Attendee_Mobile_Phone__c") or "").strip() or (
                row.get("Attendee_Office_Phone__c") or ""
            ).strip()

        email = (
            (contact.get("Email") or "").strip()
            or (row.get("Attendee_Email__c") or "").strip()
            or None
        )

        headshot_url = (contact.get("Headshot__c") or "").strip()
        if not headshot_url:
            headshot_url = (row.get("Headshot__c") or "").strip()
        headshot_url = clamp_to_field_max(Delegate, "headshot_url", headshot_url) or ""

        first_name = clamp_to_field_max(Delegate, "first_name", first_name) or ""
        last_name = clamp_to_field_max(Delegate, "last_name", last_name) or "Unknown"
        title = clamp_to_field_max(Delegate, "title", title) or ""
        phone = clamp_to_field_max(Delegate, "phone", phone) or ""

        delegate_defaults = {
            "company": company,
            "first_name": first_name,
            "last_name": last_name,
            "email": email,
            "title": title,
            "phone": phone,
            "headshot_url": headshot_url,
            "source": Delegate.SOURCE_SF,
            "is_active": True,
        }

        try:
            delegate, _ = Delegate.objects.update_or_create(
                salesforce_id=contact_id,
                defaults=delegate_defaults,
            )
        except IntegrityError:
            delegate_defaults["email"] = None
            delegate, _ = Delegate.objects.update_or_create(
                salesforce_id=contact_id,
                defaults=delegate_defaults,
            )

        linkedin = (contact.get("LinkedIn_Profile_Link__c") or "").strip()
        if not linkedin:
            linkedin = (row.get("LinkedIn_Link__c") or "").strip()
        linkedin = extract_first_url(linkedin)
        linkedin = clamp_to_field_max(DelegateProfile, "linkedin_url", linkedin) or ""

        bio = (row.get("Personal_Bio_Long__c") or "").strip()

        profile_defaults: dict[str, Any] = {}
        if linkedin:
            profile_defaults["linkedin_url"] = linkedin
        if bio:
            profile_defaults["bio"] = bio

        if profile_defaults:
            try:
                DelegateProfile.objects.update_or_create(
                    delegate=delegate,
                    defaults=profile_defaults,
                )
            except DataError:
                profile_defaults["linkedin_url"] = (
                    profile_defaults.get("linkedin_url") or ""
                )[:200]
                DelegateProfile.objects.update_or_create(
                    delegate=delegate,
                    defaults=profile_defaults,
                )

        status_value = map_sf_registration_status(
            row.get("Status__c"),
            bool(row.get("Cancelled__c")),
        )

        ConferenceDelegate.objects.update_or_create(
            conference=conference,
            delegate=delegate,
            defaults={
                "status": status_value,
                "track": None,
            },
        )

        payload_keys = set(curated_fields) | {
            "Id",
            "Name",
            "CreatedDate",
            "Event__c",
            "Contact__c",
            "Account__c",
            "Registration_Type__c",
            "Status__c",
            "Cancelled__c",
            "SystemModstamp",
            "LastModifiedDate",
        }

        for field in DINNER_OPTIONAL_REG_FIELDS:
            if field in reg_fields_set:
                payload_keys.add(field)

        if number_of_employees_field:
            payload_keys.add(number_of_employees_field)

        reg_payload = build_naw_payload(row, keys=payload_keys)

        reg_payload["_registration_number"] = row.get("Name") or ""
        reg_payload["_registration_created_at"] = row.get("CreatedDate") or ""
        reg_payload["_registration_company_name"] = (
            row.get("Company_Registration_Form__c") or company.name or ""
        )

        if number_of_employees_field:
            reg_payload["_number_of_employees"] = (
                row.get(number_of_employees_field) or ""
            )

        reg_payload["_sf_registration_id"] = row.get("Id")
        reg_payload["_sf_event_id"] = conference.salesforce_id
        reg_payload["_sf_source_type"] = "event"
        reg_payload["_sf_event_label"] = "dinner"

        NAWInformation.objects.update_or_create(
            delegate=delegate,
            conference=conference,
            defaults={
                "source": "salesforce:event_registration",
                "payload": reg_payload,
            },
        )

        changed += 1

    return changed, skipped


class Command(BaseCommand):
    help = (
        "Sync Dinner events directly from Salesforce Event__c rows where Dinner_Event__c = true.\n"
        "Creates/updates Django Conferences (without Tracks), ConferenceSponsorships, "
        "Delegates, ConferenceDelegates, and NAWInformation payloads.\n"
        "Safe to run repeatedly (idempotent)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--scope",
            choices=["active", "all"],
            default="all",
            help="Use 'all' by default so past dinners are imported too.",
        )
        parser.add_argument(
            "--max-events",
            type=int,
            default=0,
            help="Process at most N dinners (0 = no limit).",
        )
        parser.add_argument(
            "--conference-id",
            action="append",
            default=[],
            help="SF Event__c.Id for a Dinner event.",
        )
        parser.add_argument(
            "--event-id",
            dest="conference_id",
            action="append",
            default=[],
            help="Alias for --conference-id.",
        )
        parser.add_argument("--skip-sponsorships", action="store_true")
        parser.add_argument("--skip-delegates", action="store_true")

    def handle(self, *args, **opts):
        scope: str = opts["scope"]
        max_events: int = int(opts["max_events"])
        explicit_event_ids: list[str] = opts["conference_id"] or []
        skip_sponsorships = bool(opts["skip_sponsorships"])
        skip_delegates = bool(opts["skip_delegates"])

        sf = build_salesforce_client().connect()
        values = get_company_type_values()

        self.stdout.write(f"Dinner sync starting. scope={scope}")

        dinner_rows = fetch_dinner_event_rows(sf, scope)

        if explicit_event_ids:
            wanted = set(explicit_event_ids)
            dinner_rows = [row for row in dinner_rows if row.get("Id") in wanted]

        if max_events and len(dinner_rows) > max_events:
            dinner_rows = dinner_rows[:max_events]

        self.stdout.write(
            self.style.SUCCESS(f"Discovered {len(dinner_rows)} dinner Event__c rows")
        )

        if not dinner_rows:
            return

        imported = upsert_dinner_conferences(dinner_rows)
        self.stdout.write(
            self.style.SUCCESS(f"Imported/updated {len(imported)} dinner conferences")
        )

        for index, sf_event_id in enumerate(imported, start=1):
            conference = Conference.objects.get(salesforce_id=sf_event_id)
            self.stdout.write(
                f"[{index}/{len(imported)}] Dinner Event__c {sf_event_id} name={conference.name}"
            )

            if not skip_sponsorships:
                sponsorships_changed, sponsor_rows_skipped = (
                    sync_dinner_sponsorships_for_conference(sf, conference, values)
                )
                self.stdout.write(
                    f"  sponsorships_changed={sponsorships_changed} "
                    f"sponsor_rows_skipped={sponsor_rows_skipped}"
                )

            if not skip_delegates:
                changed, skipped = sync_dinner_registrations_for_conference(
                    sf, conference, values
                )
                self.stdout.write(
                    f"  registrations_changed={changed} skipped={skipped}"
                )

        self.stdout.write(self.style.SUCCESS("Dinner sync completed ✅"))
