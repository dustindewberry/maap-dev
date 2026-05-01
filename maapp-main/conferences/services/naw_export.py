from __future__ import annotations

import re
from datetime import date, datetime
from io import BytesIO
from typing import Any

from django.db.models import Prefetch
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

from delegates.models import ConferenceDelegate, NAWInformation


PRIORITY_KEY_RE = re.compile(r"^Priority_(\d+)__c$")

FIXED_COLUMNS: list[tuple[str, float]] = [
    ("Attendee Email", 24),
    ("Event Registration: Registration Number", 22),
    ("Event Registration: Created Date", 18),
    ("Contact: Contact ID", 18),
    ("Event: Event Name", 14),
    ("Company (Registration Form)", 28),
    ("Contact: Full Name", 24),
    ("Contact: First Name", 18),
    ("Contact: Last Name", 18),
    ("Contact: Title", 28),
    ("Contact: Company Logo", 28),
    ("", 4),
    ("Contact Headshot", 28),
    ("", 4),
    ("Company Bio", 42),
    ("Personal Bio Long", 42),
    ("Key Dept Objectives", 42),
    ("Technology Stack", 36),
    ("Reports", 18),
    ("Total Budget", 18),
    ("Project Description", 42),
    ("Project Timeline", 28),
    ("Project 3rd Parties", 36),
    ("Company Revenue", 18),
    ("Who do you report to", 24),
]

DINNER_COLUMNS = [
    "Event Registration: Created Date",
    "Attendee Email",
    "Event Registration: Registration Number",
    "Event: Event Name",
    "Company (Registration Form)",
    "Contact: Full Name",
    "Contact: First Name",
    "Contact: Last Name",
    "Contact: Title",
    "Contact: Headshot",
    "Contact: Company Logo",
    "Personal Bio Long",
    "Company Bio",
    "Key Dept Objectives",
    "Technology Stack",
    "Reports",
    "Company Revenue",
    "Total Budget",
    "Number of Employees",
    "Who do you report to",
    "Contact: Contact ID",
]


def _build_dinner_row(conference_delegate, payload):
    delegate = conference_delegate.delegate
    company = delegate.company

    created_at = _parse_excel_date(payload.get("_registration_created_at"))

    total_budget = (
        payload.get("Delegate_Total_Budget__c") or payload.get("Total_Budget__c") or ""
    )

    company_revenue = (
        payload.get("company_revenue__c") or payload.get("Members_Long__c") or ""
    )

    number_of_employees = payload.get("Number_of_Employees__c") or ""

    return [
        created_at,
        delegate.email or "",
        payload.get("_registration_number") or "",
        conference_delegate.conference.code or conference_delegate.conference.name,
        payload.get("_registration_company_name") or (company.name if company else ""),
        delegate.full_name,
        delegate.first_name or "",
        delegate.last_name or "",
        delegate.title or "",
        delegate.headshot_url or payload.get("Headshot__c") or "",
        payload.get("Company_Logo__c") or "",
        payload.get("Personal_Bio_Long__c") or "",
        payload.get("Bio_Company__c") or "",
        payload.get("Key_Dept_Objectives_Long__c") or "",
        payload.get("Technology_Stack_Long__c") or "",
        payload.get("Reports_Long__c") or "",
        company_revenue,
        total_budget,
        number_of_employees,
        payload.get("Who_do_you_report_to__c") or "",
        delegate.salesforce_id or "",
    ]


def _excel_safe_value(value: Any) -> Any:
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            return value.replace(tzinfo=None)
        return value

    if isinstance(value, date):
        return value

    return value


def _save_workbook_to_bytes(workbook) -> BytesIO:
    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output


