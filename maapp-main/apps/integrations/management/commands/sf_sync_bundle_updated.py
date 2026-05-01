from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import Any, Iterable, Optional

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, DataError, transaction

from apps.integrations.salesforce.client import build_salesforce_client
from companies.models import Company, SponsorCompany
from conferences.models import (
    Conference,
    Track,
    ConferenceSponsorship,
    ConferenceSponsorshipTrack,
    SponsorshipLevel,
)
from delegates.models import (
    Delegate,
    DelegateProfile,
    ConferenceDelegate,
    NAWInformation,
)

from apps.integrations.services.form_assembly_questions import (
    sync_priority_questions_for_conference,
)

_EVENT_REG_FIELDS_SET: set[str] | None = None
_SPONSORSHIP_FIELDS_SET: set[str] | None = None


def get_event_registration_fields_set(sf) -> set[str]:
    global _EVENT_REG_FIELDS_SET
    if _EVENT_REG_FIELDS_SET is None:
        desc = sf.Event_Registration__c.describe()
        _EVENT_REG_FIELDS_SET = {
            f.get("name") for f in (desc.get("fields") or []) if f.get("name")
        }
    return _EVENT_REG_FIELDS_SET


def get_sponsorship_fields_set(sf) -> set[str]:
    global _SPONSORSHIP_FIELDS_SET
    if _SPONSORSHIP_FIELDS_SET is None:
        desc = sf.Sponsorship__c.describe()
        _SPONSORSHIP_FIELDS_SET = {
            f.get("name") for f in (desc.get("fields") or []) if f.get("name")
        }
    return _SPONSORSHIP_FIELDS_SET


SPONSORSHIP_EMAIL_FIELD_CANDIDATES = [
    "Decision_Maker_Email_Address1__c",
    "Decision_Maker_Email_Address2__c",
    "Decision_Maker_Email_Address3__c",
    "Marketing_Contact_Email_Address1__c",
    "Marketing_Contact_Email_Address2__c",
    "Marketing_Contact_Email_Address3__c",
    "Invoicing_Contact_Email_Address1__c",
]

SPONSORSHIP_PAID_IN_FULL_FIELD_CANDIDATES = [
    "Paid_in_Full__c",
    "Paid_In_Full__c",
]


PRIORITY_RE = re.compile(r"^Priority_\d+__c$")
NAW_SURVEY_RE = re.compile(r"^NAW_Survey_\d+__c$")
LONG_RE = re.compile(r"_Long__c$")


def pick_sponsorship_paid_in_full_field(fields_set: set[str]) -> str | None:
    for candidate in SPONSORSHIP_PAID_IN_FULL_FIELD_CANDIDATES:
        if candidate in fields_set:
            return candidate
    normalized = {
        field.lower().replace("_", ""): field
        for field in fields_set
        if isinstance(field, str)
    }
    return normalized.get("paidinfullc")


def as_sf_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        return value.strip().lower() in {"true", "1", "yes", "y"}
    return False


CURATED_REG_BASE_FIELDS = [
    # meta
    "RecordTypeId",
    "Registration_Type__c",
    "Status__c",
    "Cancelled__c",
    "SystemModstamp",
    "LastModifiedDate",
    # delegate / sponsor-facing high-signal
    "Who_do_you_report_to__c",  # ✅ add (missing from earlier base list)
    "Delegate_Total_Budget__c",  # ✅ keep
    "Total_Budget__c",  # ✅ add fallback
    "company_revenue__c",  # ✅ keep
    # content
    "Job_Title__c",
    "LinkedIn_Link__c",
    "Headshot__c",
    "Company_Logo__c",
    "Bio_Company__c",
    "Personal_Bio_Long__c",
    # grade / tier (useful for filtering and sponsor view)
    "Grade__c",
    "Gold_or_Above__c",
]

# Only these registration types are eligible for Delegate/ConferenceDelegate sync.
ALLOWED_REGISTRATION_TYPES = [
    "Non-Payment",
    "Paid ($950)",
    "Paid ($1,200)",
    "Paid ($1,950)",
    "Delegate Keynote",
    "Complementary Delegate",
    "Paid ($500)",
    "Europe Paid (£750)",
    "Non-Payment Europe",
]


