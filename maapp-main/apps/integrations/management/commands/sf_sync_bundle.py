from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import Any, Iterable, Optional

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError

from apps.integrations.salesforce.client import build_salesforce_client
from companies.models import Company, SponsorCompany
from conferences.models import (
    Conference,
    Track,
    ConferenceSponsorship,
    SponsorshipLevel,
)
from delegates.models import Delegate, ConferenceDelegate, DelegateProfile


# ----------------------------
# Generic helpers
# ----------------------------


def clamp_to_max_length(model, field_name: str, value: str | None) -> str | None:
    if not value:
        return value
    field = model._meta.get_field(field_name)
    max_len = getattr(field, "max_length", None)
    if max_len and len(value) > max_len:
        return value[:max_len]
    return value


def sf_query_all(sf, soql: str) -> list[dict[str, Any]]:
    """simple-salesforce query_all() handles pagination with queryMore."""
    return (sf.query_all(soql) or {}).get("records", [])


def chunked(seq: list[str], size: int) -> Iterable[list[str]]:
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


def parse_sf_date(value: Any) -> Optional[date]:
    """Handles Salesforce Date strings like '2026-05-19'."""
    if not value:
        return None
    if isinstance(value, date):
        return value
    s = str(value)
    return date.fromisoformat(s[:10])


def clean_location(v: Any) -> str:
    s = (v or "").strip()
    if not s:
        return ""
    # your org sometimes stores ',' or ', ,' etc
    if re.fullmatch(r"[,\s]+", s):
        return ""
    return s


def choice_value_for_label(model, field_name: str, label: str) -> str:
    """
    Return stored DB value for a choices field label (case-insensitive).
    Works whether choices use ('assembly','Assembly') or ('Assembly','Assembly').
    """
    f = model._meta.get_field(field_name)
    choices = list(getattr(f, "choices", []) or [])
    if not choices:
        # Not a choices field; best effort
        return label
    want = label.strip().lower()

    # match by label first
    for value, lbl in choices:
        if str(lbl).strip().lower() == want:
            return value
    # match by stored value too
    for value, lbl in choices:
        if str(value).strip().lower() == want:
            return value

    raise CommandError(
        f"Could not map label '{label}' to a value for {model.__name__}.{field_name}"
    )


def coerce_status_choice(model, field_name: str, value: str) -> str:
    """
    Try to map arbitrary incoming strings to your model choices.
    If choices exist: match by label or stored value, else return a normalized string.
    """
    f = model._meta.get_field(field_name)
    choices = list(getattr(f, "choices", []) or [])
    if not choices:
        return value

    want = (value or "").strip().lower()
    if not want:
        # default to first choice value
        return choices[0][0]

    for v, lbl in choices:
        if str(lbl).strip().lower() == want:
            return v
    for v, lbl in choices:
        if str(v).strip().lower() == want:
            return v

    # common cases
    for v, lbl in choices:
        if "attend" in want and "attend" in str(lbl).lower():
            return v
        if "cancel" in want and "cancel" in str(lbl).lower():
            return v

    # fallback: keep existing default choice
    return choices[0][0]


def model_field_names(model) -> set[str]:
    return {f.name for f in model._meta.fields}


def map_sf_registration_status(sf_status: str | None, cancelled: bool) -> str:
    """
    Map Salesforce Event_Registration__c.Status__c + Cancelled__c
    into ConferenceDelegate.STATUS_* values.
    """
    if cancelled:
        return ConferenceDelegate.STATUS_CANCELLED

    s = (sf_status or "").strip().lower()
    if not s:
        return ConferenceDelegate.STATUS_CONFIRMED

    if "cancel" in s:
        return ConferenceDelegate.STATUS_CANCELLED
    if "invite" in s:
        return ConferenceDelegate.STATUS_INVITED
    if "attended" in s:
        return ConferenceDelegate.STATUS_ATTENDED
    if "attending" in s or "attend" in s:
        # "Attending" means they're confirmed to attend (pre-event)
        return ConferenceDelegate.STATUS_CONFIRMED
    if "confirm" in s:
        return ConferenceDelegate.STATUS_CONFIRMED

    return ConferenceDelegate.STATUS_CONFIRMED


