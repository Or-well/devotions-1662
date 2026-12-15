#!/usr/bin/env python3
"""
Devotions 1662 — Three-Stage Offline Datapack Validator (tools/validate_data.py)

Stage 1: JSON Schema static validation (Draft 2020-12) + OSIS book check + IVP pointing syntax check
Stage 2: Paper-book Golden Tests (spec/golden_tests/golden_dates.json)
Stage 3: 70-Synthetic-Year Full Dry Run (35 Easter dates Mar 22..Apr 25 x common/leap)
         across civil_1662 & liturgical_1961 x all translations in bibles.sqlite,
         generating a structured Coverage Report.

Zero external pip dependencies required (uses `jsonschema` if installed, otherwise
falls back to a strict built-in Draft 2020-12 validator).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from parse_pointing import check_psalter_json

# ---------------------------------------------------------------------------
# Built-in Draft 2020-12 JSON Schema Validator (fallback when jsonschema absent)
# ---------------------------------------------------------------------------

def _resolve_ref(root_schema: dict, ref: str) -> dict:
    if not ref.startswith("#/"):
        raise ValueError(f"Unsupported external $ref: {ref}")
    node: Any = root_schema
    for part in ref[2:].split("/"):
        node = node[part]
    return node


def _validate_node(instance: Any, schema: dict, root: dict, path: str, errors: List[str]) -> None:
    if "$ref" in schema:
        target = _resolve_ref(root, schema["$ref"])
        _validate_node(instance, target, root, path, errors)
        return

    if "anyOf" in schema:
        matched = False
        for sub in schema["anyOf"]:
            sub_err: List[str] = []
            _validate_node(instance, sub, root, path, sub_err)
            if not sub_err:
                matched = True
                break
        if not matched:
            errors.append(f"{path}: failed all anyOf branches")

    expected_type = schema.get("type")
    if expected_type is not None:
        allowed = expected_type if isinstance(expected_type, list) else [expected_type]
        ok = False
        for t in allowed:
            if t == "null" and instance is None:
                ok = True
            elif t == "boolean" and isinstance(instance, bool):
                ok = True
            elif t == "integer" and isinstance(instance, int) and not isinstance(instance, bool):
                ok = True
            elif t == "number" and isinstance(instance, (int, float)) and not isinstance(instance, bool):
                ok = True
            elif t == "string" and isinstance(instance, str):
                ok = True
            elif t == "array" and isinstance(instance, list):
                ok = True
            elif t == "object" and isinstance(instance, dict):
                ok = True
        if not ok:
            errors.append(f"{path}: expected type {expected_type}, got {type(instance).__name__}")
            return

    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: value {instance!r} not in enum {schema['enum']}")

    if isinstance(instance, str):
        if "minLength" in schema and len(instance) < schema["minLength"]:
            errors.append(f"{path}: string shorter than minLength {schema['minLength']}")
        if "maxLength" in schema and len(instance) > schema["maxLength"]:
            errors.append(f"{path}: string longer than maxLength {schema['maxLength']}")
        if "pattern" in schema and not re.search(schema["pattern"], instance):
            errors.append(f"{path}: string {instance!r} does not match pattern {schema['pattern']}")

    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: {instance} < minimum {schema['minimum']}")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: {instance} > maximum {schema['maximum']}")

    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < schema["minItems"]:
            errors.append(f"{path}: array length {len(instance)} < minItems {schema['minItems']}")
        if "items" in schema:
            for idx, item in enumerate(instance):
                _validate_node(item, schema["items"], root, f"{path}[{idx}]", errors)

    if isinstance(instance, dict):
        for req in schema.get("required", []):
            if req not in instance:
                errors.append(f"{path}: missing required property '{req}'")
        props = schema.get("properties", {})
        addl = schema.get("additionalProperties", True)
        for k, v in instance.items():
            if k in props:
                _validate_node(v, props[k], root, f"{path}.{k}", errors)
            elif addl is False:
                errors.append(f"{path}: unexpected additional property '{k}'")
            elif isinstance(addl, dict):
                _validate_node(v, addl, root, f"{path}.{k}", errors)


def validate_json_schema(instance: Any, schema: dict, label: str) -> List[str]:
    try:
        from jsonschema import Draft202012Validator  # type: ignore

        v = Draft202012Validator(schema)
        return [
            f"{label}:{'.'.join(str(p) for p in err.absolute_path) or '$'}: {err.message}"
            for err in sorted(v.iter_errors(instance), key=lambda e: list(e.absolute_path))
        ]
    except ImportError:
        errs: List[str] = []
        _validate_node(instance, schema, schema, label, errs)
        return errs


# ---------------------------------------------------------------------------
# 1662 BCP Liturgical Calendar & Psalter Reference Engine (Python mirror)
# ---------------------------------------------------------------------------

PSALTER_30_DAY: Dict[int, Dict[str, List[int]]] = {
    1: {"morning": [1, 2, 3, 4, 5], "evening": [6, 7, 8]},
    2: {"morning": [9, 10, 11], "evening": [12, 13, 14]},
    3: {"morning": [15, 16, 17], "evening": [18]},
    4: {"morning": [19, 20, 21], "evening": [22, 23]},
    5: {"morning": [24, 25, 26], "evening": [27, 28, 29]},
    6: {"morning": [30, 31], "evening": [32, 33, 34]},
    7: {"morning": [35, 36], "evening": [37]},
    8: {"morning": [38, 39, 40], "evening": [41, 42, 43]},
    9: {"morning": [44, 45, 46], "evening": [47, 48, 49]},
    10: {"morning": [50, 51, 52], "evening": [53, 54, 55]},
    11: {"morning": [56, 57, 58], "evening": [59, 60, 61]},
    12: {"morning": [62, 63, 64], "evening": [65, 66, 67]},
    13: {"morning": [68], "evening": [69, 70]},
    14: {"morning": [71, 72], "evening": [73, 74]},
    15: {"morning": [75, 76, 77], "evening": [78]},
    16: {"morning": [79, 80, 81], "evening": [82, 83, 84, 85]},
    17: {"morning": [86, 87, 88], "evening": [89]},
    18: {"morning": [90, 91, 92], "evening": [93, 94]},
    19: {"morning": [95, 96, 97], "evening": [98, 99, 100, 101]},
    20: {"morning": [102, 103], "evening": [104]},
    21: {"morning": [105], "evening": [106]},
    22: {"morning": [107], "evening": [108, 109]},
    23: {"morning": [110, 111, 112, 113], "evening": [114, 115]},
    24: {"morning": [116, 117, 118], "evening": [119]},
    25: {"morning": [119], "evening": [119]},
    26: {"morning": [119], "evening": [119]},
    27: {"morning": [120, 121, 122, 123, 124, 125], "evening": [126, 127, 128, 129, 130, 131]},
    28: {"morning": [132, 133, 134, 135], "evening": [136, 137, 138]},
    29: {"morning": [139, 140, 141], "evening": [142, 143]},
    30: {"morning": [144, 145, 146], "evening": [147, 148, 149, 150]},
}

PROPER_PSALMS: Dict[str, Dict[str, List[int]]] = {
    "christmas": {"morning": [19, 45, 85], "evening": [89, 110, 132]},
    "ash_wednesday": {"morning": [6, 32, 38], "evening": [102, 130, 143]},
    "good_friday": {"morning": [22, 40, 54], "evening": [69, 88]},
    "easter_day": {"morning": [2, 57, 111], "evening": [113, 114, 118]},
    "ascension_day": {"morning": [8, 15, 21], "evening": [24, 47, 108]},
    "whitsunday": {"morning": [48, 68], "evening": [104, 145]},
}

ATHANASIAN_FEASTS: Set[str] = {
    "christmas",
    "epiphany",
    "st_matthias",
    "easter_day",
    "ascension_day",
    "whitsunday",
    "st_john_baptist",
    "st_james",
    "st_bartholomew",
    "st_matthew",
    "st_simon_and_st_jude",
    "st_andrew",
    "trinity_sunday",
}

PSALM_119_DIVISIONS: Dict[Tuple[int, str], Tuple[int, int]] = {
    (24, "evening"): (1, 32),
    (25, "morning"): (33, 72),
    (25, "evening"): (73, 104),
    (26, "morning"): (105, 144),
    (26, "evening"): (145, 176),
}

# Tuple: (id, color, has_eve, on_clash)
FIXED_HOLY_DAYS_DEFAULT: Dict[Tuple[int, int], Tuple[str, str, bool, str]] = {
    (1, 1): ("circumcision", "white", False, "commemorate"),
    (1, 6): ("epiphany", "white", True, "supersede"),
    (1, 25): ("conversion_of_st_paul", "white", False, "commemorate"),
    (2, 2): ("purification", "white", True, "commemorate"),
    (2, 24): ("st_matthias", "red", True, "commemorate"),
    (3, 25): ("annunciation", "white", True, "transfer"),
    (4, 25): ("st_mark", "red", False, "commemorate"),
    (5, 1): ("st_philip_and_st_james", "red", False, "commemorate"),
    (6, 11): ("st_barnabas", "red", False, "commemorate"),
    (6, 24): ("st_john_baptist", "white", True, "commemorate"),
    (6, 29): ("st_peter", "red", True, "commemorate"),
    (7, 25): ("st_james", "red", True, "commemorate"),
    (8, 24): ("st_bartholomew", "red", True, "commemorate"),
    (9, 21): ("st_matthew", "red", True, "commemorate"),
    (9, 29): ("st_michael", "white", False, "commemorate"),
    (10, 18): ("st_luke", "red", False, "commemorate"),
    (10, 28): ("st_simon_and_st_jude", "red", True, "commemorate"),
    (11, 1): ("all_saints", "white", True, "supersede"),
    (11, 30): ("st_andrew", "red", True, "commemorate"),
    (12, 21): ("st_thomas", "red", True, "commemorate"),
    (12, 25): ("christmas", "white", True, "supersede"),
    (12, 26): ("st_stephen", "red", False, "commemorate"),
    (12, 27): ("st_john_evangelist", "white", False, "commemorate"),
    (12, 28): ("holy_innocents", "red", False, "commemorate"),
}


def build_year_holy_day_schedule(
    year: int, easter_override: Optional[dt.date] = None
) -> Dict[Tuple[int, int], Tuple[str, str, bool, str]]:
    e = easter_override if (easter_override and easter_override.year == year) else compute_easter(year)
    a_cur = advent_sunday(year)
    ash = e - dt.timedelta(days=46)
    palm = e - dt.timedelta(days=7)
    easter_octave_end = e + dt.timedelta(days=7)
    asc = e + dt.timedelta(days=39)
    whit = e + dt.timedelta(days=49)
    trin = e + dt.timedelta(days=56)
    dec25 = dt.date(year, 12, 25)

    def is_protected(d: dt.date, self_id: Optional[str] = None) -> bool:
        if palm <= d <= easter_octave_end:
            return True
        if d in (ash, asc, whit, trin, a_cur):
            return True
        if d == dec25 and self_id != "christmas":
            return True
        return False

    schedule: Dict[Tuple[int, int], Tuple[str, str, bool, str]] = {}
    to_transfer: List[Tuple[dt.date, Tuple[str, str, bool, str]]] = []
    for (m, day_num), hd in FIXED_HOLY_DAYS_DEFAULT.items():
        orig = dt.date(year, m, day_num)
        if hd[3] == "transfer" and is_protected(orig, hd[0]):
            to_transfer.append((orig, hd))
        else:
            schedule[(m, day_num)] = hd

    for orig, hd in to_transfer:
        cand = e + dt.timedelta(days=8) if palm <= orig <= easter_octave_end else orig + dt.timedelta(days=1)
        for _ in range(30):
            c_key = (cand.month, cand.day)
            if cand.weekday() != 6 and not is_protected(cand) and c_key not in schedule:
                schedule[c_key] = hd
                break
            cand += dt.timedelta(days=1)

    return schedule


def compute_easter(year: int) -> dt.date:
    """Anonymous Gregorian algorithm (Computus)."""
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return dt.date(year, month, day)


def advent_sunday(year: int) -> dt.date:
    """Sunday nearest to St. Andrew's Day (Nov 30), i.e., 4th Sunday before Dec 25."""
    dec25 = dt.date(year, 12, 25)
    # weekday(): Mon=0..Sun=6; days back to Sunday before Dec 25 (or Dec 25 if Sun -> 4 weeks earlier)
    days_since_sun = (dec25.weekday() + 1) % 7
    sunday_4 = dec25 - dt.timedelta(days=days_since_sun or 7)
    return sunday_4 - dt.timedelta(days=21)