def build_curated_registration_field_list(reg_fields_set: set[str]) -> list[str]:
    # include base fields that exist in your org
    out = [f for f in CURATED_REG_BASE_FIELDS if f in reg_fields_set]

    # include patterns (automatically picks up Priority_1__c.. etc and *_Long__c fields)
    pattern_fields = [
        f
        for f in reg_fields_set
        if PRIORITY_RE.match(f) or NAW_SURVEY_RE.match(f) or LONG_RE.search(f)
    ]

    # stable order for diff/debugging
    out.extend(sorted(set(pattern_fields)))

    # de-dup while preserving order
    seen = set()
    uniq = []
    for f in out:
        if f not in seen:
            uniq.append(f)
            seen.add(f)
    return uniq


def build_naw_payload(reg_row: dict[str, Any], *, keys: set[str]) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    for k in keys:
        if k not in reg_row:
            continue
        v = reg_row.get(k)
        if v is None:
            continue
        if isinstance(v, str) and not v.strip():
            continue
        payload[k] = v

    # normalize linkedin field if present
    if "LinkedIn_Link__c" in payload:
        payload["LinkedIn_Link__c"] = extract_first_url(
            str(payload["LinkedIn_Link__c"])
        )

    return payload


# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------


def sf_query_all(sf, soql: str) -> list[dict[str, Any]]:
    """simple-salesforce query_all() handles pagination."""
    return (sf.query_all(soql) or {}).get("records", [])