# ----------------------------
# Company type logic (Assembly/Sponsor/Both)
# ----------------------------


@dataclass(frozen=True)
class CompanyTypeValues:
    assembly: str
    sponsor: str
    both: str


def get_company_type_values() -> CompanyTypeValues:
    return CompanyTypeValues(
        assembly=choice_value_for_label(Company, "company_type", "Assembly"),
        sponsor=choice_value_for_label(Company, "company_type", "Sponsor"),
        both=choice_value_for_label(Company, "company_type", "Both"),
    )


def upgrade_company_type(
    company: Company,
    *,
    seen_as_sponsor: bool,
    seen_as_assembly: bool,
    values: CompanyTypeValues,
) -> None:
    """
    Combine roles across events without creating duplicates.
    """
    desired = company.company_type
    if seen_as_sponsor and seen_as_assembly:
        desired = values.both
    elif seen_as_sponsor:
        # sponsor unless already assembly -> both
        if company.company_type == values.assembly:
            desired = values.both
        else:
            desired = values.sponsor
    elif seen_as_assembly:
        # assembly unless already sponsor -> both
        if company.company_type == values.sponsor:
            desired = values.both
        else:
            desired = values.assembly

    if desired != company.company_type:
        company.company_type = desired
        company.save(update_fields=["company_type"])


# ----------------------------
# Sponsorship level mapping
# ----------------------------


def infer_level_code(text: str | None) -> str | None:
    if not text:
        return None
    t = text.lower()
    if "gold" in t:
        return "gold"
    if "silver" in t:
        return "silver"
    if "bronze" in t:
        return "bronze"
    return None


def get_or_create_level(code: str) -> SponsorshipLevel:
    # Your model says higher = better, so Gold should have higher priority
    priority_map = {"gold": 3, "silver": 2, "bronze": 1}
    obj, _ = SponsorshipLevel.objects.get_or_create(
        code=code,
        defaults={"name": code.capitalize(), "priority": priority_map.get(code, 0)},
    )
    return obj


# ----------------------------
# Describe caches (avoid repeated describe calls)
# ----------------------------

_REG_DESC: dict[str, Any] | None = None


def get_event_registration_fields(sf) -> set[str]:
    global _REG_DESC
    if _REG_DESC is None:
        _REG_DESC = sf.Event_Registration__c.describe()
    return {f.get("name") for f in (_REG_DESC.get("fields") or [])}


def pick_registration_track_field(sf) -> str | None:
    """
    Find a Track lookup field on Event_Registration__c if it exists in your org.
    We prefer common names, then fall back to scanning for referenceTo Track__c.
    """
    global _REG_DESC
    if _REG_DESC is None:
        _REG_DESC = sf.Event_Registration__c.describe()

    fields = _REG_DESC.get("fields") or []
    by_name = {f.get("name"): f for f in fields if f.get("name")}

    # common candidates first
    for cand in [
        "Track__c",
        "Primary_Track__c",
        "Track_of_Interest__c",
        "Primary_Track_of_Interest__c",
    ]:
        if cand in by_name:
            f = by_name[cand]
            if f.get("type") == "reference" and "Track__c" in (
                f.get("referenceTo") or []
            ):
                return cand

    # fallback: any reference -> Track__c
    for f in fields:
        if f.get("type") == "reference" and "Track__c" in (f.get("referenceTo") or []):
            return f.get("name")

    return None


# ----------------------------
# Main sync functions
# ----------------------------


