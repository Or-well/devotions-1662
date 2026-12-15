#!/usr/bin/env python3
"""
Devotions 1662 — Bible Compiler (tools/import_bibles.py)

Compiles open-standard Bible exchange files into a single read-only clustered
SQLite database (`bibles.sqlite`) suitable for offline Android deployment.

Supported input formats:
  - *.bible.jsonl / *.jsonl  (Preferred AI-conversion JSONL format)
  - *.osis / *.xml           (OSIS XML)
  - *.usfm / *.sfm           (USFM — requires --translation or directory named by translation ID)

Output SQLite schema:
  CREATE TABLE verses (
      translation        TEXT    NOT NULL,
      book_id            TEXT    NOT NULL,
      chapter            INTEGER NOT NULL,
      verse              INTEGER NOT NULL,
      is_paragraph_start INTEGER NOT NULL DEFAULT 0,
      text               TEXT    NOT NULL,
      PRIMARY KEY (translation, book_id, chapter, verse)
  ) WITHOUT ROWID;

Finalized with: PRAGMA journal_mode = DELETE; VACUUM;
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

TRANSLATION_RE = re.compile(r"^[a-z0-9_-]{2,24}$")
USFM_INLINE_NOTE_RE = re.compile(r"\\(f|fe|x)\s+.*?\\\1\*", re.DOTALL)
USFM_TAG_RE = re.compile(r"\\[a-zA-Z0-9+_-]+\*?")
WHITESPACE_RE = re.compile(r"\s+")


class OsisRegistry:
    """Canonical OSIS book ID registry loaded from spec/osis_books.json."""

    def __init__(self, spec_path: Path) -> None:
        raw = json.loads(spec_path.read_text(encoding="utf-8"))
        self.canonical_ids: set[str] = set()
        self.testament_by_id: Dict[str, str] = {}
        self.alias_map: Dict[str, str] = {}

        for entry in raw["books"]:
            book_id = entry["id"]
            self.canonical_ids.add(book_id)
            self.testament_by_id[book_id] = entry["testament"]
            keys = [
                book_id,
                entry.get("usfm", ""),
                entry.get("en", ""),
                entry.get("zh", ""),
                *entry.get("aliases", []),
            ]
            for k in keys:
                if k:
                    self.alias_map[k.strip().lower()] = book_id

    def resolve(self, raw_book: str, strict_osis: bool = False) -> Optional[str]:
        cleaned = raw_book.strip()
        if strict_osis:
            return cleaned if cleaned in self.canonical_ids else None
        if cleaned in self.canonical_ids:
            return cleaned
        return self.alias_map.get(cleaned.lower())


def parse_jsonl_file(
    path: Path, registry: OsisRegistry, strict_osis: bool = True
) -> Iterable[Tuple[str, str, int, int, int, str]]:
    with path.open("r", encoding="utf-8") as fh:
        for lineno, line in enumerate(fh, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                rec = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}:{lineno}: invalid JSON: {exc}") from exc

            if not isinstance(rec, dict):
                raise ValueError(f"{path}:{lineno}: JSONL record must be an object")

            for req in ("translation", "book", "chapter", "verse", "text"):
                if req not in rec:
                    raise ValueError(f"{path}:{lineno}: missing required field '{req}'")

            translation = str(rec["translation"]).strip()
            if not TRANSLATION_RE.match(translation):
                raise ValueError(
                    f"{path}:{lineno}: invalid translation id '{translation}' (must match ^[a-z0-9_-]{{2,24}}$)"
                )

            raw_book = str(rec["book"])
            book_id = registry.resolve(raw_book, strict_osis=strict_osis)
            if not book_id:
                raise ValueError(
                    f"{path}:{lineno}: unknown OSIS book code '{raw_book}' (check spec/osis_books.json)"
                )

            chapter = rec["chapter"]
            verse = rec["verse"]
            if not isinstance(chapter, int) or isinstance(chapter, bool) or chapter < 1:
                raise ValueError(f"{path}:{lineno}: chapter must be positive integer, got {chapter!r}")
            if not isinstance(verse, int) or isinstance(verse, bool) or verse < 1:
                raise ValueError(f"{path}:{lineno}: verse must be positive integer, got {verse!r}")

            p_val = rec.get("p", False)
            if not isinstance(p_val, bool):
                raise ValueError(f"{path}:{lineno}: field 'p' must be boolean, got {p_val!r}")

            text = rec["text"]
            if not isinstance(text, str) or not text.strip():
                raise ValueError(f"{path}:{lineno}: field 'text' must be a non-empty string")

            yield (translation, book_id, chapter, verse, 1 if p_val else 0, text.strip())


def _strip_ns(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def parse_osis_xml_file(
    path: Path, registry: OsisRegistry, default_translation: Optional[str]
) -> Iterable[Tuple[str, str, int, int, int, str]]:
    tree = ET.parse(path)
    root = tree.getroot()

    translation = default_translation
    if not translation:
        for elem in root.iter():
            if _strip_ns(elem.tag) == "osisText" and elem.attrib.get("osisIDWork"):
                translation = elem.attrib["osisIDWork"].lower()
                break
    if not translation or not TRANSLATION_RE.match(translation):
        raise ValueError(
            f"{path}: unable to determine valid translation ID from OSIS; pass --translation"
        )

    # Support container <verse osisID="Gen.1.1">text</verse> and milestone <verse sID="Gen.1.1"/>...<verse eID="Gen.1.1"/>
    active_key: Optional[Tuple[str, int, int]] = None
    active_parts: List[str] = []
    active_p = False
    pending_p = False

    def flush_active() -> Optional[Tuple[str, str, int, int, int, str]]:
        nonlocal active_key, active_parts, active_p
        if active_key is None:
            return None
        book_id, chap, ver = active_key
        text = WHITESPACE_RE.sub(" ", "".join(active_parts)).strip()
        row = (translation, book_id, chap, ver, 1 if active_p else 0, text) if text else None
        active_key = None
        active_parts = []
        active_p = False
        return row

    def parse_osis_id(osis_id: str) -> Tuple[str, int, int]:
        first_ref = osis_id.split()[0]
        parts = first_ref.split(".")
        if len(parts) < 3:
            raise ValueError(f"{path}: invalid osisID '{osis_id}'")
        book_id = registry.resolve(parts[0], strict_osis=False)
        if not book_id:
            raise ValueError(f"{path}: unknown OSIS book '{parts[0]}' in '{osis_id}'")
        return book_id, int(parts[1]), int(parts[2])

    results: List[Tuple[str, str, int, int, int, str]] = []

    def walk(elem: ET.Element) -> None:
        nonlocal active_key, active_parts, active_p, pending_p
        tag = _strip_ns(elem.tag)

        if tag == "p":
            pending_p = True

        if tag == "verse":
            if "sID" in elem.attrib:
                row = flush_active()
                if row:
                    results.append(row)
                active_key = parse_osis_id(elem.attrib["osisID"])
                active_p = pending_p
                pending_p = False
                if elem.tail:
                    active_parts.append(elem.tail)
                return
            if "eID" in elem.attrib:
                row = flush_active()
                if row:
                    results.append(row)
                return
            if "osisID" in elem.attrib:
                row = flush_active()
                if row:
                    results.append(row)
                book_id, chap, ver = parse_osis_id(elem.attrib["osisID"])
                text = WHITESPACE_RE.sub(" ", "".join(elem.itertext())).strip()
                if text:
                    results.append((translation, book_id, chap, ver, 1 if pending_p else 0, text))
                pending_p = False
                return

        if tag in ("note", "title", "header"):
            if active_key is not None and elem.tail:
                active_parts.append(elem.tail)
            return

        if active_key is not None and elem.text:
            active_parts.append(elem.text)

        for child in elem:
            walk(child)

        if active_key is not None and elem.tail:
            active_parts.append(elem.tail)

    walk(root)
    tail_row = flush_active()
    if tail_row:
        results.append(tail_row)
    return results


def parse_usfm_file(
    path: Path, registry: OsisRegistry, default_translation: Optional[str]
) -> Iterable[Tuple[str, str, int, int, int, str]]:
    translation = default_translation or path.parent.name.lower()
    if not TRANSLATION_RE.match(translation):
        raise ValueError(
            f"{path}: unable to infer valid translation ID; pass --translation or place inside <translation_id>/ folder"
        )

    raw = path.read_text(encoding="utf-8")
    raw = USFM_INLINE_NOTE_RE.sub("", raw)

    book_id: Optional[str] = None
    chapter = 0
    pending_p = False
    current_verse: Optional[int] = None
    current_p = False
    buf: List[str] = []
    rows: List[Tuple[str, str, int, int, int, str]] = []

    def flush() -> None:
        nonlocal current_verse, current_p, buf
        if book_id and chapter > 0 and current_verse is not None:
            cleaned = WHITESPACE_RE.sub(" ", USFM_TAG_RE.sub("", " ".join(buf))).strip()
            if cleaned:
                rows.append((translation, book_id, chapter, current_verse, 1 if current_p else 0, cleaned))
        current_verse = None
        current_p = False
        buf = []

    for lineno, line in enumerate(raw.splitlines(), start=1):
        s = line.strip()
        if not s:
            continue
        if s.startswith("\\id "):
            flush()
            code = s.split()[1]
            resolved = registry.resolve(code, strict_osis=False)
            if not resolved:
                raise ValueError(f"{path}:{lineno}: unknown USFM book code '{code}'")
            book_id = resolved
        elif s.startswith("\\c "):
            flush()
            chapter = int(s.split()[1])
        elif re.match(r"^\\(p|m|pi|po|pc|nb|q1|q)(\s|$)", s):
            pending_p = True
            rest = re.sub(r"^\\[a-zA-Z0-9]+\s*", "", s)
            if rest and current_verse is not None:
                buf.append(rest)
        elif s.startswith("\\v "):
            flush()
            m = re.match(r"^\\v\s+(\d+)(?:-\d+)?\s*(.*)$", s)
            if not m:
                raise ValueError(f"{path}:{lineno}: malformed \\v marker: {s}")
            current_verse = int(m.group(1))
            current_p = pending_p
            pending_p = False
            if m.group(2):
                buf.append(m.group(2))
        elif s.startswith(("\\h ", "\\toc", "\\mt", "\\s", "\\r ", "\\rem ")):
            continue
        else:
            if current_verse is not None:
                buf.append(s)

    flush()
    return rows


def collect_input_files(inputs: List[Path]) -> List[Path]:
    files: List[Path] = []
    exts = {".jsonl", ".xml", ".osis", ".usfm", ".sfm"}
    for inp in inputs:
        if inp.is_file():
            files.append(inp)
        elif inp.is_dir():
            for p in sorted(inp.rglob("*")):
                if p.is_file() and (p.suffix.lower() in exts or p.name.endswith(".bible.jsonl")):
                    files.append(p)
        else:
            raise FileNotFoundError(f"Input path not found: {inp}")
    return files


def compile_bibles(
    inputs: List[Path],
    output_db: Path,
    osis_spec: Path,
    default_translation: Optional[str] = None,
    strict_osis: bool = True,
) -> Dict[str, dict]:
    registry = OsisRegistry(osis_spec)
    files = collect_input_files(inputs)
    if not files:
        raise ValueError("No supported Bible input files (.jsonl, .osis, .xml, .usfm, .sfm) found")

    output_db.parent.mkdir(parents=True, exist_ok=True)
    if output_db.exists():
        output_db.unlink()

    conn = sqlite3.connect(str(output_db))
    try:
        conn.execute("PRAGMA synchronous = OFF;")
        conn.execute("PRAGMA journal_mode = MEMORY;")
        conn.execute(
            """
            CREATE TABLE verses (
                translation        TEXT    NOT NULL,
                book_id            TEXT    NOT NULL,
                chapter            INTEGER NOT NULL,
                verse              INTEGER NOT NULL,
                is_paragraph_start INTEGER NOT NULL DEFAULT 0,
                text               TEXT    NOT NULL,
                PRIMARY KEY (translation, book_id, chapter, verse)
            ) WITHOUT ROWID;
            """
        )

        stats: Dict[str, dict] = defaultdict(
            lambda: {
                "books": set(),
                "dc_books": set(),
                "verses": 0,
                "paragraph_starts": 0,
            }
        )

        batch: List[Tuple[str, str, int, int, int, str]] = []
        for path in files:
            name = path.name.lower()
            if name.endswith(".jsonl"):
                rows = parse_jsonl_file(path, registry, strict_osis=strict_osis)
            elif name.endswith((".osis", ".xml")):
                rows = parse_osis_xml_file(path, registry, default_translation=default_translation)
            elif name.endswith((".usfm", ".sfm")):
                rows = parse_usfm_file(path, registry, default_translation=default_translation)
            else:
                continue

            for row in rows:
                t_id, book_id, _ch, _v, is_p, _txt = row
                st = stats[t_id]
                st["books"].add(book_id)
                if registry.testament_by_id.get(book_id) == "DC":
                    st["dc_books"].add(book_id)
                st["verses"] += 1
                st["paragraph_starts"] += is_p
                batch.append(row)
                if len(batch) >= 5000:
                    conn.executemany(
                        "INSERT OR REPLACE INTO verses VALUES (?, ?, ?, ?, ?, ?)", batch
                    )
                    batch.clear()

        if batch:
            conn.executemany("INSERT OR REPLACE INTO verses VALUES (?, ?, ?, ?, ?, ?)", batch)
            batch.clear()

        conn.commit()
        # Finalize for read-only single-file mobile distribution (no WAL/SHM sidecars)
        conn.execute("PRAGMA journal_mode = DELETE;")
        conn.execute("VACUUM;")
        conn.commit()
    finally:
        conn.close()

    summary: Dict[str, dict] = {}
    for t_id, st in sorted(stats.items()):
        verses = st["verses"]
        p_ratio = round(st["paragraph_starts"] / verses, 4) if verses else 0.0
        summary[t_id] = {
            "total_books": len(st["books"]),
            "apocrypha_books": len(st["dc_books"]),
            "includes_apocrypha": len(st["dc_books"]) > 0,
            "total_verses": verses,
            "paragraph_starts": st["paragraph_starts"],
            "paragraph_ratio": p_ratio,
            "suggested_has_paragraphs": st["paragraph_starts"] > 0,
        }
    return summary


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Compile JSONL/OSIS/USFM Bibles into read-only bibles.sqlite")
    parser.add_argument(
        "--input",
        "-i",
        nargs="+",
        required=True,
        type=Path,
        help="Input file(s) or directory containing *.bible.jsonl / *.osis / *.usfm",
    )
    parser.add_argument("--output", "-o", required=True, type=Path, help="Output SQLite file (bibles.sqlite)")
    parser.add_argument(
        "--osis-spec",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "spec" / "osis_books.json",
        help="Path to spec/osis_books.json",
    )
    parser.add_argument("--translation", type=str, default=None, help="Fallback translation ID for OSIS/USFM inputs")
    parser.add_argument(
        "--lenient-books",
        action="store_true",
        help="Allow book aliases in JSONL instead of requiring strict canonical OSIS IDs",
    )
    parser.add_argument("--stats-out", type=Path, default=None, help="Optional JSON path to write compilation stats")
    args = parser.parse_args(argv)

    try:
        summary = compile_bibles(
            inputs=args.input,
            output_db=args.output,
            osis_spec=args.osis_spec,
            default_translation=args.translation,
            strict_osis=not args.lenient_books,
        )
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1

    print(f"[OK] Compiled {args.output} ({args.output.stat().st_size:,} bytes)")
    for t_id, info in summary.items():
        print(
            f"  - {t_id}: {info['total_books']} books ({info['apocrypha_books']} apocrypha), "
            f"{info['total_verses']} verses, p-starts={info['paragraph_starts']} "
            f"(has_paragraphs={info['suggested_has_paragraphs']})"
        )

    if args.stats_out:
        args.stats_out.parent.mkdir(parents=True, exist_ok=True)
        args.stats_out.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
