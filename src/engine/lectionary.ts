import type {
  Civil1662Lectionary,
  LectionarySystem,
  Liturgical1961Lectionary,
  LiturgicalDayInfo,
  OfficeType,
  ScriptureSegment,
} from '../types/datapack.ts';
import { addDays, formatISODate, parseISODate } from './calendar1662.ts';

const SEG_RE = /^(?:(\d+):)?(\d+)([ab])?(?:-(?:(\d+):)?(\d+)([ab])?)?$/;

/**
 * Parses an OSIS-prefixed scripture reference into ordered verse segments.
 * Supports:
 *   - Whole chapters: 'Gen 1', 'Gen 1-2'
 *   - Verse ranges: 'Wis 1:1-15'
 *   - Cross-chapter ranges: 'Gen 1:1-2:3'
 *   - Half-verses: 'John 12:20-36a', 'John 12:36b-50'
 *   - Optional parenthetical ranges: 'Wis 1:1-15,[16-2:5]'
 */
export function parseScriptureRef(
  ref: string,
  includeOptionalBrackets = true,
): { bookId: string; segments: ScriptureSegment[] } {
  const trimmed = ref.trim();
  const spaceIdx = trimmed.indexOf(' ');
  if (spaceIdx <= 0) {
    throw new Error(`Invalid scripture reference: ${ref}`);
  }
  const bookId = trimmed.slice(0, spaceIdx);
  const rest = trimmed.slice(spaceIdx + 1).trim();

  const segments: ScriptureSegment[] = [];
  let currentChapter: number | null = null;

  for (const rawPart of rest.split(/[,;]/)) {
    let part = rawPart.trim();
    if (!part) continue;

    let optional = false;
    if (part.startsWith('[') && part.endsWith(']')) {
      optional = true;
      part = part.slice(1, -1).trim();
    } else if (part.includes('[') || part.includes(']')) {
      optional = true;
      part = part.replace(/[\[\]]/g, '').trim();
    }

    if (optional && !includeOptionalBrackets) {
      continue;
    }

    // Whole chapter(s) e.g. '1' or '1-3'
    if (!part.includes(':') && currentChapter === null) {
      const chMatch = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (chMatch) {
        const c1 = Number(chMatch[1]);
        const c2 = chMatch[2] ? Number(chMatch[2]) : c1;
        currentChapter = c2;
        segments.push({
          bookId,
          startChapter: c1,
          startVerse: 1,
          startHalf: null,
          endChapter: c2,
          endVerse: 999,
          endHalf: null,
          optional,
        });
        continue;
      }
    }

    const m = SEG_RE.exec(part);
    if (!m) {
      throw new Error(`Unable to parse scripture segment '${part}' in '${ref}'`);
    }

    const startChapter: number | null = m[1] ? Number(m[1]) : currentChapter;
    if (startChapter === null) {
      throw new Error(`Missing chapter context for segment '${part}' in '${ref}'`);
    }
    const startVerse = Number(m[2]);
    const startHalf = (m[3] as 'a' | 'b' | undefined) ?? null;
    const endChapter: number = m[4] ? Number(m[4]) : startChapter;
    const endVerse = m[5] ? Number(m[5]) : startVerse;
    const endHalf = m[5] ? ((m[6] as 'a' | 'b' | undefined) ?? null) : startHalf;

    currentChapter = endChapter;
    segments.push({
      bookId,
      startChapter,
      startVerse,
      startHalf,
      endChapter,
      endVerse,
      endHalf,
      optional,
    });
  }

  return { bookId, segments };
}

/**
 * Checks whether Lesson 2 includes Luke 1:39-80 (the Benedictus),
 * in which case 1662 Morning Prayer rubric forces Jubilate Deo instead of Benedictus.
 */
export function lessonContainsLuke1Benedictus(ref: string | null): boolean {
  if (!ref) return false;
  try {
    const { bookId, segments } = parseScriptureRef(ref, true);
    if (bookId !== 'Luke') return false;
    return segments.some((seg) => {
      if (seg.startChapter > 1 || seg.endChapter < 1) return false;
      const startV = seg.startChapter < 1 ? 1 : seg.startVerse;
      const endV = seg.endChapter > 1 ? 80 : seg.endVerse;
      // Overlap with Benedictus (Luke 1:68-79) or rubric range Luke 1:39-80
      return startV <= 79 && endV >= 68;
    });
  } catch {
    return false;
  }
}

export interface ResolvedLessons {
  lesson1: string | null;
  lesson2: string | null;
  system: LectionarySystem;
  year1961?: 1 | 2;
}