def sync_events(sf, *, scope: str) -> dict[str, str | None]:
    """
    Imports Events into Conference and returns mapping:
      { event_id: event_track_id_or_None }
    """
    fields = [
        "Id",
        "Name",  # code like DETEU3
        "Display_Name__c",
        "Event_Start_Date__c",
        "Event_End_Date__c",
        "Active_Event__c",
        "Display_Location__c",
        "Location__c",
        "Track__c",  # IMPORTANT: some events only have a single track via lookup
        "LastModifiedDate",
    ]

    where = ["IsDeleted = false"]
    if scope == "active":
        where.append("Active_Event__c = true")
    elif scope == "all":
        pass
    else:
        raise CommandError("scope must be 'active' or 'all'")

    soql = (
        f"SELECT {', '.join(fields)} "
        f"FROM Event__c "
        f"WHERE {' AND '.join(where)} "
        f"ORDER BY LastModifiedDate DESC"
    )

    rows = sf_query_all(sf, soql)

    today = date.today()
    event_track_map: dict[str, str | None] = {}

    for r in rows:
        sf_id = r.get("Id")
        if not sf_id:
            continue

        code = (r.get("Name") or "").strip()
        name = (r.get("Display_Name__c") or code).strip() or code

        start_date = parse_sf_date(r.get("Event_Start_Date__c"))
        end_date = parse_sf_date(r.get("Event_End_Date__c")) or start_date

        if not start_date or not end_date:
            # Conference requires start_date/end_date
            continue

        is_active = bool(r.get("Active_Event__c"))
        if end_date < today:
            status = Conference.STATUS_ARCHIVED
        else:
            status = (
                Conference.STATUS_ACTIVE if is_active else Conference.STATUS_ARCHIVED
            )

        location = clean_location(r.get("Display_Location__c")) or clean_location(
            r.get("Location__c")
        )

        Conference.objects.update_or_create(
            salesforce_id=sf_id,
            defaults={
                "code": code,
                "name": name,
                "start_date": start_date,
                "end_date": end_date,
                "location": location,
                "status": status,
                # timezone: keep default "UTC" until you have a real SF field
            },
        )

        event_track_map[sf_id] = r.get("Track__c") or None

    return event_track_map


def sync_tracks_for_event(sf, event_id: str, event_track_id: str | None) -> int:
    """
    Sync Track__c for one event.

    Supports BOTH patterns:
      A) Track__c.Event__c = event_id  (multiple tracks)
      B) Event__c.Track__c = a47...    (single track lookup)

    Returns number of Track rows upserted.
    """
    conf = Conference.objects.get(salesforce_id=event_id)
    track_has_sf_id = "salesforce_id" in model_field_names(Track)

    # Pattern A: child tracks
    track_fields = ["Id", "Name", "Event__c", "CreatedDate"]
    soql = (
        f"SELECT {', '.join(track_fields)} "
        f"FROM Track__c "
        f"WHERE IsDeleted = false AND Event__c = '{event_id}' "
        f"ORDER BY CreatedDate ASC"
    )
    rows = sf_query_all(sf, soql)
    rows.sort(
        key=lambda x: (
            x.get("CreatedDate") or "",
            x.get("Name") or "",
            x.get("Id") or "",
        )
    )

    upserted = 0
    if rows:
        for idx, r in enumerate(rows):
            name = (r.get("Name") or "").strip() or f"Track {idx + 1}"
            sf_track_id = r.get("Id")

            if track_has_sf_id and sf_track_id:
                Track.objects.update_or_create(
                    salesforce_id=sf_track_id,
                    defaults={"conference": conf, "name": name, "order": idx},
                )
            else:
                Track.objects.update_or_create(
                    conference=conf,
                    name=name,
                    defaults={"order": idx},
                )
            upserted += 1

        return upserted

    # Pattern B: single track lookup on Event__c
    if not event_track_id:
        return 0

    trows = sf_query_all(
        sf, f"SELECT Id, Name FROM Track__c WHERE Id = '{event_track_id}' LIMIT 1"
    )
    if not trows:
        return 0

    t = trows[0]
    name = (t.get("Name") or "").strip() or "Track"

    if track_has_sf_id:
        Track.objects.update_or_create(
            salesforce_id=event_track_id,
            defaults={"conference": conf, "name": name, "order": 0},
        )
    else:
        Track.objects.update_or_create(
            conference=conf,
            name=name,
            defaults={"order": 0},
        )

    return 1