def build_dinner_delegates_workbook(conference) -> BytesIO:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Delegates"

    conference_delegates = list(
        ConferenceDelegate.objects.select_related(
            "delegate__company",
            "track",
        )
        .prefetch_related(
            Prefetch(
                "delegate__naw_information",
                queryset=NAWInformation.objects.order_by("-created_at"),
                to_attr="prefetched_naw_information",
            )
        )
        .filter(conference=conference)
        .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
        .order_by(
            "delegate__company__name",
            "delegate__last_name",
            "delegate__first_name",
        )
    )

    worksheet.append(DINNER_COLUMNS)

    for cell in worksheet[1]:
        cell.font = Font(bold=True)
        cell.alignment = Alignment(
            horizontal="center", vertical="center", wrap_text=True
        )

    for conference_delegate in conference_delegates:
        payload = _get_payload_for_conference_delegate(conference_delegate)
        row = _build_dinner_row(conference_delegate, payload)
        worksheet.append([_excel_safe_value(v) for v in row])

    worksheet.freeze_panes = "A2"
    return _save_workbook_to_bytes(workbook)


def _priority_number(key: str) -> int:
    match = PRIORITY_KEY_RE.match(key)
    return int(match.group(1)) if match else 10**9


def _safe_sheet_title(name: str) -> str:
    cleaned = (
        name.replace("\\", "-")
        .replace("/", "-")
        .replace("*", "")
        .replace("?", "")
        .replace(":", " -")
        .replace("[", "(")
        .replace("]", ")")
    ).strip()
    return cleaned[:31] or "Sheet"


def _parse_excel_date(value: Any) -> Any:
    if not value:
        return None

    if isinstance(value, datetime):
        return value.date()

    if isinstance(value, date):
        return value

    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt.date()
        except ValueError:
            return value

    return value


def _get_payload_for_conference_delegate(
    conference_delegate: ConferenceDelegate,
) -> dict[str, Any]:
    prefetched = getattr(
        conference_delegate.delegate, "prefetched_naw_information", None
    )

    if prefetched is None:
        items = list(
            conference_delegate.delegate.naw_information.filter(
                conference_id__in=[conference_delegate.conference_id, None]
            ).order_by("-created_at")
        )
    else:
        items = [
            item
            for item in prefetched
            if item.conference_id in {conference_delegate.conference_id, None}
        ]

    for item in items:
        if item.conference_id == conference_delegate.conference_id:
            return item.payload or {}

    for item in items:
        if item.conference_id is None:
            return item.payload or {}

    return {}


def _collect_priority_keys(
    question_map: dict[str, str],
    payload_rows: list[dict[str, Any]],
) -> list[str]:
    keys = set(question_map.keys())

    for payload in payload_rows:
        for key in payload.keys():
            if PRIORITY_KEY_RE.match(key):
                keys.add(key)

    return sorted(keys, key=_priority_number)


def _build_row_values(
    conference_delegate: ConferenceDelegate, payload: dict[str, Any]
) -> list[Any]:
    delegate = conference_delegate.delegate
    company = delegate.company

    registration_created_at = _parse_excel_date(payload.get("_registration_created_at"))

    total_budget = (
        payload.get("Delegate_Total_Budget__c") or payload.get("Total_Budget__c") or ""
    )

    company_revenue = (
        payload.get("company_revenue__c") or payload.get("Members_Long__c") or ""
    )

    return [
        delegate.email or "",
        payload.get("_registration_number") or "",
        registration_created_at,
        delegate.salesforce_id or "",
        conference_delegate.track.name if conference_delegate.track_id else "",
        payload.get("_registration_company_name") or (company.name if company else ""),
        delegate.full_name,
        delegate.first_name or "",
        delegate.last_name or "",
        delegate.title or "",
        payload.get("Company_Logo__c") or "",
        "",
        delegate.headshot_url or payload.get("Headshot__c") or "",
        "",
        payload.get("Bio_Company__c") or "",
        payload.get("Personal_Bio_Long__c") or "",
        payload.get("Key_Dept_Objectives_Long__c") or "",
        payload.get("Technology_Stack_Long__c") or "",
        payload.get("Reports_Long__c") or "",
        total_budget,
        payload.get("Project_Description_Long__c") or "",
        payload.get("Project_Timeline_Long__c") or "",
        payload.get("Sales_Recommendations_Long__c") or "",
        company_revenue,
        payload.get("Who_do_you_report_to__c") or "",
    ]