/**
 * Independent per-lesson Dual Lectionary Router (Section 5.3).
 *
 * - civil_1662: Resolves lesson_1 and lesson_2 independently!
 *   Ordinary Sundays typically override ONLY lesson_1 while lesson_2 stays on the civil calendar;
 *   Major feasts & holy days may override both; Eve proper lessons override Evening Prayer if configured;
 *   Trinity 26 reads its own table key (`trinity_26`), NEVER reusing Collect Epiphany-borrowing logic.
 * - liturgical_1961: Switches Year I / Year II at Advent 1 Sunday; supports cross-chapter,
 *   optional bracketed verses, and a/b half-verse references.
 */
export function resolveLessons(
  dateISO: string,
  office: OfficeType,
  system: LectionarySystem,
  dayInfo: LiturgicalDayInfo,
  civil1662: Civil1662Lectionary,
  lit1961: Liturgical1961Lectionary,
): ResolvedLessons {
  if (office !== 'morning_prayer' && office !== 'evening_prayer') {
    return { lesson1: null, lesson2: null, system };
  }

  const offKey = office === 'morning_prayer' ? 'morning' : 'evening';
  const mmdd = dateISO.slice(5); // 'MM-DD'

  // Check Eve proper lessons independently if First Evensong
  let eveOverride: { lesson_1?: string; lesson_2?: string } | undefined;
  if (office === 'evening_prayer' && dayInfo.isFirstEvensong) {
    const tomISO = formatISODate(addDays(parseISODate(dateISO), 1));
    const eveMap = system === 'civil_1662' ? civil1662.proper_eves : lit1961.proper_eves;
    eveOverride = eveMap?.[dayInfo.collectOfTheDay] ?? eveMap?.[tomISO.slice(5)];
  }

  if (system === 'civil_1662') {
    const base = civil1662.civil_days?.[mmdd]?.[offKey];
    const sundayOv = dayInfo.lectionarySundayKey
      ? civil1662.proper_sundays?.[dayInfo.lectionarySundayKey]?.[offKey]
      : undefined;
    const holyOv =
      (dayInfo.holyDayId ? civil1662.proper_holy_days?.[dayInfo.holyDayId]?.[offKey] : undefined) ??
      (dayInfo.movableDayId ? civil1662.proper_holy_days?.[dayInfo.movableDayId]?.[offKey] : undefined);

    // Resolve each lesson independently (Eve -> Holy/Movable Day -> Proper Sunday -> Civil Calendar)
    const lesson1 =
      eveOverride?.lesson_1 ??
      holyOv?.lesson_1 ??
      sundayOv?.lesson_1 ??
      base?.lesson_1 ??
      null;

    const lesson2 =
      eveOverride?.lesson_2 ??
      holyOv?.lesson_2 ??
      sundayOv?.lesson_2 ??
      base?.lesson_2 ??
      null;

    return { lesson1, lesson2, system };
  }

  // 1961 Two-Year Church Year Lectionary (Appendix IV)
  const yearKey = dayInfo.liturgicalYear1961 === 1 ? 'year_1' : 'year_2';
  const yearTable = lit1961.years?.[yearKey] ?? {};

  // Priority: canonical liturgical day key (Sunday or Church Year weekday, e.g. lent_2_wed / good_friday),
  // then movableDayId alias (e.g. monday_before_easter), then Sunday ID, then civil MM-DD fallback.
  const entry =
    (dayInfo.liturgicalDayKey ? yearTable[dayInfo.liturgicalDayKey] : undefined) ??
    (dayInfo.movableDayId ? yearTable[dayInfo.movableDayId] : undefined) ??
    (dayInfo.isSunday && dayInfo.sundayId ? yearTable[dayInfo.sundayId] : undefined) ??
    yearTable[mmdd];

  const holyOv =
    (dayInfo.holyDayId ? lit1961.proper_holy_days?.[dayInfo.holyDayId]?.[offKey] : undefined) ??
    (dayInfo.movableDayId ? lit1961.proper_holy_days?.[dayInfo.movableDayId]?.[offKey] : undefined);

  const lesson1 = eveOverride?.lesson_1 ?? holyOv?.lesson_1 ?? entry?.[offKey]?.lesson_1 ?? null;
  const lesson2 = eveOverride?.lesson_2 ?? holyOv?.lesson_2 ?? entry?.[offKey]?.lesson_2 ?? null;

  return {
    lesson1,
    lesson2,
    system,
    year1961: dayInfo.liturgicalYear1961,
  };
}