def ensure_companies_exist_from_sf(
    sf, account_ids: set[str], *, default_type_label: str, values: CompanyTypeValues
) -> dict[str, Company]:
    """
    Given a set of SF Account IDs, ensure we have Company rows for them.
    Creates missing companies by fetching Id+Name from Salesforce.
    """
    if not account_ids:
        return {}

    companies = Company.objects.in_bulk(account_ids, field_name="salesforce_id")
    missing = [aid for aid in account_ids if aid not in companies]

    if missing:
        default_type = choice_value_for_label(
            Company, "company_type", default_type_label
        )
        for batch in chunked(missing, 200):
            ids = ",".join([f"'{x}'" for x in batch])
            rows = sf_query_all(sf, f"SELECT Id, Name FROM Account WHERE Id IN ({ids})")
            for r in rows:
                aid = r.get("Id")
                nm = (r.get("Name") or "").strip()
                if not aid:
                    continue
                obj, _ = Company.objects.get_or_create(
                    salesforce_id=aid,
                    defaults={"name": nm or aid, "company_type": default_type},
                )
                companies[aid] = obj

    return companies


def sync_sponsorships_for_event(
    sf, event_id: str, *, values: CompanyTypeValues
) -> tuple[int, int]:
    """
    Sponsorship__c -> ConferenceSponsorship for one event.
    Field names confirmed in your org: Account_Name__c, Event_Name__c, Package__c.
    Returns (created_or_updated_count, skipped_count)
    """
    conf = Conference.objects.get(salesforce_id=event_id)

    fields = [
        "Id",
        "Account_Name__c",
        "Event_Name__c",
        "Package__c",
        "IsDeleted",
        "LastModifiedDate",
    ]
    soql = (
        f"SELECT {', '.join(fields)} "
        f"FROM Sponsorship__c "
        f"WHERE Account_Name__c != null AND Event_Name__c = '{event_id}' "
        f"ORDER BY LastModifiedDate DESC"
    )
    rows = sf_query_all(sf, soql)

    sponsor_account_ids = {
        r.get("Account_Name__c") for r in rows if r.get("Account_Name__c")
    }
    companies = ensure_companies_exist_from_sf(
        sf, sponsor_account_ids, default_type_label="Sponsor", values=values
    )

    # ensure SponsorCompany rows exist
    sponsor_companies = SponsorCompany.objects.select_related("company").filter(
        company__salesforce_id__in=list(companies.keys())
    )
    sponsor_company_by_account: dict[str, SponsorCompany] = {
        sc.company.salesforce_id: sc for sc in sponsor_companies
    }

    for aid, comp in companies.items():
        if aid not in sponsor_company_by_account:
            sc, _ = SponsorCompany.objects.get_or_create(company=comp)
            sponsor_company_by_account[aid] = sc

        upgrade_company_type(
            comp, seen_as_sponsor=True, seen_as_assembly=False, values=values
        )

    changed = 0
    skipped = 0

    for r in rows:
        sf_id = r.get("Id")
        sponsor_aid = r.get("Account_Name__c")
        if not sf_id or not sponsor_aid:
            skipped += 1
            continue

        sponsor_company = sponsor_company_by_account.get(sponsor_aid)
        if not sponsor_company:
            skipped += 1
            continue

        pkg = (r.get("Package__c") or "").strip()
        level_code = infer_level_code(pkg)
        level_obj = get_or_create_level(level_code) if level_code else None

        status = (
            ConferenceSponsorship.STATUS_CANCELLED
            if bool(r.get("IsDeleted"))
            else ConferenceSponsorship.STATUS_ACTIVE
        )

        defaults = {
            "conference": conf,
            "sponsor_company": sponsor_company,
            "sponsorship_level_name": pkg,
            "sponsorship_level": level_obj,
            "status": status,
        }

        try:
            ConferenceSponsorship.objects.update_or_create(
                salesforce_id=sf_id,
                defaults=defaults,
            )
            changed += 1
        except IntegrityError:
            # SF can sometimes have duplicate sponsorship rows for same (conference, sponsor_company)
            obj = ConferenceSponsorship.objects.get(
                conference=conf, sponsor_company=sponsor_company
            )
            obj.salesforce_id = sf_id
            obj.sponsorship_level_name = pkg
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
            changed += 1

    return changed, skipped


