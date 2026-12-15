#!/usr/bin/env python3
"""
Unit tests for Devotions 1662 Python toolchain (tools/test_tools.py):
  - import_bibles.py (JSONL, OSIS XML, USFM -> WITHOUT ROWID read-only SQLite)
  - parse_pointing.py (valid IVP pointing + invalid stray token rejection)
  - validate_data.py (Stage 1 Schema, Stage 2 Golden Tests, Stage 3 70-year dry run)
  - build_datapack.py (SHA-256 manifest + deterministic zip)
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path

from build_datapack import build_datapack
from generate_sample_datapack import generate
from import_bibles import compile_bibles
from parse_pointing import parse_raw_psalter_text, validate_pointed_line
from validate_data import run_validation

ROOT = Path(__file__).resolve().parent.parent
SPEC_DIR = ROOT / "spec"


class TestDevotionsToolchain(unittest.TestCase):
    def test_import_osis_and_usfm_and_jsonl(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            # 1. JSONL
            (td / "kjv.bible.jsonl").write_text(
                json.dumps({"translation": "kjv", "book": "Gen", "chapter": 1, "verse": 1, "p": True, "text": "In the beginning."}) + "\n",
                encoding="utf-8",
            )
            # 2. OSIS XML
            (td / "sample.osis").write_text(
                """<?xml version="1.0" encoding="UTF-8"?>
<osis xmlns="http://www.bibletechnologies.net/2003/OSIS/namespace">
  <osisText osisIDWork="nrsvue">
    <div type="book" osisID="Gen">
      <p><verse osisID="Gen.1.1">When God began to create.</verse></p>
    </div>
  </osisText>
</osis>""",
                encoding="utf-8",
            )
            # 3. USFM
            usfm_dir = td / "rcuv"
            usfm_dir.mkdir()
            (usfm_dir / "01GEN.usfm").write_text(
                "\\id GEN\n\\c 1\n\\p\n\\v 1 起初，上帝创造天地。\\f + 脚注\\f*\n",
                encoding="utf-8",
            )

            db_path = td / "bibles.sqlite"
            summary = compile_bibles([td], db_path, SPEC_DIR / "osis_books.json")
            self.assertEqual(set(summary.keys()), {"kjv", "nrsvue", "rcuv"})

            conn = sqlite3.connect(str(db_path))
            try:
                mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
                self.assertEqual(mode.lower(), "delete")
                rcuv_text = conn.execute(
                    "SELECT text, is_paragraph_start FROM verses WHERE translation='rcuv' AND book_id='Gen' AND chapter=1 AND verse=1"
                ).fetchone()
                self.assertEqual(rcuv_text, ("起初，上帝创造天地。", 1))
            finally:
                conn.close()

    def test_pointing_validation(self) -> None:
        good = "§ A- | rise, O | Lord : * 3 thou, and the | ark • | of thy | strength."
        self.assertEqual(validate_pointed_line(good, "Ps 132:8"), [])

        bad_bar = "Too many ||| bars here"
        self.assertTrue(len(validate_pointed_line(bad_bar, "Ps 1:1")) > 0)

        bad_trailing_3 = "Ends with pickup 3"
        self.assertTrue(len(validate_pointed_line(bad_trailing_3, "Ps 1:2")) > 0)

        parsed = parse_raw_psalter_text("1. First | verse : * here.\n2. Second • | verse.")
        self.assertEqual(len(parsed), 2)
        self.assertEqual(parsed[0][0], 1)

    def test_end_to_end_validate_and_build_zip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            norm = td / "normalized"
            generate(norm)
            compile_bibles([norm / "bibles"], norm / "bibles.sqlite", SPEC_DIR / "osis_books.json")

            report_path = td / "coverage.json"
            ok, report = run_validation(norm, SPEC_DIR, report_out=report_path)
            self.assertTrue(ok, f"Validation failed: {report.get('errors')}")
            self.assertEqual(report["summary"]["synthetic_years_simulated"], 70)
            self.assertEqual(report["summary"]["missing_passage_count"], 0)
            self.assertGreaterEqual(report["summary"]["versification_remaps_count"], 2)
            self.assertGreaterEqual(report["summary"]["apocrypha_fallbacks_count"], 2)

            out_zip = td / "devotions1662_data.zip"
            build_datapack(norm, out_zip, SPEC_DIR, pack_version="test-2026")
            self.assertTrue(out_zip.exists())

            with zipfile.ZipFile(out_zip, "r") as zf:
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
                for rel, expected_sha in manifest["files"].items():
                    actual_sha = hashlib.sha256(zf.read(rel)).hexdigest()
                    self.assertEqual(actual_sha, expected_sha, f"SHA-256 mismatch for {rel}")


if __name__ == "__main__":
    unittest.main()