def resolve_day_liturgy(
    date: dt.date,
    office: str = "morning_prayer",
    easter_override: Optional[dt.date] = None,
) -> dict:
    """Compute core 1662 liturgical metadata for a given date and office."""
    year = date.year
    easter = easter_override or compute_easter(year)
    adv_curr = advent_sunday(year)
    adv_prev = advent_sunday(year - 1)
    ash_wed = easter - dt.timedelta(days=46)
    good_friday = easter - dt.timedelta(days=2)
    palm_sunday = easter - dt.timedelta(days=7)
    ascension = easter + dt.timedelta(days=39)
    whitsunday = easter + dt.timedelta(days=49)
    trinity = easter + dt.timedelta(days=56)

    # 1961 liturgical year: Year I if liturgical year ends in odd civil year, Year II if even
    lit_end_year = year + 1 if date >= adv_curr else year
    year_1961 = 2 if (lit_end_year % 2 == 0) else 1

    # Helper to classify any single calendar date (morning/base day)
    def classify_base(d: dt.date) -> dict:
        e = easter_override if (easter_override and d.year == year) else compute_easter(d.year)
        a_cur = advent_sunday(d.year)
        a_next = advent_sunday(d.year) if d < a_cur else advent_sunday(d.year + 1)
        ash = e - dt.timedelta(days=46)
        sept = e - dt.timedelta(days=63)
        sex = e - dt.timedelta(days=56)
        quin = e - dt.timedelta(days=49)
        palm = e - dt.timedelta(days=7)
        gf = e - dt.timedelta(days=2)
        asc = e + dt.timedelta(days=39)
        whit = e + dt.timedelta(days=49)
        trin = e + dt.timedelta(days=56)

        days_since_sun = (d.weekday() + 1) % 7
        dow_key = ("sun", "mon", "tue", "wed", "thu", "fri", "sat")[days_since_sun]
        mmdd = f"{d.month:02d}-{d.day:02d}"
        last_sun = d - dt.timedelta(days=days_since_sun)
        is_sun = days_since_sun == 0

        season = "trinity"
        color = "green"
        sunday_id: Optional[str] = None
        movable_day_id: Optional[str] = None
        liturgical_day_key = mmdd
        collect_id = "trinity_1"
        lect_sunday_key: Optional[str] = None
        proper_psalm_key: Optional[str] = None

        # Fixed & transferred holy day lookup
        year_sched = build_year_holy_day_schedule(d.year, easter_override if d.year == year else None)
        hd = year_sched.get((d.month, d.day))
        holy_day_id = hd[0] if hd else None

        if d >= a_cur and d < dt.date(d.year, 12, 25):
            season = "advent"
            color = "purple"
            wk = ((d - a_cur).days // 7) + 1
            sunday_id = f"advent_{wk}"
            liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
            collect_id = sunday_id
            lect_sunday_key = sunday_id if is_sun else None
        elif d >= dt.date(d.year, 12, 25) or d < dt.date(d.year, 1, 6):
            season = "christmas"
            color = "white"
            if d == dt.date(d.year, 12, 25):
                collect_id = "christmas"
                proper_psalm_key = "christmas"
                liturgical_day_key = "christmas"
            elif d >= dt.date(d.year, 1, 1):
                collect_id = "circumcision"
            else:
                collect_id = "christmas"
        elif d >= dt.date(d.year, 1, 6) and d < sept:
            season = "epiphany"
            color = "white" if d <= dt.date(d.year, 1, 13) else "green"
            epiph = dt.date(d.year, 1, 6)
            first_sun_after_epiph = epiph + dt.timedelta(days=(6 - epiph.weekday()) or 7)
            if d < first_sun_after_epiph:
                collect_id = "epiphany"
                liturgical_day_key = "epiphany" if (d.month == 1 and d.day == 6) else mmdd
            else:
                wk = ((d - first_sun_after_epiph).days // 7) + 1
                sunday_id = f"epiphany_{wk}"
                liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
                collect_id = sunday_id
                lect_sunday_key = sunday_id if is_sun else None
        elif d >= sept and d < ash:
            season = "pre_lent"
            color = "purple"
            if d < sex:
                sunday_id = "septuagesima"
            elif d < quin:
                sunday_id = "sexagesima"
            else:
                sunday_id = "quinquagesima"
            liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
            collect_id = sunday_id
            lect_sunday_key = sunday_id if is_sun else None
        elif d >= ash and d < e:
            season = "lent"
            rel_easter = (d - e).days
            color = "black" if d == gf else "purple"
            if d == ash:
                movable_day_id = "ash_wednesday"
                liturgical_day_key = "ash_wednesday"
                collect_id = "ash_wednesday"
                proper_psalm_key = "ash_wednesday"
            elif d == gf:
                movable_day_id = "good_friday"
                liturgical_day_key = "good_friday"
                collect_id = "good_friday"
                proper_psalm_key = "good_friday"
            elif d >= palm:
                sunday_id = "palm_sunday"
                collect_id = "palm_sunday"
                lect_sunday_key = "palm_sunday" if is_sun else None
                if is_sun:
                    liturgical_day_key = "palm_sunday"
                elif rel_easter == -6:
                    movable_day_id = "monday_before_easter"
                    liturgical_day_key = "holy_week_mon"
                elif rel_easter == -5:
                    movable_day_id = "tuesday_before_easter"
                    liturgical_day_key = "holy_week_tue"
                elif rel_easter == -4:
                    movable_day_id = "wednesday_before_easter"
                    liturgical_day_key = "holy_week_wed"
                elif rel_easter == -3:
                    movable_day_id = "thursday_before_easter"
                    liturgical_day_key = "maundy_thursday"
                elif rel_easter == -1:
                    movable_day_id = "easter_even"
                    liturgical_day_key = "easter_even"
                else:
                    liturgical_day_key = f"holy_week_{dow_key}"
            else:
                lent1 = ash + dt.timedelta(days=4)
                if d < lent1:
                    collect_id = "ash_wednesday"
                    liturgical_day_key = f"ash_wednesday_{dow_key}"
                else:
                    wk = ((d - lent1).days // 7) + 1
                    sunday_id = f"lent_{wk}"
                    liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
                    collect_id = sunday_id
                    lect_sunday_key = sunday_id if is_sun else None
        elif d >= e and d < asc:
            season = "easter"
            color = "white"
            rel_easter = (d - e).days
            if rel_easter == 0:
                sunday_id = "easter_day"
                liturgical_day_key = "easter_day"
                collect_id = "easter_day"
                proper_psalm_key = "easter_day"
                lect_sunday_key = "easter_day"
            else:
                wk = (last_sun - e).days // 7
                sunday_id = "easter_day" if wk == 0 else f"easter_{wk}"
                collect_id = sunday_id
                lect_sunday_key = sunday_id if is_sun else None
                if rel_easter == 1:
                    movable_day_id = "easter_monday"
                    liturgical_day_key = "easter_mon"
                elif rel_easter == 2:
                    movable_day_id = "easter_tuesday"
                    liturgical_day_key = "easter_tue"
                elif wk == 0:
                    liturgical_day_key = f"easter_{dow_key}"
                else:
                    liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
        elif d >= asc and d < whit:
            season = "ascension"
            color = "white"
            if d == asc:
                movable_day_id = "ascension_day"
                liturgical_day_key = "ascension_day"
                collect_id = "ascension_day"
                proper_psalm_key = "ascension_day"
            else:
                sun_after_asc = asc + dt.timedelta(days=3)
                if d < sun_after_asc:
                    collect_id = "ascension_day"
                    liturgical_day_key = f"ascension_{dow_key}"
                else:
                    sunday_id = "sunday_after_ascension"
                    liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
                    collect_id = sunday_id
                    lect_sunday_key = sunday_id if is_sun else None
        elif d >= whit and d < trin:
            season = "whitsuntide"
            color = "red"
            sunday_id = "whitsunday"
            collect_id = "whitsunday"
            rel_whit = (d - whit).days
            if rel_whit == 0:
                proper_psalm_key = "whitsunday"
                liturgical_day_key = "whitsunday"
            elif rel_whit == 1:
                movable_day_id = "whitsun_monday"
                liturgical_day_key = "whitsun_mon"
            elif rel_whit == 2:
                movable_day_id = "whitsun_tuesday"
                liturgical_day_key = "whitsun_tue"
            else:
                liturgical_day_key = f"whitsun_{dow_key}"
            lect_sunday_key = "whitsunday" if is_sun else None
        else:
            season = "trinity"
            color = "white" if d == trin else "green"
            if d == trin or last_sun == trin:
                sunday_id = "trinity_sunday"
                liturgical_day_key = "trinity_sunday" if d == trin else f"trinity_sunday_{dow_key}"
                collect_id = "trinity_sunday"
                lect_sunday_key = "trinity_sunday" if is_sun else None
            else:
                # Sundays after Trinity count from 1 up to total_trinity_sundays
                next_adv = advent_sunday(d.year)
                sun_before_adv = next_adv - dt.timedelta(days=7)
                total_trinity = (sun_before_adv - trin).days // 7  # typically 22..27
                wk = (last_sun - trin).days // 7
                if last_sun == sun_before_adv:
                    sunday_id = "sunday_next_before_advent"
                    liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
                    collect_id = "trinity_25"  # Stir-up Sunday ALWAYS uses Trinity 25 collect
                    lect_sunday_key = f"trinity_{wk}" if is_sun else None
                else:
                    sunday_id = f"trinity_{wk}"
                    liturgical_day_key = sunday_id if is_sun else f"{sunday_id}_{dow_key}"
                    lect_sunday_key = sunday_id if is_sun else None
                    # 1662 overflow rubric: if more than 25 Sundays after Trinity (i.e. wk >= 25 before Stir-up)
                    if total_trinity >= 26 and wk >= 25:
                        # Borrow unused Epiphany collects counting backwards from Epiphany 6
                        overflow_count = total_trinity - 25  # 1 or 2
                        offset = wk - 25  # 0 or 1
                        epiph_num = 6 - (overflow_count - 1 - offset)
                        collect_id = f"epiphany_{epiph_num}"
                    else:
                        collect_id = f"trinity_{wk}"

        # Red-letter Holy Day override (when not superseded by Principal Feast)
        commemorations: List[str] = []
        if holy_day_id and collect_id not in ("easter_day", "good_friday", "ash_wednesday", "whitsunday", "trinity_sunday", "ascension_day"):
            if is_sun and sunday_id in ("advent_1", "palm_sunday"):
                commemorations.append(holy_day_id)
            else:
                if is_sun and sunday_id:
                    commemorations.append(collect_id)
                collect_id = holy_day_id
                color = hd[1] if hd else color

        seasonal_collects: List[str] = []
        if season == "advent" and collect_id != "advent_1":
            seasonal_collects.append("advent_1")
        if season == "lent" and d >= ash and collect_id != "ash_wednesday":
            seasonal_collects.append("ash_wednesday")

        return {
            "season": season,
            "liturgical_color": color,
            "sunday_id": sunday_id,
            "holy_day_id": holy_day_id,
            "movable_day_id": movable_day_id,
            "liturgical_day_key": liturgical_day_key,
            "collect_of_the_day": collect_id,
            "seasonal_collects": seasonal_collects,
            "commemorations": commemorations,
            "lectionary_sunday_key": lect_sunday_key,
            "proper_psalm_key": proper_psalm_key,
            "is_sunday": is_sun,
            "is_easter_day": d == e,
            "is_ascension": d == asc,
            "is_whitsunday": d == whit,
            "is_trinity_sunday": d == trin,
        }

    today_info = classify_base(date)
    is_first_evensong = False

    if office == "evening_prayer":
        tomorrow = date + dt.timedelta(days=1)
        tom_info = classify_base(tomorrow)
        tom_sched = build_year_holy_day_schedule(
            tomorrow.year, easter_override if tomorrow.year == year else None
        )
        tom_hd = tom_sched.get((tomorrow.month, tomorrow.day))
        tom_has_eve = bool(tom_hd and tom_hd[2])
        if tom_info["is_sunday"] or tom_has_eve or tom_info["is_ascension"]:
            # First Evensong: Collect shifts to tomorrow's Sunday / Holy Day with Eve
            today_info["collect_of_the_day"] = tom_info["collect_of_the_day"]
            today_info["seasonal_collects"] = tom_info["seasonal_collects"]
            is_first_evensong = True

    # Psalms pipeline
    day_of_month = min(date.day, 30)
    office_key = "morning" if office == "morning_prayer" else "evening"
    proper_psalms = PROPER_PSALMS.get(today_info["proper_psalm_key"] or "", {}).get(office_key)
    psalms = proper_psalms if proper_psalms else PSALTER_30_DAY[day_of_month][office_key]

    # Invitatory & Canticles
    invitatory: Optional[str] = "venite"
    if today_info["is_easter_day"]:
        invitatory = "easter_anthems"
    elif date.day == 19 and office == "morning_prayer" and not proper_psalms:
        invitatory = None

    disabled_canticles: List[str] = []
    if office == "evening_prayer" and not proper_psalms:
        if date.day == 19:
            disabled_canticles.append("cantate_domino")
        if date.day == 12:
            disabled_canticles.append("deus_misereatur")

    forced_canticle_2: Optional[str] = None
    if office == "morning_prayer" and today_info["holy_day_id"] == "st_john_baptist":
        forced_canticle_2 = "jubilate"

    # Athanasian Creed (13 feasts at Morning Prayer) — strictly on the exact feast day when not superseded
    observed_exact_feasts = set()
    if today_info["holy_day_id"] and today_info["collect_of_the_day"] == today_info["holy_day_id"]:
        observed_exact_feasts.add(today_info["holy_day_id"])
    if today_info["is_easter_day"]:
        observed_exact_feasts.add("easter_day")
    if today_info["is_ascension"]:
        observed_exact_feasts.add("ascension_day")
    if today_info["is_whitsunday"]:
        observed_exact_feasts.add("whitsunday")
    if today_info["is_trinity_sunday"]:
        observed_exact_feasts.add("trinity_sunday")
    athanasian = office == "morning_prayer" and bool(observed_exact_feasts & ATHANASIAN_FEASTS)

    # Litany Day: Sunday (6), Wednesday (2), Friday (4) at Morning Prayer
    is_litany_day = office == "morning_prayer" and date.weekday() in (2, 4, 6)

    today_info.update(
        {
            "liturgical_year_1961": year_1961,
            "psalms": psalms,
            "proper_psalms": proper_psalms,
            "invitatory": invitatory,
            "disabled_canticles": disabled_canticles,
            "forced_canticle_2": forced_canticle_2,
            "athanasian_creed": athanasian,
            "is_litany_day": is_litany_day,
            "is_first_evensong": is_first_evensong,
        }
    )
    return today_info


# ---------------------------------------------------------------------------
# Scripture Reference Parser & SQLite Probe (with Versification & Half-Verses)
# ---------------------------------------------------------------------------

SEG_RE = re.compile(
    r"^(?:(\d+):)?(\d+)([ab])?(?:-(?:(\d+):)?(\d+)([ab])?)?$"
)


def parse_scripture_ref(ref: str) -> Tuple[str, List[Tuple[int, int, Optional[str], int, int, Optional[str]]]]:
    """
    Parse an OSIS-prefixed scripture reference into (book_id, segments).
    Each segment is (start_ch, start_v, start_half, end_ch, end_v, end_half).
    Whole chapters like 'Gen 1' use start_v=1, end_v=999.
    Optional bracketed ranges '[16-20]' are unwrapped and included for coverage checking.
    """
    parts = ref.strip().split(None, 1)
    if len(parts) != 2:
        raise ValueError(f"Malformed scripture ref: {ref!r}")
    book_id, rest = parts[0], parts[1].replace("[", "").replace("]", "")
    segments: List[Tuple[int, int, Optional[str], int, int, Optional[str]]] = []
    cur_ch: Optional[int] = None

    for raw_seg in re.split(r"[,;]", rest):
        s = raw_seg.strip()
        if not s:
            continue
        # Whole chapter e.g. '1' or '1-3'
        if ":" not in s and cur_ch is None:
            m_ch = re.match(r"^(\d+)(?:-(\d+))?$", s)
            if m_ch:
                c1 = int(m_ch.group(1))
                c2 = int(m_ch.group(2) or c1)
                cur_ch = c2
                segments.append((c1, 1, None, c2, 999, None))
                continue
        m = SEG_RE.match(s)
        if not m:
            raise ValueError(f"Cannot parse segment {s!r} in ref {ref!r}")
        sc = int(m.group(1)) if m.group(1) else cur_ch
        if sc is None:
            raise ValueError(f"Missing chapter number in segment {s!r} of {ref!r}")
        sv = int(m.group(2))
        sh = m.group(3)
        ec = int(m.group(4)) if m.group(4) else sc
        ev = int(m.group(5)) if m.group(5) else sv
        eh = m.group(6) if m.group(5) else sh
        cur_ch = ec
        segments.append((sc, sv, sh, ec, ev, eh))

    return book_id, segments


def probe_passage(
    conn: sqlite3.Connection,
    translation: str,
    ref: str,
    versification: dict,
    manifest_trans_map: Dict[str, dict],
    dc_books: Set[str],
) -> dict:
    """Probe bibles.sqlite for a scripture reference with versification & Apocrypha fallback."""
    book_id, segments = parse_scripture_ref(ref)
    effective_trans = translation
    fallback_used = False
    fallback_label: Optional[str] = None
    remaps_applied: List[str] = []
    half_verse_errors: List[str] = []

    t_meta = manifest_trans_map.get(translation, {})
    if book_id in dc_books and not t_meta.get("includes_apocrypha", True):
        fb = t_meta.get("apocrypha_fallback_id")
        if fb:
            effective_trans = fb
            fallback_used = True
            fallback_label = t_meta.get("apocrypha_fallback_label")

    t_vers = versification.get("translations", {}).get(effective_trans, {})
    book_remaps = t_vers.get("book_chapter_remaps", [])
    verse_ranges = t_vers.get("verse_ranges", [])
    half_verses = t_vers.get("half_verses", {})

    total_rows = 0
    for sc, sv, sh, ec, ev, eh in segments:
        q_book, q_sc, q_ec, v_off = book_id, sc, ec, 0
        for rm in book_remaps:
            if rm["from_book"] == book_id and rm["from_chapter"] == sc and sc == ec:
                q_book = rm["to_book"]
                q_sc = rm["to_chapter"]
                q_ec = rm["to_chapter"]
                v_off = rm.get("verse_offset", 0)
                remaps_applied.append(f"{book_id} {sc}->{q_book} {q_sc}")
                break

        q_sv, q_ev = sv + v_off, (ev + v_off if ev < 999 else 999)
        for vr in verse_ranges:
            if (
                vr["book"] == q_book
                and vr["chapter"] == q_sc
                and q_sc == q_ec
                and q_sv >= vr["from_start"]
                and q_ev <= vr["from_end"]
            ):
                delta = vr["to_start"] - vr["from_start"]
                q_book = vr.get("to_book", q_book)
                q_sc = vr.get("to_chapter", q_sc)
                q_ec = q_sc
                q_sv += delta
                q_ev += delta
                remaps_applied.append(f"{book_id} {sc}:{sv}-{ev}->{q_book} {q_sc}:{q_sv}-{q_ev}")
                break

        if q_sc == q_ec:
            rows = conn.execute(
                "SELECT chapter, verse, text FROM verses "
                "WHERE translation=? AND book_id=? AND chapter=? AND verse BETWEEN ? AND ?",
                (effective_trans, q_book, q_sc, q_sv, q_ev),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT chapter, verse, text FROM verses "
                "WHERE translation=? AND book_id=? AND ("
                "(chapter=? AND verse>=?) OR (chapter>? AND chapter<?) OR (chapter=? AND verse<=?)"
                ")",
                (effective_trans, q_book, q_sc, q_sv, q_sc, q_ec, q_ec, q_ev),
            ).fetchall()

        total_rows += len(rows)

        # Verify half-verse split anchors if requested
        row_map = {(r[0], r[1]): r[2] for r in rows}
        for half_tag, hc, hv in ((sh, sc, sv), (eh, ec, ev)):
            if half_tag in ("a", "b"):
                hv_key = f"{book_id} {hc}:{hv}"
                hv_cfg = half_verses.get(hv_key)
                if not hv_cfg:
                    half_verse_errors.append(f"Missing versification.half_verses entry for {effective_trans}:{hv_key}")
                else:
                    v_text = row_map.get((q_sc if hc == sc else q_ec, hv + v_off))
                    if v_text is not None:
                        anchor = hv_cfg.get("anchor_substring")
                        offset = hv_cfg.get("char_offset")
                        if anchor and anchor not in v_text:
                            half_verse_errors.append(
                                f"Half-verse anchor {anchor!r} not found in {effective_trans}:{hv_key}"
                            )
                        elif offset is not None and not (0 < offset < len(v_text)):
                            half_verse_errors.append(
                                f"Half-verse char_offset {offset} out of range for {effective_trans}:{hv_key}"
                            )

    return {
        "found_verses": total_rows,
        "effective_translation": effective_trans,
        "fallback_used": fallback_used,
        "fallback_label": fallback_label,
        "remaps_applied": remaps_applied,
        "half_verse_errors": half_verse_errors,
        "is_apocrypha": book_id in dc_books,
    }


# ---------------------------------------------------------------------------
# Main 3-Stage Validation Runner
# ---------------------------------------------------------------------------

def run_validation(
    data_dir: Path,
    spec_dir: Path,
    report_out: Optional[Path] = None,
    allow_partial: bool = False,
) -> Tuple[bool, dict]:
    errors: List[str] = []
    warnings: List[str] = []

    osis_raw = json.loads((spec_dir / "osis_books.json").read_text(encoding="utf-8"))
    valid_osis = {b["id"] for b in osis_raw["books"]}
    dc_books = {b["id"] for b in osis_raw["books"] if b["testament"] == "DC"}

    schemas_dir = spec_dir / "schemas"
    manifest_schema = json.loads((schemas_dir / "manifest.schema.json").read_text(encoding="utf-8"))
    liturgy_schema = json.loads((schemas_dir / "liturgy.schema.json").read_text(encoding="utf-8"))
    lect_schema = json.loads((schemas_dir / "lectionary.schema.json").read_text(encoding="utf-8"))
    vers_schema = json.loads((schemas_dir / "versification.schema.json").read_text(encoding="utf-8"))

    # --- STAGE 1: Static Schema + OSIS + Pointing ---
    print("[Stage 1/3] Running JSON Schema, OSIS, and Pointing static validation...")
    required_files = [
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
    for rel in required_files:
        if not (data_dir / rel).exists():
            errors.append(f"Stage 1: Missing required file {rel}")

    if errors:
        return False, {"ok": False, "errors": errors, "warnings": warnings}

    versification = json.loads((data_dir / "versification.json").read_text(encoding="utf-8"))
    errors.extend(validate_json_schema(versification, vers_schema, "versification.json"))

    civil_lect = json.loads((data_dir / "lectionary/civil_1662.json").read_text(encoding="utf-8"))
    errors.extend(validate_json_schema(civil_lect, lect_schema, "lectionary/civil_1662.json"))

    lit1961_lect = json.loads((data_dir / "lectionary/liturgical_1961.json").read_text(encoding="utf-8"))
    errors.extend(validate_json_schema(lit1961_lect, lect_schema, "lectionary/liturgical_1961.json"))

    office_flow = json.loads((data_dir / "liturgy/office_flow.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            office_flow,
            {"$defs": liturgy_schema["$defs"], "$ref": "#/$defs/office_flow"},
            "liturgy/office_flow.json",
        )
    )

    prayers_data = json.loads((data_dir / "liturgy/prayers.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            prayers_data,
            {
                "$defs": liturgy_schema["$defs"],
                "type": "object",
                "additionalProperties": {"$ref": "#/$defs/prayer_entry"},
            },
            "liturgy/prayers.json",
        )
    )

    collects_data = json.loads((data_dir / "liturgy/collects.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            collects_data,
            {
                "$defs": liturgy_schema["$defs"],
                "type": "object",
                "additionalProperties": {"$ref": "#/$defs/collect_entry"},
            },
            "liturgy/collects.json",
        )
    )

    psalter_data = json.loads((data_dir / "liturgy/psalter.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            psalter_data,
            {
                "$defs": liturgy_schema["$defs"],
                "type": "object",
                "required": ["psalms"],
                "properties": {
                    "edition": {"type": "string"},
                    "psalms": {
                        "type": "object",
                        "additionalProperties": {"$ref": "#/$defs/psalm_entry"},
                    },
                },
            },
            "liturgy/psalter.json",
        )
    )

    glossary_data = json.loads((data_dir / "liturgy/glossary.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            glossary_data,
            {
                "$defs": liturgy_schema["$defs"],
                "type": "array",
                "items": {"$ref": "#/$defs/glossary_entry"},
            },
            "liturgy/glossary.json",
        )
    )

    calendar_data = json.loads((data_dir / "liturgy/1662_calendar.json").read_text(encoding="utf-8"))
    errors.extend(
        validate_json_schema(
            calendar_data,
            {
                "$defs": liturgy_schema["$defs"],
                "type": "object",
                "properties": {
                    "version": {"type": "string"},
                    "athanasian_feasts": {"type": "array", "items": {"type": "string"}},
                    "holy_days": {"type": "array", "items": {"$ref": "#/$defs/holy_day"}},
                },
            },
            "liturgy/1662_calendar.json",
        )
    )

    # Validate manifest if already present (skip files-hash requirement when pre-build files dict is empty)
    manifest_path = data_dir / "manifest.json"
    manifest: dict = {}
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("files"):
            errors.extend(validate_json_schema(manifest, manifest_schema, "manifest.json"))
        else:
            schema_no_files = json.loads(json.dumps(manifest_schema))
            schema_no_files["properties"]["files"] = {"type": "object"}
            errors.extend(validate_json_schema(manifest, schema_no_files, "manifest.json"))

    # Check pointing syntax in psalter.json
    pointing_issues = check_psalter_json(data_dir / "liturgy/psalter.json")
    for iss in pointing_issues:
        errors.append(f"Stage 1 Pointing: {iss.location}: {iss.message}")

    # Verify all OSIS books in bibles.sqlite
    conn = sqlite3.connect(f"file:{data_dir / 'bibles.sqlite'}?mode=ro", uri=True)
    try:
        db_books = [r[0] for r in conn.execute("SELECT DISTINCT book_id FROM verses").fetchall()]
        for b in db_books:
            if b not in valid_osis:
                errors.append(f"Stage 1 SQLite: Unknown OSIS book_id '{b}' in bibles.sqlite")
        db_translations = [r[0] for r in conn.execute("SELECT DISTINCT translation FROM verses").fetchall()]
        if not db_translations:
            errors.append("Stage 1 SQLite: bibles.sqlite contains zero verses")

        manifest_trans_map = {t["id"]: t for t in manifest.get("translations", [])}
        # Auto-infer translation metadata if manifest.json not yet built
        for tid in db_translations:
            if tid not in manifest_trans_map:
                has_dc = (
                    conn.execute(
                        "SELECT 1 FROM verses WHERE translation=? AND book_id IN ("
                        + ",".join("?" for _ in dc_books)
                        + ") LIMIT 1",
                        (tid, *sorted(dc_books)),
                    ).fetchone()
                    is not None
                )
                manifest_trans_map[tid] = {
                    "id": tid,
                    "includes_apocrypha": has_dc,
                    "apocrypha_fallback_id": "rcuv" if (tid == "cuv" and "rcuv" in db_translations) else None,
                    "apocrypha_fallback_label": "[次经：和合本修订版]" if tid == "cuv" else None,
                }

        # --- STAGE 2: Paper-Book Golden Tests ---
        print("[Stage 2/3] Running Golden Tests (spec/golden_tests/golden_dates.json)...")
        golden = json.loads((spec_dir / "golden_tests/golden_dates.json").read_text(encoding="utf-8"))
        golden_passed = 0
        for case in golden["cases"]:
            d = dt.date.fromisoformat(case["date"])
            office = case["office"]
            exp = case["expected"]
            actual = resolve_day_liturgy(d, office)

            for key in (
                "season",
                "liturgical_color",
                "liturgical_year_1961",
                "collect_of_the_day",
                "seasonal_collects",
                "is_litany_day",
                "athanasian_creed",
                "psalms",
                "proper_psalms",
                "invitatory",
                "disabled_canticles",
                "forced_canticle_2",
                "holy_day_id",
                "sunday_id",
                "lectionary_sunday_key",
                "is_first_evensong",
            ):
                if key in exp and actual.get(key) != exp[key]:
                    errors.append(
                        f"Stage 2 Golden [{case['id']}] {key}: expected {exp[key]!r}, got {actual.get(key)!r}"
                    )

            # Check sample-day lectionary assertions if present
            if "lesson_2_ref" in exp:
                yr_key = f"year_{actual['liturgical_year_1961']}"
                day_key = actual.get("liturgical_day_key") or actual.get("sunday_id") or f"{d.month:02d}-{d.day:02d}"
                entry = lit1961_lect.get("years", {}).get(yr_key, {}).get(day_key)
                if entry:
                    off_k = "morning" if office == "morning_prayer" else "evening"
                    got_ref = entry[off_k]["lesson_2"]
                    if got_ref != exp["lesson_2_ref"]:
                        errors.append(
                            f"Stage 2 Golden [{case['id']}] lesson_2_ref: expected {exp['lesson_2_ref']!r}, got {got_ref!r}"
                        )
                    if exp.get("has_half_verse"):
                        for tid in db_translations:
                            probe = probe_passage(conn, tid, got_ref, versification, manifest_trans_map, dc_books)
                            if probe["half_verse_errors"]:
                                errors.extend(
                                    f"Stage 2 Golden [{case['id']}]: {e}" for e in probe["half_verse_errors"]
                                )
            if exp.get("cuv_triggers_fallback") and "cuv" in db_translations:
                hd_entry = civil_lect.get("proper_holy_days", {}).get(actual.get("holy_day_id", ""))
                if hd_entry and hd_entry.get("morning", {}).get("lesson_1"):
                    ref = hd_entry["morning"]["lesson_1"]
                    probe = probe_passage(conn, "cuv", ref, versification, manifest_trans_map, dc_books)
                    if not probe["fallback_used"]:
                        errors.append(
                            f"Stage 2 Golden [{case['id']}]: expected CUV apocrypha fallback for {ref}"
                        )
            golden_passed += 1

        # --- STAGE 3: 70-Synthetic-Year Full Dry Run & Coverage Report ---
        print("[Stage 3/3] Running 70-synthetic-year dry run (35 Easter dates x common/leap)...")
        # Collect all unique lectionary references reached across all 70 synthetic years
        # Base years: 2023 (common) and 2024 (leap); iterate all 35 Easter dates Mar 22..Apr 25
        unique_refs: Set[str] = set()
        synthetic_days_checked = 0

        def lookup_civil_refs(d: dt.date, info: dict) -> List[str]:
            refs: List[str] = []
            mmdd = f"{d.month:02d}-{d.day:02d}"
            base = civil_lect.get("civil_days", {}).get(mmdd)
            sun_ov = civil_lect.get("proper_sundays", {}).get(info.get("lectionary_sunday_key") or "")
            hd_ov = (
                civil_lect.get("proper_holy_days", {}).get(info.get("holy_day_id") or "")
                or civil_lect.get("proper_holy_days", {}).get(info.get("movable_day_id") or "")
            )
            for off_k in ("morning", "evening"):
                for l_k in ("lesson_1", "lesson_2"):
                    r = (
                        (hd_ov or {}).get(off_k, {}).get(l_k)
                        or (sun_ov or {}).get(off_k, {}).get(l_k)
                        or (base or {}).get(off_k, {}).get(l_k)
                    )
                    if r:
                        refs.append(r)
            return refs

        def lookup_1961_refs(d: dt.date, info: dict) -> List[str]:
            refs: List[str] = []
            mmdd = f"{d.month:02d}-{d.day:02d}"
            yr_k = f"year_{info['liturgical_year_1961']}"
            yr_tbl = lit1961_lect.get("years", {}).get(yr_k, {})
            entry = (
                yr_tbl.get(info.get("liturgical_day_key") or "")
                or yr_tbl.get(info.get("movable_day_id") or "")
                or (yr_tbl.get(info.get("sunday_id") or "") if info.get("is_sunday") else None)
                or yr_tbl.get(mmdd)
            )
            hd_ov = (
                lit1961_lect.get("proper_holy_days", {}).get(info.get("holy_day_id") or "")
                or lit1961_lect.get("proper_holy_days", {}).get(info.get("movable_day_id") or "")
            )
            for off_k in ("morning", "evening"):
                for l_k in ("lesson_1", "lesson_2"):
                    r = (hd_ov or {}).get(off_k, {}).get(l_k) or (entry or {}).get(off_k, {}).get(l_k)
                    if r:
                        refs.append(r)
            return refs

        for base_year in (2023, 2024):  # common year & leap year
            days_in_year = 366 if base_year == 2024 else 365
            start = dt.date(base_year, 1, 1)
            for easter_offset in range(35):  # Mar 22 (0) .. Apr 25 (34)
                e_date = dt.date(base_year, 3, 22) + dt.timedelta(days=easter_offset)
                for day_idx in range(days_in_year):
                    d = start + dt.timedelta(days=day_idx)
                    info = resolve_day_liturgy(d, "morning_prayer", easter_override=e_date)
                    synthetic_days_checked += 1
                    for r in lookup_civil_refs(d, info):
                        unique_refs.add(r)
                    for r in lookup_1961_refs(d, info):
                        unique_refs.add(r)

        # Also include every explicitly listed ref in both lectionaries so nothing is skipped
        def walk_lect_refs(obj: Any) -> None:
            if isinstance(obj, dict):
                for k, v in obj.items():
                    if k in ("lesson_1", "lesson_2") and isinstance(v, str):
                        unique_refs.add(v)
                    else:
                        walk_lect_refs(v)

        walk_lect_refs(civil_lect)
        walk_lect_refs(lit1961_lect)

        missing_passages: List[dict] = []
        remaps_applied: List[dict] = []
        apocrypha_fallbacks: List[dict] = []
        half_verse_issues: List[str] = []

        for ref in sorted(unique_refs):
            for tid in db_translations:
                res = probe_passage(conn, tid, ref, versification, manifest_trans_map, dc_books)
                if res["found_verses"] == 0:
                    missing_passages.append({"translation": tid, "ref": ref})
                if res["remaps_applied"]:
                    remaps_applied.append(
                        {"translation": tid, "ref": ref, "remaps": res["remaps_applied"]}
                    )
                if res["fallback_used"]:
                    apocrypha_fallbacks.append(
                        {
                            "translation": tid,
                            "fallback_to": res["effective_translation"],
                            "label": res["fallback_label"],
                            "ref": ref,
                        }
                    )
                half_verse_issues.extend(res["half_verse_errors"])

        for hve in half_verse_issues:
            errors.append(f"Stage 3 Half-Verse: {hve}")

        if missing_passages:
            if allow_partial:
                warnings.append(
                    f"Stage 3 Partial mode: {len(missing_passages)} passage-translation pairs missing in bibles.sqlite"
                )
            else:
                for mp in missing_passages[:30]:
                    errors.append(f"Stage 3 Missing passage: [{mp['translation']}] {mp['ref']}")
                if len(missing_passages) > 30:
                    errors.append(f"Stage 3 Missing passage: ... and {len(missing_passages) - 30} more")

        report = {
            "ok": len(errors) == 0,
            "summary": {
                "translations_checked": db_translations,
                "golden_tests_total": len(golden["cases"]),
                "golden_tests_executed": golden_passed,
                "synthetic_years_simulated": 70,
                "synthetic_days_simulated": synthetic_days_checked,
                "unique_lectionary_refs": len(unique_refs),
                "missing_passage_count": len(missing_passages),
                "versification_remaps_count": len(remaps_applied),
                "apocrypha_fallbacks_count": len(apocrypha_fallbacks),
                "half_verse_error_count": len(half_verse_issues),
            },
            "errors": errors,
            "warnings": warnings,
            "missing_passages": missing_passages,
            "versification_remaps": remaps_applied,
            "apocrypha_fallbacks": apocrypha_fallbacks,
        }

        if report_out:
            report_out.parent.mkdir(parents=True, exist_ok=True)
            report_out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

        return len(errors) == 0, report
    finally:
        conn.close()


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Validate a normalized Devotions 1662 datapack directory")
    parser.add_argument("--data-dir", required=True, type=Path, help="Normalized datapack directory")
    parser.add_argument(
        "--spec-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "spec",
        help="Path to spec/ directory",
    )
    parser.add_argument("--report", type=Path, default=None, help="Output path for coverage_report.json")
    parser.add_argument(
        "--allow-partial",
        action="store_true",
        help="Allow missing passages in Stage 3 (for Phase 1 sample-day slices)",
    )
    args = parser.parse_args(argv)

    ok, report = run_validation(
        data_dir=args.data_dir,
        spec_dir=args.spec_dir,
        report_out=args.report,
        allow_partial=args.allow_partial,
    )

    s = report.get("summary", {})
    print(
        f"[Summary] Translations={s.get('translations_checked')} | "
        f"Golden={s.get('golden_tests_executed')}/{s.get('golden_tests_total')} | "
        f"70-Year Days={s.get('synthetic_days_simulated')} | "
        f"Unique Refs={s.get('unique_lectionary_refs')} | "
        f"Missing={s.get('missing_passage_count')} | "
        f"Remaps={s.get('versification_remaps_count')} | "
        f"Apocrypha Fallbacks={s.get('apocrypha_fallbacks_count')}"
    )
    for w in report.get("warnings", []):
        print(f"  [WARN] {w}")
    for e in report.get("errors", []):
        print(f"  [ERROR] {e}", file=sys.stderr)

    if args.report:
        print(f"[Report] Written to {args.report}")

    if ok:
        print("[PASS] All 3 validation stages succeeded.")
        return 0
    print("[FAIL] Validation failed — build blocked.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
