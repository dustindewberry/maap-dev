from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Iterable, List, Tuple

from django.core.management.base import BaseCommand, CommandError

from apps.integrations.salesforce.client import build_salesforce_client


def chunked(seq: List[str], size: int) -> Iterable[List[str]]:
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


def is_empty_value(v: Any) -> bool:
    """
    "Non-empty" for inspection purposes:
      - None -> empty
      - "" -> empty
      - [] / {} -> empty
      - BUT keep 0 / False (those are meaningful)
    """
    if v is None:
        return True
    if isinstance(v, str) and v == "":
        return True
    if isinstance(v, (list, dict)) and len(v) == 0:
        return True
    return False


def soql_escape_string(value: str) -> str:
    # SOQL escaping: backslash-escape single quotes
    return value.replace("\\", "\\\\").replace("'", "\\'")


def fetch_account_fields_safely(
    sf,
    account_id: str,
    fields: List[str],
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Attempts to SELECT a batch of fields. If Salesforce rejects the query due to a problematic field,
    recursively bisect to identify and skip only the offending field(s).

    Returns: (record_partial, skipped_field_names)
    """
    # Always include Id in each query so we can safely merge
    select_fields = ["Id"] + [f for f in fields if f != "Id"]
    soql = f"SELECT {', '.join(select_fields)} FROM Account WHERE Id = '{account_id}' LIMIT 1"

    try:
        res = sf.query(soql)
        rec = (res.get("records") or [None])[0]
        if not rec:
            raise CommandError(f"Account not found: {account_id}")

        rec.pop("attributes", None)
        return rec, []

    except Exception:
        # If this batch fails, split and try smaller sets
        if len(fields) <= 1:
            # Single field failed → skip it
            return {}, fields

        mid = len(fields) // 2
        left_rec, left_skipped = fetch_account_fields_safely(sf, account_id, fields[:mid])
        right_rec, right_skipped = fetch_account_fields_safely(sf, account_id, fields[mid:])

        left_rec.update(right_rec)
        return left_rec, left_skipped + right_skipped


class Command(BaseCommand):
    help = "Dump a Salesforce Account record to JSON (all queryable fields or only non-empty fields)."

    def add_arguments(self, parser):
        group = parser.add_mutually_exclusive_group(required=True)
        group.add_argument("--id", dest="sf_id", help="Salesforce Account Id (001...)")
        group.add_argument("--name", dest="name", help="Account Name (exact match)")

        parser.add_argument(
            "--non-empty",
            action="store_true",
            help="Only include fields that have a non-empty value on this record.",
        )
        parser.add_argument(
            "--out",
            default="",
            help="Output JSON path. Default: ./sf_exports/account_<id>[_non_empty].json",
        )
        parser.add_argument(
            "--chunk-size",
            type=int,
            default=75,
            help="How many fields to try per batch (smaller reduces risk of URL/query limits).",
        )

    def handle(self, *args, **opts):
        sf = build_salesforce_client().connect()

        account_id = opts.get("sf_id")
        if not account_id:
            name = soql_escape_string(opts["name"])
            q = (
                "SELECT Id, Name, LastModifiedDate "
                f"FROM Account WHERE Name = '{name}' "
                "ORDER BY LastModifiedDate DESC LIMIT 5"
            )
            res = sf.query(q)
            recs = res.get("records") or []
            if not recs:
                raise CommandError(f"No Account found with Name='{opts['name']}'")

            if len(recs) > 1:
                self.stdout.write(self.style.WARNING("Multiple matches found; using most recently modified:"))
                for r in recs:
                    self.stdout.write(f"- {r.get('Id')}  {r.get('Name')}  {r.get('LastModifiedDate')}")
            account_id = recs[0]["Id"]

        # Describe Account to get queryable fields
        # global_describe confirms the describe endpoint exists for Account in your org. :contentReference[oaicite:1]{index=1}
        desc = sf.restful("sobjects/Account/describe")
        fields = [
            f["name"]
            for f in (desc.get("fields") or [])
            if f.get("queryable") and not f.get("deprecatedAndHidden")
        ]

        # Batch the fields, but with safe fallback if Salesforce rejects a field
        record: Dict[str, Any] = {}
        skipped: List[str] = []

        # We chunk, but each chunk may be bisected further if it fails
        for chunk in chunked(fields, opts["chunk_size"]):
            partial, chunk_skipped = fetch_account_fields_safely(sf, account_id, chunk)
            record.update(partial)
            skipped.extend(chunk_skipped)

        if opts["non_empty"]:
            record = {k: v for k, v in record.items() if not is_empty_value(v)}

        out_path = opts["out"]
        if not out_path:
            out_dir = Path("sf_exports")
            out_dir.mkdir(parents=True, exist_ok=True)
            suffix = "_non_empty" if opts["non_empty"] else ""
            out_path = str(out_dir / f"account_{account_id}{suffix}.json")
        else:
            out_dir = Path(out_path).parent
            out_dir.mkdir(parents=True, exist_ok=True)

        payload = {
            "sobject": "Account",
            "id": account_id,
            "non_empty": bool(opts["non_empty"]),
            "skipped_fields": sorted(set(skipped)),
            "record": record,
        }

        Path(out_path).write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")

        self.stdout.write(self.style.SUCCESS(f"Wrote {out_path}"))
        if skipped:
            self.stdout.write(self.style.WARNING(f"Skipped {len(set(skipped))} field(s) that SF wouldn't return in SOQL."))
