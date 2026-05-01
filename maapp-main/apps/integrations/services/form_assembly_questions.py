from __future__ import annotations

import re
from typing import Any

import requests
from django.conf import settings

from conferences.models import Conference

PRIORITY_RE = re.compile(r"^\s*(\d+)\.\s*(.+?)\s*$")


def build_priority_question_map(items: list[Any]) -> dict[str, str]:
    question_map: dict[str, str] = {}

    for item in items:
        if not isinstance(item, str):
            continue

        text = item.strip()
        if not text:
            continue

        match = PRIORITY_RE.match(text)
        if not match:
            # keep unnumbered items only in raw response
            continue

        idx = int(match.group(1))
        question_text = match.group(2).strip()

        if idx >= 1:
            question_map[f"Priority_{idx}__c"] = question_text

    return question_map


def get_candidate_track_salesforce_ids(conference: Conference) -> list[str]:
    return list(
        conference.tracks.exclude(salesforce_id__isnull=True)
        .exclude(salesforce_id="")
        .order_by("order", "name")
        .values_list("salesforce_id", flat=True)
    )


def sync_priority_questions_for_conference(conference: Conference) -> int:
    track_salesforce_ids = get_candidate_track_salesforce_ids(conference)

    if not track_salesforce_ids:
        raise ValueError(
            f"No track.salesforce_id values found for conference {conference.id}"
        )

    last_error: Exception | None = None

    for track_salesforce_id in track_salesforce_ids:
        try:
            response = requests.get(
                settings.FORM_ASSEMBLY_QUESTIONS_URL,
                params={"salesforce_event_id": track_salesforce_id},
                timeout=settings.FORM_ASSEMBLY_QUESTIONS_TIMEOUT_SECONDS,
            )
            response.raise_for_status()

            data = response.json()
            if not isinstance(data, list):
                raise ValueError("Questions endpoint returned a non-list response.")

            question_map = build_priority_question_map(data)

            # accept the first usable response
            if data:
                conference.priority_question_map = question_map
                conference.priority_question_raw = data
                conference.save(
                    update_fields=["priority_question_map", "priority_question_raw"]
                )
                return len(question_map)

        except Exception as exc:
            last_error = exc
            continue

    if last_error:
        raise last_error

    raise ValueError(
        f"Questions endpoint returned no usable data for conference {conference.id}"
    )