def build_naw_export_workbook(conference) -> BytesIO:
    if conference.event_type == conference.EVENT_TYPE_DINNER:
        return build_dinner_delegates_workbook(conference)

    tracks = list(conference.tracks.order_by("order", "name"))

    conference_delegates = list(
        ConferenceDelegate.objects.select_related(
            "delegate__company",
            "track",
        )
        .prefetch_related(
            Prefetch(
                "delegate__naw_information",
                queryset=NAWInformation.objects.order_by("-created_at"),
                to_attr="prefetched_naw_information",
            )
        )
        .filter(conference=conference)
        .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
        .order_by("delegate__last_name", "delegate__first_name")
    )

    rows: list[dict[str, Any]] = []
    for conference_delegate in conference_delegates:
        payload = _get_payload_for_conference_delegate(conference_delegate)
        rows.append(
            {
                "conference_delegate": conference_delegate,
                "payload": payload,
            }
        )

    question_map = getattr(conference, "priority_question_map", {}) or {}
    priority_keys = _collect_priority_keys(
        question_map=question_map,
        payload_rows=[row["payload"] for row in rows],
    )

    workbook = Workbook()
    workbook.remove(workbook.active)

    if not tracks:
        tracks = [None]

    for primary_track in tracks:
        if primary_track is None:
            sheet_name = "Delegates"
            ordered_track_ids: list[str] = []
        else:
            sheet_name = _safe_sheet_title(f"{primary_track.name} First")
            ordered_tracks = [primary_track] + [
                track for track in tracks if track and track.id != primary_track.id
            ]
            ordered_track_ids = [str(track.id) for track in ordered_tracks if track]

        track_priority = {
            track_id: idx for idx, track_id in enumerate(ordered_track_ids)
        }

        sorted_rows = sorted(
            rows,
            key=lambda row: (
                track_priority.get(str(row["conference_delegate"].track_id), 999),
                (
                    (row["conference_delegate"].delegate.company.name or "").lower()
                    if row["conference_delegate"].delegate.company_id
                    else ""
                ),
                (row["conference_delegate"].delegate.last_name or "").lower(),
                (row["conference_delegate"].delegate.first_name or "").lower(),
            ),
        )

        worksheet = workbook.create_sheet(title=sheet_name)

        priority_headers = [
            question_map.get(key) or f"Priority {_priority_number(key)}"
            for key in priority_keys
        ]
        headers = [header for header, _ in FIXED_COLUMNS] + priority_headers
        worksheet.append(headers)

        worksheet.freeze_panes = "A2"
        worksheet.row_dimensions[1].height = 54

        header_font = Font(bold=True)
        header_alignment = Alignment(
            horizontal="center",
            vertical="center",
            wrap_text=True,
        )

        for col_idx, (header, width) in enumerate(FIXED_COLUMNS, start=1):
            cell = worksheet.cell(row=1, column=col_idx)
            cell.font = header_font
            cell.alignment = header_alignment
            worksheet.column_dimensions[get_column_letter(col_idx)].width = width

        first_priority_col = len(FIXED_COLUMNS) + 1
        for col_idx in range(first_priority_col, len(headers) + 1):
            cell = worksheet.cell(row=1, column=col_idx)
            cell.font = header_font
            cell.alignment = header_alignment
            worksheet.column_dimensions[get_column_letter(col_idx)].width = 18

        for row_idx, row in enumerate(sorted_rows, start=2):
            conference_delegate = row["conference_delegate"]
            payload = row["payload"]

            fixed_values = _build_row_values(conference_delegate, payload)
            priority_values = [payload.get(key) or "" for key in priority_keys]
            worksheet.append(fixed_values + priority_values)

            created_at_cell = worksheet.cell(row=row_idx, column=3)
            if created_at_cell.value:
                created_at_cell.number_format = "m/d/yy"

    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output