def soql_quote(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def chunked(seq: list[str], size: int) -> Iterable[list[str]]:
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


def parse_email_list(value: Any) -> list[str]:
    if not value:
        return []
    tokens = re.split(r"[;,\\s]+", str(value).strip())
    valid: list[str] = []
    for token in tokens:
        email = token.strip().lower()
        if not email or "@" not in email:
            continue
        valid.append(email)
    return valid


def parse_sf_date(value: Any) -> Optional[date]:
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
    if re.fullmatch(r"[,\s]+", s):
        return ""
    return s


def model_field_names(model) -> set[str]:
    return {f.name for f in model._meta.fields}


def clamp_to_field_max(model, field_name: str, value: str | None) -> str | None:
    if value is None:
        return None
    value = str(value)
    field = model._meta.get_field(field_name)
    max_len = getattr(field, "max_length", None)
    if max_len and len(value) > max_len:
        return value[:max_len]
    return value


def extract_first_url(s: str) -> str:
    """
    Handles cases where SF stores HTML like <a href="...">.
    Returns original string if no URL found.
    """
    s = (s or "").strip()
    if not s:
        return ""
    m = re.search(r'href="([^"]+)"', s)
    if m:
        return m.group(1).strip()
    return s


def choice_value_for_label(model, field_name: str, label: str) -> str:
    f = model._meta.get_field(field_name)
    choices = list(getattr(f, "choices", []) or [])
    if not choices:
        return label
    want = label.strip().lower()
    for value, lbl in choices:
        if str(lbl).strip().lower() == want:
            return value
    for value, lbl in choices:
        if str(value).strip().lower() == want:
            return value
    raise CommandError(
        f"Could not map label '{label}' to value for {model.__name__}.{field_name}"
    )


# ------------------------------------------------------------
# Company type logic
# ------------------------------------------------------------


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
    desired = company.company_type
    if seen_as_sponsor and seen_as_assembly:
        desired = values.both
    elif seen_as_sponsor:
        desired = (
            values.both if company.company_type == values.assembly else values.sponsor
        )
    elif seen_as_assembly:
        desired = (
            values.both if company.company_type == values.sponsor else values.assembly
        )

    if desired != company.company_type:
        company.company_type = desired
        company.save(update_fields=["company_type"])


def ensure_companies_exist_from_sf(
    sf, account_ids: set[str], *, default_type_label: str
) -> dict[str, Company]:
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


# ------------------------------------------------------------
# Sponsorship level mapping
# ------------------------------------------------------------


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
    priority_map = {"gold": 3, "silver": 2, "bronze": 1}
    obj, _ = SponsorshipLevel.objects.get_or_create(
        code=code,
        defaults={"name": code.capitalize(), "priority": priority_map.get(code, 0)},
    )
    return obj


def pick_best_package(packages: list[str]) -> str:
    """
    If a sponsor has multiple track-level packages inside the conference,
    we store the "best" one (gold > silver > bronze) as ConferenceSponsorship.sponsorship_level_name.
    """
    if not packages:
        return ""
    scored = []
    for p in packages:
        code = infer_level_code(p)
        score = {"gold": 3, "silver": 2, "bronze": 1}.get(code or "", 0)
        scored.append((score, p))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return scored[0][1] or ""


# ------------------------------------------------------------
# Status mapping
# ------------------------------------------------------------


def map_sf_registration_status(sf_status: str | None, cancelled: bool) -> str:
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
    if "attend" in s:
        return ConferenceDelegate.STATUS_CONFIRMED
    if "confirm" in s:
        return ConferenceDelegate.STATUS_CONFIRMED

    return ConferenceDelegate.STATUS_CONFIRMED


# ------------------------------------------------------------
# Core: discover conferences = SF Track__c containers
# ------------------------------------------------------------


def fetch_container_track_ids(sf, scope: str) -> set[str]:
    """
    We discover conference containers by looking at Event__c rows (tracks)
    and collecting their Track__c (container) IDs.
    """
    where = ["IsDeleted = false", "Track__c != null"]
    if scope == "active":
        where.append("Active_Event__c = true")
    elif scope != "all":
        raise CommandError("scope must be 'active' or 'all'")

    soql = "SELECT Id, Track__c " "FROM Event__c " f"WHERE {' AND '.join(where)}"
    rows = sf_query_all(sf, soql)
    return {r.get("Track__c") for r in rows if r.get("Track__c")}


def fetch_tracks_containers(sf, container_ids: list[str]) -> dict[str, dict[str, Any]]:
    """
    Fetch Track__c records (containers) so we can build Conferences.
    """
    out: dict[str, dict[str, Any]] = {}
    for batch in chunked(container_ids, 200):
        ids = ",".join([f"'{x}'" for x in batch])
        rows = sf_query_all(
            sf,
            f"SELECT Id, Name FROM Track__c WHERE IsDeleted = false AND Id IN ({ids})",
        )
        for r in rows:
            r.pop("attributes", None)
            if r.get("Id"):
                out[r["Id"]] = r
    return out


def fetch_child_events_for_containers(
    sf, container_ids: list[str]
) -> dict[str, list[dict[str, Any]]]:
    """
    Fetch Event__c rows grouped by Track__c (container).
    These Event__c are your Django Track rows.
    """
    out: dict[str, list[dict[str, Any]]] = {cid: [] for cid in container_ids}

    fields = [
        "Id",
        "Name",
        "Display_Name__c",
        "Track__c",
        "Active_Event__c",
        "Event_Start_Date__c",
        "Event_End_Date__c",
        "Display_Location__c",
        "Location__c",
        "CreatedDate",
        "LastModifiedDate",
    ]

    for batch in chunked(container_ids, 100):  # keep query size sane
        ids = ",".join([f"'{x}'" for x in batch])
        soql = (
            f"SELECT {', '.join(fields)} "
            f"FROM Event__c "
            f"WHERE IsDeleted = false AND Track__c IN ({ids})"
        )
        rows = sf_query_all(sf, soql)
        for r in rows:
            cid = r.get("Track__c")
            if cid in out:
                out[cid].append(r)

    return out


def upsert_conferences_from_containers(
    containers: dict[str, dict[str, Any]],
    child_events_by_container: dict[str, list[dict[str, Any]]],
) -> list[str]:
    """
    Creates/updates Django Conference rows:
      Conference.salesforce_id = Track__c.Id
    start/end dates are computed from child Event__c rows.
    """
    today = date.today()
    imported: list[str] = []

    for container_id, tr in containers.items():
        name = (tr.get("Name") or "").strip()
        if not name:
            name = container_id

        # compute dates from child events
        children = child_events_by_container.get(container_id, [])
        starts = [parse_sf_date(c.get("Event_Start_Date__c")) for c in children]
        ends = [parse_sf_date(c.get("Event_End_Date__c")) for c in children]
        starts = [d for d in starts if d]
        ends = [d for d in ends if d]

        start_date = min(starts) if starts else None
        end_date = max(ends) if ends else start_date

        if not start_date or not end_date:
            # Conference requires start_date/end_date; skip containers with no dates
            continue

        any_active = any(bool(c.get("Active_Event__c")) for c in children)

        if end_date < today:
            status = Conference.STATUS_ARCHIVED
        else:
            status = Conference.STATUS_ACTIVE if any_active else Conference.STATUS_DRAFT

        # pick a reasonable location from child events
        location = ""
        for c in children:
            location = clean_location(c.get("Display_Location__c")) or clean_location(
                c.get("Location__c")
            )
            if location:
                break

        # code: use container name if it fits
        code = name
        code = clamp_to_field_max(Conference, "code", code) or ""

        Conference.objects.update_or_create(
            salesforce_id=container_id,
            defaults={
                "name": clamp_to_field_max(Conference, "name", name) or name[:255],
                "code": code,
                "start_date": start_date,
                "end_date": end_date,
                "location": clamp_to_field_max(Conference, "location", location) or "",
                "status": status,
            },
        )

        imported.append(container_id)

    return imported


def upsert_django_tracks_for_conference(
    container_id: str,
    container_name: str,
    children: list[dict[str, Any]],
) -> int:
    """
    Create Django Track rows from SF Event__c rows:
      Track.salesforce_id (recommended) = Event__c.Id
      Track.name = Event__c.Name (e.g. HCT33)
      Track.order derived from container_name split by '/'
    """
    conference = Conference.objects.get(salesforce_id=container_id)
    has_track_salesforce_id = "salesforce_id" in model_field_names(Track)

    # Determine ordering from container name like "HCT33/PAY29/PET21/Healthcare_AI_11"
    tokens = [t.strip() for t in (container_name or "").split("/") if t.strip()]
    order_map = {tok: i for i, tok in enumerate(tokens)}

    # stable sort children
    def sort_key(r: dict[str, Any]) -> tuple[int, str, str]:
        nm = (r.get("Name") or "").strip()
        return (order_map.get(nm, 10_000), nm, (r.get("Id") or ""))

    children_sorted = sorted(children, key=sort_key)

    upserted = 0
    for idx, ev in enumerate(children_sorted):
        ev_id = ev.get("Id")
        ev_name = (ev.get("Name") or "").strip()
        ev_display_name = (ev.get("Display_Name__c") or "").strip()
        if not ev_name:
            continue

        if has_track_salesforce_id and ev_id:
            Track.objects.update_or_create(
                salesforce_id=ev_id,
                defaults={
                    "conference": conference,
                    "name": clamp_to_field_max(Track, "name", ev_name) or ev_name[:255],
                    "display_name": (
                        clamp_to_field_max(Track, "display_name", ev_display_name)
                        or ev_display_name[:255]
                    ),
                    "order": idx,
                },
            )
        else:
            # fallback if you didn't add Track.salesforce_id:
            Track.objects.update_or_create(
                conference=conference,
                name=clamp_to_field_max(Track, "name", ev_name) or ev_name[:255],
                defaults={
                    "display_name": (
                        clamp_to_field_max(Track, "display_name", ev_display_name)
                        or ev_display_name[:255]
                    ),
                    "order": idx,
                },
            )
        upserted += 1

    return upserted


def build_eventid_to_track_map(conference: Conference) -> dict[str, Track]:
    """
    Requires Track.salesforce_id to exist. If it doesn't, returns empty dict.
    """
    if "salesforce_id" not in model_field_names(Track):
        return {}
    qs = (
        Track.objects.filter(conference=conference)
        .exclude(salesforce_id__isnull=True)
        .exclude(salesforce_id="")
    )
    return {t.salesforce_id: t for t in qs}


# ------------------------------------------------------------
# Sponsorships for a conference container
# ------------------------------------------------------------


def sync_sponsorships_for_conference(
    sf, container_id: str, values: CompanyTypeValues
) -> tuple[int, int, int, int]:
    """
    SF Sponsorship__c rows are track-level (Event__c-level), but we need:
      - ConferenceSponsorship: one per (conference container, sponsor_company)
      - ConferenceSponsorshipTrack: one per Sponsorship__c row (sponsor ↔ track)

    Returns:
      (conference_sponsorships_changed, sponsor_rows_skipped,
       track_links_changed, track_links_skipped_missing_track)
    """
    conference = Conference.objects.get(salesforce_id=container_id)
    sponsorship_fields_set = get_sponsorship_fields_set(sf)
    sponsorship_email_fields = [
        field
        for field in SPONSORSHIP_EMAIL_FIELD_CANDIDATES
        if field in sponsorship_fields_set
    ]
    paid_in_full_field = pick_sponsorship_paid_in_full_field(sponsorship_fields_set)

    # Map SF Event__c.Id (child track) -> Django Track
    eventid_to_track = build_eventid_to_track_map(conference)

    fields = [
        "Id",
        "Account_Name__c",  # SF Account Id (sponsor)
        "Event_Name__c",  # SF Event__c Id (child track)
        "Package__c",
        "IsDeleted",
        "LastModifiedDate",
    ]
    fields.extend(sponsorship_email_fields)
    if paid_in_full_field:
        fields.append(paid_in_full_field)
    soql = (
        f"SELECT {', '.join(fields)} "
        f"FROM Sponsorship__c "
        f"WHERE IsDeleted = false AND Account_Name__c != null "
        f"AND Event_Name__r.Track__c = '{container_id}' "
        f"ORDER BY LastModifiedDate DESC"
    )
    rows = sf_query_all(sf, soql)

    # Group sponsorship rows by sponsor account
    grouped: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        aid = r.get("Account_Name__c")
        if not aid:
            continue
        grouped.setdefault(aid, []).append(r)

    sponsor_account_ids = set(grouped.keys())
    companies = ensure_companies_exist_from_sf(
        sf, sponsor_account_ids, default_type_label="Sponsor"
    )

    # Ensure SponsorCompany exists for each sponsor company
    sponsor_company_by_account: dict[str, SponsorCompany] = {}
    existing = SponsorCompany.objects.select_related("company").filter(
        company__salesforce_id__in=list(companies.keys())
    )
    for sc in existing:
        sponsor_company_by_account[sc.company.salesforce_id] = sc

    for aid, comp in companies.items():
        if aid not in sponsor_company_by_account:
            sc, _ = SponsorCompany.objects.get_or_create(company=comp)
            sponsor_company_by_account[aid] = sc
        upgrade_company_type(
            comp, seen_as_sponsor=True, seen_as_assembly=False, values=values
        )

    conference_sponsorships_changed = 0
    sponsor_rows_skipped = 0
    track_links_changed = 0
    track_links_skipped_missing_track = 0

    for aid, sponsor_rows in grouped.items():
        sc = sponsor_company_by_account.get(aid)
        if not sc:
            sponsor_rows_skipped += len(sponsor_rows)
            continue

        # Choose "latest" Sponsorship__c id for ConferenceSponsorship.salesforce_id (traceability)
        sponsor_rows_sorted = sorted(
            sponsor_rows, key=lambda x: x.get("LastModifiedDate") or "", reverse=True
        )
        latest_sf_id = sponsor_rows_sorted[0].get("Id")
        if not latest_sf_id:
            sponsor_rows_skipped += len(sponsor_rows)
            continue
        latest_paid_in_full = (
            as_sf_bool(sponsor_rows_sorted[0].get(paid_in_full_field))
            if paid_in_full_field
            else True
        )

        # Aggregate packages and pick the best for the conference-level row
        packages = [
            (r.get("Package__c") or "").strip()
            for r in sponsor_rows_sorted
            if (r.get("Package__c") or "").strip()
        ]
        best_package = pick_best_package(packages)
        best_package = (
            clamp_to_field_max(
                ConferenceSponsorship, "sponsorship_level_name", best_package
            )
            or ""
        )

        level_code = infer_level_code(best_package)
        level_obj = get_or_create_level(level_code) if level_code else None

        deduped_emails: list[str] = []
        seen_emails: set[str] = set()
        for sponsorship_row in sponsor_rows_sorted:
            for email_field in sponsorship_email_fields:
                for email in parse_email_list(sponsorship_row.get(email_field)):
                    if email in seen_emails:
                        continue
                    seen_emails.add(email)
                    deduped_emails.append(email)
        sc.host_emails = ",".join(deduped_emails)
        sc.save(update_fields=["host_emails"])

        # ✅ Conference-level upsert (one per sponsor-company per conference)
        cs = upsert_conference_sponsorship_safe(
            conference=conference,
            sponsor_company=sc,
            latest_sf_id=latest_sf_id,
            is_paid_in_full=latest_paid_in_full,
            best_package=best_package,
            level_obj=level_obj,
        )
        conference_sponsorships_changed += 1

        # ✅ Track-level links: one per Sponsorship__c row
        for sr in sponsor_rows:
            sf_row_id = sr.get("Id")
            sf_event_id = sr.get("Event_Name__c")  # child Event__c id = track

            if not sf_row_id or not sf_event_id:
                sponsor_rows_skipped += 1
                continue

            track_obj = eventid_to_track.get(sf_event_id)
            if not track_obj:
                # This means: track rows weren't imported yet OR Track.salesforce_id not set.
                track_links_skipped_missing_track += 1
                continue

            pkg = (sr.get("Package__c") or "").strip()
            pkg = (
                clamp_to_field_max(
                    ConferenceSponsorshipTrack, "sponsorship_level_name", pkg
                )
                or ""
            )

            ConferenceSponsorshipTrack.objects.update_or_create(
                salesforce_id=sf_row_id,
                defaults={
                    "conference_sponsorship": cs,
                    "track": track_obj,
                    "sponsorship_level_name": pkg,
                    "status": "active",
                },
            )
            track_links_changed += 1

    return (
        conference_sponsorships_changed,
        sponsor_rows_skipped,
        track_links_changed,
        track_links_skipped_missing_track,
    )


def upsert_conference_sponsorship_safe(
    *,
    conference: Conference,
    sponsor_company: SponsorCompany,
    latest_sf_id: str,
    is_paid_in_full: bool,
    best_package: str,
    level_obj: SponsorshipLevel | None,
) -> ConferenceSponsorship:
    defaults = {
        "salesforce_id": latest_sf_id,
        "is_paid_in_full": is_paid_in_full,
        "sponsorship_level_name": best_package,
        "sponsorship_level": level_obj,
        "status": ConferenceSponsorship.STATUS_ACTIVE,
    }
    try:
        cs, _ = ConferenceSponsorship.objects.update_or_create(
            conference=conference,
            sponsor_company=sponsor_company,
            defaults=defaults,
        )
        return cs
    except IntegrityError as exc:
        if "conferences_conferencesponsorship_salesforce_id_key" not in str(exc):
            raise

    with transaction.atomic():
        pair_cs = (
            ConferenceSponsorship.objects.select_for_update()
            .filter(conference=conference, sponsor_company=sponsor_company)
            .first()
        )
        sf_cs = (
            ConferenceSponsorship.objects.select_for_update()
            .filter(salesforce_id=latest_sf_id)
            .first()
        )

        # Prefer the pair row as the canonical row when it already exists.
        if pair_cs and sf_cs and pair_cs.pk != sf_cs.pk:
            pair_cs.is_paid_in_full = is_paid_in_full
            pair_cs.sponsorship_level_name = best_package
            pair_cs.sponsorship_level = level_obj
            pair_cs.status = ConferenceSponsorship.STATUS_ACTIVE
            pair_cs.save(
                update_fields=[
                    "is_paid_in_full",
                    "sponsorship_level_name",
                    "sponsorship_level",
                    "status",
                ]
            )
            return pair_cs

        target = pair_cs or sf_cs
        if target is None:
            target = ConferenceSponsorship(
                conference=conference,
                sponsor_company=sponsor_company,
                salesforce_id=latest_sf_id,
            )
        else:
            target.conference = conference
            target.sponsor_company = sponsor_company
            target.salesforce_id = latest_sf_id

        target.is_paid_in_full = is_paid_in_full
        target.sponsorship_level_name = best_package
        target.sponsorship_level = level_obj
        target.status = ConferenceSponsorship.STATUS_ACTIVE
        target.save()
        return target


# ------------------------------------------------------------
# Registrations for a conference container
# ------------------------------------------------------------


def sync_registrations_for_conference(
    sf, container_id: str, values: CompanyTypeValues
) -> tuple[int, int]:
    """
    Pull Event_Registration__c for all child Event__c tracks under this container:
      WHERE Event__r.Track__c = <container_id>
    Create:
      - Delegate (from Contact)
      - ConferenceDelegate (conference container)
      - ConferenceDelegate.track set to the child track (Event__c) if Track.salesforce_id exists
    """
    conference = Conference.objects.get(salesforce_id=container_id)
    eventid_to_track = build_eventid_to_track_map(conference)

    # Describe once for optional fields
    reg_fields_set = get_event_registration_fields_set(sf)
    curated_fields = build_curated_registration_field_list(reg_fields_set)

    reg_fields = [
        "Id",
        "Name",
        "CreatedDate",
        "Event__c",
        "Contact__c",
        "Account__c",
    ]

    # add curated fields (only ones that exist in org)
    for f in curated_fields:
        if f not in reg_fields:
            reg_fields.append(f)

    allowed_types_sql = ", ".join(
        [f"'{soql_quote(v)}'" for v in ALLOWED_REGISTRATION_TYPES]
    )

    soql = (
        f"SELECT {', '.join(reg_fields)} "
        f"FROM Event_Registration__c "
        f"WHERE IsDeleted = false "
        f"AND Contact__c != null "
        f"AND Event__r.Track__c = '{soql_quote(container_id)}' "
        f"AND Registration_Type__c IN ({allowed_types_sql}) "
        f"ORDER BY SystemModstamp DESC"
    )
    regs = sf_query_all(sf, soql)

    # Deduplicate per Contact within the container: keep latest reg (sets track/status)
    latest_by_contact: dict[str, dict[str, Any]] = {}
    for r in regs:
        cid = r.get("Contact__c")
        if cid and cid not in latest_by_contact:
            latest_by_contact[cid] = r
    regs = list(latest_by_contact.values())

    contact_ids = [r["Contact__c"] for r in regs if r.get("Contact__c")]
    if not contact_ids:
        return (0, 0)

    # Fetch Contacts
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

    # Employer Accounts
    employer_ids: set[str] = set()
    for r in regs:
        cid = r.get("Contact__c")
        c = contacts.get(cid) if cid else None
        acc_id = (c or {}).get("AccountId") or r.get("Account__c")
        if acc_id:
            employer_ids.add(acc_id)

    companies = ensure_companies_exist_from_sf(
        sf, employer_ids, default_type_label="Assembly"
    )

    changed = 0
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

        first_name = (c.get("FirstName") or "").strip()
        last_name = (c.get("LastName") or "").strip() or "Unknown"

        title = (c.get("Title") or "").strip() or (r.get("Job_Title__c") or "").strip()
        phone = (c.get("MobilePhone") or "").strip() or (c.get("Phone") or "").strip()
        if not phone:
            phone = (r.get("Attendee_Mobile_Phone__c") or "").strip() or (
                r.get("Attendee_Office_Phone__c") or ""
            ).strip()

        email = (
            (c.get("Email") or "").strip()
            or (r.get("Attendee_Email__c") or "").strip()
            or None
        )
        headshot_url = (c.get("Headshot__c") or "").strip()
        headshot_url = clamp_to_field_max(Delegate, "headshot_url", headshot_url) or ""

        # Clamp to model max lengths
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
                salesforce_id=cid,
                defaults=delegate_defaults,
            )
        except IntegrityError:
            # email collision across contacts
            delegate_defaults["email"] = None
            delegate, _ = Delegate.objects.update_or_create(
                salesforce_id=cid,
                defaults=delegate_defaults,
            )

        # Profile: linkedin + bio (clamp linkedin to field max length)
        linkedin = (c.get("LinkedIn_Profile_Link__c") or "").strip()
        if not linkedin:
            linkedin = (r.get("LinkedIn_Link__c") or "").strip()
        linkedin = extract_first_url(linkedin)
        linkedin = clamp_to_field_max(DelegateProfile, "linkedin_url", linkedin) or ""

        bio = (r.get("Personal_Bio_Long__c") or "").strip()

        profile_defaults: dict[str, Any] = {}
        if linkedin:
            profile_defaults["linkedin_url"] = linkedin
        if bio:
            profile_defaults["bio"] = bio

        if profile_defaults:
            try:
                DelegateProfile.objects.update_or_create(
                    delegate=delegate, defaults=profile_defaults
                )
            except DataError:
                # absolute safety net (should not happen with clamp, but keep run alive)
                profile_defaults["linkedin_url"] = (
                    profile_defaults.get("linkedin_url") or ""
                )[:200]
                DelegateProfile.objects.update_or_create(
                    delegate=delegate, defaults=profile_defaults
                )

        sf_status = r.get("Status__c")
        cancelled = bool(r.get("Cancelled__c"))
        status_value = map_sf_registration_status(sf_status, cancelled)

        # Track assignment: registration.Event__c is SF Event__c (track)
        track_obj = (
            eventid_to_track.get(r.get("Event__c")) if eventid_to_track else None
        )

        cd_defaults: dict[str, Any] = {"status": status_value}
        if track_obj:
            cd_defaults["track"] = track_obj

        ConferenceDelegate.objects.update_or_create(
            conference=conference,
            delegate=delegate,
            defaults=cd_defaults,
        )
        # --- Event-specific delegate registration payload (curated subset) ---
        payload_keys = set(curated_fields) | {
            "Id",
            "Name",
            "CreatedDate",
            "Event__c",
            "Contact__c",
            "Account__c",
            "SystemModstamp",
            "LastModifiedDate",
        }
        reg_payload = build_naw_payload(r, keys=payload_keys)

        reg_payload["_registration_number"] = r.get("Name") or ""
        reg_payload["_registration_created_at"] = r.get("CreatedDate") or ""
        reg_payload["_registration_company_name"] = company.name or ""

        # helpful trace fields (safe; no PII)
        reg_payload["_sf_registration_id"] = r.get("Id")
        reg_payload["_sf_child_event_id"] = r.get(
            "Event__c"
        )  # SF Event__c == Django Track
        reg_payload["_sf_container_track_id"] = (
            container_id  # SF Track__c == Django Conference
        )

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


