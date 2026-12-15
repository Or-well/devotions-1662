#!/usr/bin/env python3
"""
Devotions 1662 — IVP Pointed Psalter Parser & Validator (tools/parse_pointing.py)

Parses and validates Philip Huff's IVP 1662 IE *The Psalms and Canticles*
pointing notation:
  |   single barline (measure division; binds to preceding word)
  ||  double barline (mediant / verse division; binds to preceding word)
  •   bullet / half-beat dot (binds to preceding word)
  *   asterisk (half-verse flex / mediant; binds to preceding word)
  §   section mark (stanza / change of chant; binds to preceding word)
  3   three-syllable pickup mark (binds to FOLLOWING word!)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

# Valid pointing tokens in IVP Pointed Psalter
POINTING_TOKENS = ("||", "|", "•", "*", "§", "3")
# Pattern to tokenize text preserving pointing marks
TOKEN_RE = re.compile(r"(\|\||\||•|\*|§|(?<![A-Za-z0-9])3(?=\s+[A-Za-z]))")
STRAY_BAR_RE = re.compile(r"\|{3,}")
SUSPICIOUS_BULLET_RE = re.compile(r"[·∙●◦]")
NUMBER_RE = re.compile(r"^\s*(\d+)\.\s+(.*)$")


@dataclass
class PointingIssue:
    location: str
    message: str


def normalize_pointing_text(raw: str) -> str:
    """Normalize common PDF-extraction quirks into canonical IVP pointing marks."""
    text = raw.replace("\u00a0", " ")
    # Convert visually similar bullet glyphs into canonical U+2022 (•)
    text = SUSPICIOUS_BULLET_RE.sub("•", text)
    # Collapse excessive spaces around bars while preserving canonical spacing
    text = re.sub(r"[ \t]+", " ", text).strip()
    return text


def validate_pointed_line(text: str, location: str) -> List[PointingIssue]:
    issues: List[PointingIssue] = []
    if not text or not text.strip():
        issues.append(PointingIssue(location, "Empty pointed line"))
        return issues

    if STRAY_BAR_RE.search(text):
        issues.append(PointingIssue(location, "Found 3+ consecutive '|' characters (expected '|' or '||')"))

    if SUSPICIOUS_BULLET_RE.search(text):
        issues.append(
            PointingIssue(
                location,
                "Found non-canonical bullet glyph (e.g. '·' or '●'); normalize to U+2022 '•'",
            )
        )

    # Leading '|' or '||' or '*' without preceding word is invalid
    stripped = text.lstrip()
    if stripped.startswith(("||", "|", "•", "*")):
        issues.append(
            PointingIssue(
                location,
                f"Pointing mark '{stripped[0]}' cannot appear at start of verse (must follow a word)",
            )
        )

    # Trailing standalone '3' with no following word is invalid
    if re.search(r"(?:^|\s)3\s*$", text):
        issues.append(
            PointingIssue(
                location,
                "Pickup mark '3' must precede a word and cannot end a verse",
            )
        )

    # Two consecutive barlines separated only by whitespace
    if re.search(r"\|\s+\|", text):
        issues.append(PointingIssue(location, "Consecutive barlines with no text between them"))

    return issues


def parse_raw_psalter_text(raw_text: str) -> List[Tuple[int, str]]:
    """
    Parse extracted IVP Pointed Psalter plain text of a single Psalm or Canticle
    into [(verse_number, pointed_text), ...].
    """
    verses: List[Tuple[int, str]] = []
    current_v: Optional[int] = None
    buf: List[str] = []

    def flush() -> None:
        nonlocal current_v, buf
        if current_v is not None and buf:
            joined = normalize_pointing_text(" ".join(buf))
            verses.append((current_v, joined))
        current_v = None
        buf = []

    for line in raw_text.splitlines():
        s = line.strip()
        if not s:
            continue
        m = NUMBER_RE.match(s)
        if m:
            flush()
            current_v = int(m.group(1))
            buf.append(m.group(2))
        else:
            if current_v is not None:
                buf.append(s)

    flush()
    return verses


def check_psalter_json(psalter_path: Path) -> List[PointingIssue]:
    data = json.loads(psalter_path.read_text(encoding="utf-8"))
    issues: List[PointingIssue] = []
    psalms = data.get("psalms", {})
    iterable = psalms.values() if isinstance(psalms, dict) else psalms

    for psalm in iterable:
        pnum = psalm.get("number", "?")
        for v in psalm.get("verses", []):
            pointed = v.get("en_pointed")
            if pointed is not None:
                issues.extend(validate_pointed_line(pointed, f"Ps {pnum}:{v.get('verse', '?')}"))
    return issues


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Parse and validate IVP Pointed Psalter notation")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_check = sub.add_parser("check", help="Validate pointing marks in a liturgy/psalter.json file")
    p_check.add_argument("psalter_json", type=Path)

    p_parse = sub.add_parser("parse", help="Parse extracted plain text of a pointed psalm into JSON")
    p_parse.add_argument("input_txt", type=Path)
    p_parse.add_argument("--psalm", type=int, required=True)
    p_parse.add_argument("--output", "-o", type=Path, default=None)

    args = parser.parse_args(argv)

    if args.cmd == "check":
        issues = check_psalter_json(args.psalter_json)
        if issues:
            for iss in issues:
                print(f"[ERROR] {iss.location}: {iss.message}", file=sys.stderr)
            return 1
        print(f"[OK] Pointing syntax check passed for {args.psalter_json}")
        return 0

    if args.cmd == "parse":
        raw = args.input_txt.read_text(encoding="utf-8")
        parsed = parse_raw_psalter_text(raw)
        issues: List[PointingIssue] = []
        verses_json = []
        for vnum, txt in parsed:
            issues.extend(validate_pointed_line(txt, f"Ps {args.psalm}:{vnum}"))
            verses_json.append({"verse": vnum, "en_pointed": txt})
        if issues:
            for iss in issues:
                print(f"[WARN] {iss.location}: {iss.message}", file=sys.stderr)
        out = json.dumps({"number": args.psalm, "verses": verses_json}, indent=2, ensure_ascii=False)
        if args.output:
            args.output.write_text(out, encoding="utf-8")
            print(f"[OK] Wrote {len(verses_json)} pointed verses to {args.output}")
        else:
            print(out)
        return 0

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
