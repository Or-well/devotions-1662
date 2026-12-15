#!/usr/bin/env python3
"""
Devotions 1662 — Datapack Builder (tools/build_datapack.py)

1. Runs 3-stage validation (tools/validate_data.py) — blocks packaging on any error.
2. Computes SHA-256 digests of all pack artifacts and writes manifest.json.
3. Packages deterministic offline archive `devotions1662_data.zip`.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import sys
import zipfile
from pathlib import Path
from typing import Dict, List, Optional

from validate_data import run_validation, validate_json_schema

PACK_FILES = [
    "bibles.sqlite",
    "versification.json",
    "liturgy/office_flow.json",
    "liturgy/prayers.json",
    "liturgy/collects.json",
    "liturgy/psalter.json",
    "liturgy/glossary.json",
    "liturgy/1662_calendar.json",
    "lectionary/civil_1662.json",
    "lectionary/liturgical_1961.json",
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def build_datapack(
    data_dir: Path,
    output_zip: Path,
    spec_dir: Path,
    pack_version: str,
    min_app_version: str = "0.1.0",
    allow_partial: bool = False,
    report_out: Optional[Path] = None,
) -> Path:
    ok, report = run_validation(
        data_dir=data_dir,
        spec_dir=spec_dir,
        report_out=report_out,
        allow_partial=allow_partial,
    )
    if not ok:
        for err in report.get("errors", []):
            print(f"  [ERROR] {err}", file=sys.stderr)
        raise RuntimeError("Validation failed — refusing to build devotions1662_data.zip")

    # Load existing manifest metadata (translations, liturgy_editions) or manifest.template.json
    existing_manifest_path = data_dir / "manifest.json"
    if not existing_manifest_path.exists():
        raise FileNotFoundError(
            f"{existing_manifest_path} not found. Provide manifest.json with 'translations' and 'liturgy_editions' metadata."
        )
    manifest = json.loads(existing_manifest_path.read_text(encoding="utf-8"))

    file_hashes: Dict[str, str] = {}
    for rel in PACK_FILES:
        fpath = data_dir / rel
        if not fpath.exists():
            raise FileNotFoundError(f"Missing pack artifact: {fpath}")
        file_hashes[rel] = sha256_file(fpath)

    manifest["spec_version"] = "1.0.0"
    manifest["pack_version"] = pack_version
    manifest["min_app_version"] = min_app_version
    manifest["created_at"] = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    manifest["files"] = file_hashes

    manifest_schema = json.loads((spec_dir / "schemas/manifest.schema.json").read_text(encoding="utf-8"))
    m_errors = validate_json_schema(manifest, manifest_schema, "manifest.json")
    if m_errors:
        raise ValueError("Generated manifest.json failed schema validation:\n" + "\n".join(m_errors))

    existing_manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    output_zip.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.write(existing_manifest_path, arcname="manifest.json")
        for rel in sorted(PACK_FILES):
            zf.write(data_dir / rel, arcname=rel)

    return output_zip


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and build devotions1662_data.zip")
    parser.add_argument("--data-dir", required=True, type=Path, help="Normalized datapack directory")
    parser.add_argument("--output", "-o", required=True, type=Path, help="Output zip path (devotions1662_data.zip)")
    parser.add_argument(
        "--pack-version",
        default=dt.date.today().strftime("%Y.%m.%d"),
        help="Pack version string (default: YYYY.MM.DD)",
    )
    parser.add_argument("--min-app-version", default="0.1.0")
    parser.add_argument(
        "--spec-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "spec",
    )
    parser.add_argument("--report", type=Path, default=None, help="Optional coverage_report.json path")
    parser.add_argument("--allow-partial", action="store_true", help="Allow partial passage coverage for sample packs")
    args = parser.parse_args(argv)

    try:
        out = build_datapack(
            data_dir=args.data_dir,
            output_zip=args.output,
            spec_dir=args.spec_dir,
            pack_version=args.pack_version,
            min_app_version=args.min_app_version,
            allow_partial=args.allow_partial,
            report_out=args.report,
        )
    except Exception as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        return 1

    print(f"[OK] Built {out} ({out.stat().st_size:,} bytes, sha256={sha256_file(out)[:16]}...)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
