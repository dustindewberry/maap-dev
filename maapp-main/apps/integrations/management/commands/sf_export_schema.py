from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.integrations.salesforce.client import build_salesforce_client


def _json_dump(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")


class Command(BaseCommand):
    help = "Export Salesforce object + field metadata (global describe + per-object describe) to JSON files."

    def add_arguments(self, parser):
        parser.add_argument(
            "--out-dir",
            default="sf_schema_export",
            help="Output directory (relative to BASE_DIR unless absolute).",
        )
        parser.add_argument(
            "--mode",
            choices=["global", "full"],
            default="full",
            help="global = only global describe; full = global + per-object describe files.",
        )
        parser.add_argument(
            "--custom-only",
            action="store_true",
            help="Export only custom objects (name endswith __c).",
        )
        parser.add_argument(
            "--queryable-only",
            action="store_true",
            help="Export only objects where queryable=true (recommended).",
        )
        parser.add_argument(
            "--contains",
            default="",
            help="Filter objects by substring in API name (case-insensitive).",
        )
        parser.add_argument(
            "--include",
            default="",
            help="Comma-separated list of object API names to include (overrides filters). Example: Account,Contact,Campaign",
        )
        parser.add_argument(
            "--max-objects",
            type=int,
            default=0,
            help="Safety limit: export at most N objects (0 = no limit).",
        )
        parser.add_argument(
            "--overwrite",
            action="store_true",
            help="Overwrite existing per-object files (otherwise skip if file exists).",
        )

    def handle(self, *args, **options):
        out_dir = Path(options["out_dir"])
        if not out_dir.is_absolute():
            out_dir = Path(settings.BASE_DIR) / out_dir
        out_dir = out_dir.resolve()

        sf = build_salesforce_client().connect()

        # 1) Global describe (inventory of objects)
        # This corresponds to Describe Global (/services/data/vXX.X/sobjects). :contentReference[oaicite:2]{index=2}
        global_desc = sf.describe()
        _json_dump(out_dir / "global_describe.json", global_desc)

        sobjects = global_desc.get("sobjects", [])
        contains = (options["contains"] or "").lower()

        include_list = [
            x.strip() for x in (options["include"] or "").split(",") if x.strip()
        ]
        include_set = set(include_list)

        # 2) Pick which objects to export
        if include_set:
            selected = [o for o in sobjects if o.get("name") in include_set]
        else:
            selected = []
            for o in sobjects:
                name = o.get("name") or ""
                if options["custom_only"] and not name.endswith("__c"):
                    continue
                if options["queryable_only"] and not o.get("queryable", False):
                    continue
                if contains and contains not in name.lower():
                    continue
                selected.append(o)

        if options["max_objects"] and len(selected) > options["max_objects"]:
            selected = selected[: options["max_objects"]]

        manifest = {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "api_version": getattr(settings, "SALESFORCE_API_VERSION", None),
            "mode": options["mode"],
            "filters": {
                "custom_only": bool(options["custom_only"]),
                "queryable_only": bool(options["queryable_only"]),
                "contains": options["contains"],
                "include": include_list,
                "max_objects": options["max_objects"],
            },
            "selected_object_count": len(selected),
            "selected_objects": [o.get("name") for o in selected],
        }
        _json_dump(out_dir / "manifest.json", manifest)

        self.stdout.write(
            self.style.SUCCESS(f"Wrote global_describe.json to: {out_dir}")
        )

        # 3) Per-object describe
        if options["mode"] == "global":
            self.stdout.write(self.style.SUCCESS("Mode=global, done ✅"))
            return

        exported = 0
        skipped = 0
        failed = 0

        for o in selected:
            name = o.get("name")
            if not name:
                continue

            target = out_dir / "sobjects" / f"{name}.json"
            if target.exists() and not options["overwrite"]:
                skipped += 1
                continue

            try:
                # This corresponds to sObject Describe (/services/data/vXX.X/sobjects/<Object>/describe). :contentReference[oaicite:3]{index=3}
                obj = getattr(sf, name)
                desc = obj.describe()
                _json_dump(target, desc)
                exported += 1
            except Exception as e:
                failed += 1
                self.stderr.write(self.style.WARNING(f"Failed describing {name}: {e}"))

        self.stdout.write(
            self.style.SUCCESS(
                f"Schema export complete ✅ exported={exported} skipped={skipped} failed={failed} out_dir={out_dir}"
            )
        )