def sync_registrations_for_event(
    sf, event_id: str, *, values: CompanyTypeValues
) -> tuple[int, int]:
    """
    Event_Registration__c + Contact -> Delegate + ConferenceDelegate for one event.

    Field names confirmed in your org:
      - Event__c
      - Contact__c
      - Account__c
      - Status__c
      - Cancelled__c

    Also imports:
      - DelegateProfile.bio from Personal_Bio_Long__c (if exists)
      - DelegateProfile.linkedin_url from Contact.LinkedIn_Profile_Link__c or registration LinkedIn_Link__c
    """
    conf = Conference.objects.get(salesforce_id=event_id)

    # Describe once to safely include optional fields
    reg_desc = sf.Event_Registration__c.describe()
    reg_fields_set = {f.get("name") for f in (reg_desc.get("fields") or [])}

    reg_fields = [
        "Id",
        "Event__c",
        "Contact__c",
        "Account__c",
        "Status__c",
        "Cancelled__c",
        "SystemModstamp",
        "LastModifiedDate",
        "IsDeleted",
    ]

    # Optional fields (exist in your sample org)
    for opt in [
        "Personal_Bio_Long__c",
        "LinkedIn_Link__c",
        "Job_Title__c",
        "Attendee_Mobile_Phone__c",
        "Attendee_Office_Phone__c",
        "Attendee_Email__c",
    ]:
        if opt in reg_fields_set:
            reg_fields.append(opt)

    # Try to find a Track lookup field on registrations (optional)
    reg_track_field = None
    # common candidates
    candidates = [
        "Track__c",
        "Primary_Track__c",
        "Track_of_Interest__c",
        "Primary_Track_of_Interest__c",
    ]
    by_name = {
        f.get("name"): f for f in (reg_desc.get("fields") or []) if f.get("name")
    }
    for cand in candidates:
        f = by_name.get(cand)
        if (
            f
            and f.get("type") == "reference"
            and "Track__c" in (f.get("referenceTo") or [])
        ):
            reg_track_field = cand
            break
    if not reg_track_field:
        # fallback: any reference -> Track__c
        for f in reg_desc.get("fields") or []:
            if f.get("type") == "reference" and "Track__c" in (
                f.get("referenceTo") or []
            ):
                reg_track_field = f.get("name")
                break
    if reg_track_field and reg_track_field not in reg_fields:
        reg_fields.append(reg_track_field)

    soql = (
        f"SELECT {', '.join(reg_fields)} "
        f"FROM Event_Registration__c "
        f"WHERE IsDeleted = false AND Event__c = '{event_id}' AND Contact__c != null "
        f"ORDER BY SystemModstamp DESC"
    )
    regs = sf_query_all(sf, soql)

    # Deduplicate within the run: keep the latest registration per Contact__c
    latest_by_contact: dict[str, dict[str, Any]] = {}
    for r in regs:
        cid = r.get("Contact__c")
        if cid and cid not in latest_by_contact:
            latest_by_contact[cid] = r
    regs = list(latest_by_contact.values())

    contact_ids = [r["Contact__c"] for r in regs if r.get("Contact__c")]
    if not contact_ids:
        return (0, 0)

    # Fetch Contacts in batches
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
        ids = ",".join([f"'{x}'" for x in batch])
        rows = sf_query_all(
            sf, f"SELECT {', '.join(contact_fields)} FROM Contact WHERE Id IN ({ids})"
        )
        for c in rows:
            c.pop("attributes", None)
            contacts[c["Id"]] = c

    # Determine employer account ids (prefer Contact.AccountId, fallback to registration Account__c)
    employer_ids: set[str] = set()
    for r in regs:
        cid = r.get("Contact__c")
        c = contacts.get(cid) if cid else None
        acc_id = (c or {}).get("AccountId") or r.get("Account__c")
        if acc_id:
            employer_ids.add(acc_id)

    companies = ensure_companies_exist_from_sf(
        sf, employer_ids, default_type_label="Assembly", values=values
    )

    # Default track if exactly one exists for the conference
    conf_tracks = list(
        Track.objects.filter(conference=conf).order_by("order", "name")[:2]
    )
    default_track = conf_tracks[0] if len(conf_tracks) == 1 else None
    track_has_sf_id = "salesforce_id" in {f.name for f in Track._meta.fields}

    created_or_updated = 0
    skipped = 0

    for r in regs:
        cid = r.get("Contact__c")
        if not cid:
            skipped += 1
            continue

        c = contacts.get(cid)
        if not c:
            skipped += 1
            continue

        employer_id = c.get("AccountId") or r.get("Account__c")
        if not employer_id:
            skipped += 1
            continue
        company = companies.get(employer_id)
        if not company:
            skipped += 1
            continue

        upgrade_company_type(
            company, seen_as_sponsor=False, seen_as_assembly=True, values=values
        )

        # Delegate fields (REQUIRED by your model)
        first_name = (c.get("FirstName") or "").strip()
        last_name = (c.get("LastName") or "").strip() or "Unknown"

        # Title: prefer Contact.Title, fallback to registration Job_Title__c if present
        title = (c.get("Title") or "").strip()
        if not title and "Job_Title__c" in r:
            title = (r.get("Job_Title__c") or "").strip()

        # Phone: prefer Contact.MobilePhone, fallback to Contact.Phone, then registration phones
        phone = (c.get("MobilePhone") or "").strip() or (c.get("Phone") or "").strip()
        if not phone:
            phone = (r.get("Attendee_Mobile_Phone__c") or "").strip() or (
                r.get("Attendee_Office_Phone__c") or ""
            ).strip()

        # Email: prefer Contact.Email, fallback to registration Attendee_Email__c
        email = (
            (c.get("Email") or "").strip()
            or (r.get("Attendee_Email__c") or "").strip()
            or None
        )
        headshot_url = (c.get("Headshot__c") or "").strip()
        headshot_url = clamp_to_max_length(Delegate, "headshot_url", headshot_url) or ""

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

        # Upsert Delegate (email can conflict across contacts)
        try:
            delegate, _ = Delegate.objects.update_or_create(
                salesforce_id=cid,
                defaults=delegate_defaults,
            )
        except IntegrityError:
            delegate_defaults["email"] = None
            delegate, _ = Delegate.objects.update_or_create(
                salesforce_id=cid,
                defaults=delegate_defaults,
            )

        # DelegateProfile
        linkedin = (c.get("LinkedIn_Profile_Link__c") or "").strip() or (
            r.get("LinkedIn_Link__c") or ""
        ).strip()
        bio = (r.get("Personal_Bio_Long__c") or "").strip()

        linkedin = clamp_to_max_length(DelegateProfile, "linkedin_url", linkedin)

        profile_defaults: dict[str, Any] = {}
        if linkedin:
            profile_defaults["linkedin_url"] = linkedin
        if bio:
            profile_defaults["bio"] = bio

        if profile_defaults:
            DelegateProfile.objects.update_or_create(
                delegate=delegate, defaults=profile_defaults
            )

        # ConferenceDelegate status
        sf_status = r.get("Status__c")
        cancelled = bool(r.get("Cancelled__c"))
        status_value = map_sf_registration_status(sf_status, cancelled)

        # Track mapping (only if registration has track lookup AND Track model has salesforce_id)
        track_obj = None
        if reg_track_field and track_has_sf_id:
            sf_track_id = r.get(reg_track_field)
            if sf_track_id:
                track_obj = Track.objects.filter(
                    conference=conf, salesforce_id=sf_track_id
                ).first()
        if not track_obj:
            track_obj = default_track

        cd_defaults: dict[str, Any] = {"status": status_value}
        if track_obj:
            cd_defaults["track"] = track_obj

        ConferenceDelegate.objects.update_or_create(
            conference=conf,
            delegate=delegate,
            defaults=cd_defaults,
        )
        created_or_updated += 1

    return created_or_updated, skipped