# ------------------------------------------------------------
# Command
# ------------------------------------------------------------


class Command(BaseCommand):
    help = (
        "Bundle sync (correct SF semantics):\n"
        "  - Conference  <- Track__c (container)\n"
        "  - Track       <- Event__c (child track)\n"
        "  - Sponsorship <- Sponsorship__c grouped by sponsor within container\n"
        "  - Delegates   <- Event_Registration__c + Contact\n"
        "Safe to run repeatedly (idempotent)."
    )

    def add_arguments(self, parser):
        parser.add_argument("--scope", choices=["active", "all"], default="active")
        parser.add_argument(
            "--max-events",
            type=int,
            default=0,
            help="Process at most N conferences (0 = no limit).",
        )

        # Accept both names; the value should be SF Track__c.Id (conference container)
        parser.add_argument(
            "--conference-id",
            action="append",
            default=[],
            help="SF Track__c.Id (conference container).",
        )
        parser.add_argument(
            "--track-id",
            dest="conference_id",
            action="append",
            default=[],
            help="Alias for --conference-id.",
        )
        parser.add_argument(
            "--event-id",
            dest="conference_id",
            action="append",
            default=[],
            help="Alias (deprecated): pass Track__c.Id.",
        )

        parser.add_argument("--skip-tracks", action="store_true")
        parser.add_argument("--skip-sponsorships", action="store_true")
        parser.add_argument("--skip-delegates", action="store_true")

    def handle(self, *args, **opts):
        scope: str = opts["scope"]
        max_events: int = int(opts["max_events"])
        explicit_container_ids: list[str] = opts["conference_id"] or []
        skip_tracks = bool(opts["skip_tracks"])
        skip_sponsorships = bool(opts["skip_sponsorships"])
        skip_delegates = bool(opts["skip_delegates"])

        sf = build_salesforce_client().connect()
        values = get_company_type_values()

        self.stdout.write(f"Bundle sync starting. scope={scope}")

        # 1) Determine which conference containers to import
        container_ids = sorted(fetch_container_track_ids(sf, scope))
        if explicit_container_ids:
            wanted = set(explicit_container_ids)
            container_ids = [cid for cid in container_ids if cid in wanted]

        if max_events and len(container_ids) > max_events:
            container_ids = container_ids[:max_events]

        self.stdout.write(
            self.style.SUCCESS(
                f"Discovered {len(container_ids)} conference containers (Track__c)"
            )
        )

        if not container_ids:
            return

        # 2) Fetch container records and all child events (tracks)
        containers = fetch_tracks_containers(sf, container_ids)
        child_events_by_container = fetch_child_events_for_containers(sf, container_ids)

        # 3) Upsert Conferences
        imported = upsert_conferences_from_containers(
            containers, child_events_by_container
        )
        self.stdout.write(
            self.style.SUCCESS(f"Imported/updated {len(imported)} conferences")
        )

        # 4) For each conference container, upsert tracks and then sponsors/delegates
        for i, cid in enumerate(imported, start=1):
            container_name = (containers.get(cid, {}).get("Name") or cid).strip()
            self.stdout.write(
                f"[{i}/{len(imported)}] Conference Track__c {cid} name={container_name}"
            )

            if not skip_tracks:
                children = child_events_by_container.get(cid, [])
                track_count = upsert_django_tracks_for_conference(
                    cid, container_name, children
                )
                self.stdout.write(f"  tracks_upserted={track_count}")

            conference = Conference.objects.get(salesforce_id=cid)

            try:
                priority_count = sync_priority_questions_for_conference(conference)
                self.stdout.write(f"  priority_questions_synced={priority_count}")
            except Exception as exc:
                self.stderr.write(f"  priority_questions_sync_failed={exc}")

            if not skip_sponsorships:
                cs_changed, sponsor_skipped, links_changed, links_skipped = (
                    sync_sponsorships_for_conference(sf, cid, values)
                )
                self.stdout.write(
                    f"  sponsorships_changed={cs_changed} sponsor_rows_skipped={sponsor_skipped} "
                    f"track_links_changed={links_changed} track_links_skipped_missing_track={links_skipped}"
                )

            if not skip_delegates:
                changed, skipped = sync_registrations_for_conference(sf, cid, values)
                self.stdout.write(
                    f"  registrations_changed={changed} skipped={skipped}"
                )

        self.stdout.write(self.style.SUCCESS("Bundle sync completed ✅"))