# ----------------------------
# Command
# ----------------------------


class Command(BaseCommand):
    help = (
        "Bundle sync: Events -> Tracks -> Sponsorships -> Registrations.\n"
        "Safe to run repeatedly (idempotent). Recommended for bootstrap + periodic refresh."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--scope",
            choices=["active", "all"],
            default="active",
            help="Which events to import: active (recommended) or all.",
        )
        parser.add_argument(
            "--max-events",
            type=int,
            default=0,
            help="Safety limit: process at most N events (0 = no limit).",
        )
        parser.add_argument(
            "--event-id",
            action="append",
            default=[],
            help="Process only this Event__c.Id (can be repeated).",
        )
        parser.add_argument("--skip-tracks", action="store_true")
        parser.add_argument("--skip-sponsorships", action="store_true")
        parser.add_argument("--skip-delegates", action="store_true")

    def handle(self, *args, **opts):
        scope: str = opts["scope"]
        max_events: int = int(opts["max_events"])
        explicit_event_ids: list[str] = opts["event_id"] or []
        skip_tracks = bool(opts["skip_tracks"])
        skip_sponsorships = bool(
            opts["skip-sponsorships"]
            if "skip-sponsorships" in opts
            else opts["skip_sponsorships"]
        )
        skip_delegates = bool(opts["skip_delegates"])

        sf = build_salesforce_client().connect()
        values = get_company_type_values()

        self.stdout.write(f"Bundle sync starting. scope={scope}")

        # 1) Sync events (Conferences) + capture event->track lookup
        event_track_map = sync_events(sf, scope=scope)
        event_ids = list(event_track_map.keys())

        # If user specified event ids, filter
        if explicit_event_ids:
            wanted = set(explicit_event_ids)
            event_ids = [eid for eid in event_ids if eid in wanted]

        if max_events and len(event_ids) > max_events:
            event_ids = event_ids[:max_events]

        self.stdout.write(
            self.style.SUCCESS(
                f"Imported/updated {len(event_ids)} events into Conference"
            )
        )

        # 2) Per-event sync: tracks, sponsorships, delegates
        for i, event_id in enumerate(event_ids, start=1):
            self.stdout.write(f"[{i}/{len(event_ids)}] Event {event_id}")

            if not Conference.objects.filter(salesforce_id=event_id).exists():
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping event {event_id}: Conference not found locally"
                    )
                )
                continue

            if not skip_tracks:
                track_count = sync_tracks_for_event(
                    sf, event_id, event_track_map.get(event_id)
                )
                self.stdout.write(f"  tracks_upserted={track_count}")

            if not skip_sponsorships:
                changed, skipped = sync_sponsorships_for_event(
                    sf, event_id, values=values
                )
                self.stdout.write(f"  sponsorships_changed={changed} skipped={skipped}")

            if not skip_delegates:
                changed, skipped = sync_registrations_for_event(
                    sf, event_id, values=values
                )
                self.stdout.write(
                    f"  registrations_changed={changed} skipped={skipped}"
                )

        self.stdout.write(self.style.SUCCESS("Bundle sync completed ✅"))
