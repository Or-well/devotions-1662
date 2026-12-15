import type {
  BilingualString,
  CalendarConfig,
  HolyDayDef,
  LiturgicalColor,
  LiturgicalDayInfo,
  OfficeType,
  PsalmSelection,
} from '../types/datapack.ts';

// 1662 30-day Psalter course (Day 31 repeats Day 30; February stops at 28/29)
export const PSALTER_30_DAY: Record<number, { morning: number[]; evening: number[] }> = {
  1: { morning: [1, 2, 3, 4, 5], evening: [6, 7, 8] },
  2: { morning: [9, 10, 11], evening: [12, 13, 14] },
  3: { morning: [15, 16, 17], evening: [18] },
  4: { morning: [19, 20, 21], evening: [22, 23] },
  5: { morning: [24, 25, 26], evening: [27, 28, 29] },
  6: { morning: [30, 31], evening: [32, 33, 34] },
  7: { morning: [35, 36], evening: [37] },
  8: { morning: [38, 39, 40], evening: [41, 42, 43] },
  9: { morning: [44, 45, 46], evening: [47, 48, 49] },
  10: { morning: [50, 51, 52], evening: [53, 54, 55] },
  11: { morning: [56, 57, 58], evening: [59, 60, 61] },
  12: { morning: [62, 63, 64], evening: [65, 66, 67] },
  13: { morning: [68], evening: [69, 70] },
  14: { morning: [71, 72], evening: [73, 74] },
  15: { morning: [75, 76, 77], evening: [78] },
  16: { morning: [79, 80, 81], evening: [82, 83, 84, 85] },
  17: { morning: [86, 87, 88], evening: [89] },
  18: { morning: [90, 91, 92], evening: [93, 94] },
  19: { morning: [95, 96, 97], evening: [98, 99, 100, 101] },
  20: { morning: [102, 103], evening: [104] },
  21: { morning: [105], evening: [106] },
  22: { morning: [107], evening: [108, 109] },
  23: { morning: [110, 111, 112, 113], evening: [114, 115] },
  24: { morning: [116, 117, 118], evening: [119] },
  25: { morning: [119], evening: [119] },
  26: { morning: [119], evening: [119] },
  27: { morning: [120, 121, 122, 123, 124, 125], evening: [126, 127, 128, 129, 130, 131] },
  28: { morning: [132, 133, 134, 135], evening: [136, 137, 138] },
  29: { morning: [139, 140, 141], evening: [142, 143] },
  30: { morning: [144, 145, 146], evening: [147, 148, 149, 150] },
};

// Traditional 1662 BCP 5-part division of Psalm 119 (Days 24 Evening through 26 Evening)
export const PSALM_119_DIVISIONS: Record<string, { startVerse: number; endVerse: number }> = {
  '24:evening': { startVerse: 1, endVerse: 32 },
  '25:morning': { startVerse: 33, endVerse: 72 },
  '25:evening': { startVerse: 73, endVerse: 104 },
  '26:morning': { startVerse: 105, endVerse: 144 },
  '26:evening': { startVerse: 145, endVerse: 176 },
};

export function formatPsalmSelection(sel: PsalmSelection): string {
  if (sel.startVerse != null && sel.endVerse != null) {
    return `${sel.number}:${sel.startVerse}-${sel.endVerse}`;
  }
  return String(sel.number);
}

export function psalmSelectionToScriptureRef(sel: PsalmSelection): string {
  if (sel.startVerse != null && sel.endVerse != null) {
    return `Ps ${sel.number}:${sel.startVerse}-${sel.endVerse}`;
  }
  return `Ps ${sel.number}`;
}

// Six 1662 Major Feasts with Proper Psalms
export const PROPER_PSALMS: Record<string, { morning: number[]; evening: number[] }> = {
  christmas: { morning: [19, 45, 85], evening: [89, 110, 132] },
  ash_wednesday: { morning: [6, 32, 38], evening: [102, 130, 143] },
  good_friday: { morning: [22, 40, 54], evening: [69, 88] },
  easter_day: { morning: [2, 57, 111], evening: [113, 114, 118] },
  ascension_day: { morning: [8, 15, 21], evening: [24, 47, 108] },
  whitsunday: { morning: [48, 68], evening: [104, 145] },
};

// Traditional Compline Psalms (1928 Proposed BCP)
export const COMPLINE_PSALMS = [4, 31, 91, 134];

// 13 Feasts on which the Athanasian Creed replaces the Apostles' Creed at Morning Prayer
export const DEFAULT_ATHANASIAN_FEASTS = new Set<string>([
  'christmas',
  'epiphany',
  'st_matthias',
  'easter_day',
  'ascension_day',
  'whitsunday',
  'st_john_baptist',
  'st_james',
  'st_bartholomew',
  'st_matthew',
  'st_simon_and_st_jude',
  'st_andrew',
  'trinity_sunday',
]);

// Built-in 1662 Red-Letter Fixed Holy Days (can be extended/overridden by 1662_calendar.json)
const DEFAULT_HOLY_DAYS: HolyDayDef[] = [
  { id: 'circumcision', month: 1, day: 1, name: { en: 'The Circumcision of Christ', zh: '耶稣受割礼日' }, rank: 'red_letter', color: 'white', has_eve: false, collect_id: 'circumcision', precedence: 60, on_clash: 'commemorate' },
  { id: 'epiphany', month: 1, day: 6, name: { en: 'The Epiphany', zh: '显现节' }, rank: 'principal', color: 'white', has_eve: true, athanasian_creed: true, collect_id: 'epiphany', precedence: 95, on_clash: 'supersede' },
  { id: 'conversion_of_st_paul', month: 1, day: 25, name: { en: 'Conversion of St. Paul', zh: '圣保罗归主日' }, rank: 'red_letter', color: 'white', has_eve: false, collect_id: 'conversion_of_st_paul', precedence: 55, on_clash: 'commemorate' },
  { id: 'purification', month: 2, day: 2, name: { en: 'Purification of St. Mary the Virgin', zh: '献主节（圣母行洁净礼日）' }, rank: 'red_letter', color: 'white', has_eve: true, collect_id: 'purification', precedence: 65, on_clash: 'commemorate' },
  { id: 'st_matthias', month: 2, day: 24, name: { en: 'St. Matthias, Apostle', zh: '圣马提亚日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_matthias', precedence: 60, on_clash: 'commemorate' },
  { id: 'annunciation', month: 3, day: 25, name: { en: 'Annunciation of the Blessed Virgin Mary', zh: '圣母领报节' }, rank: 'red_letter', color: 'white', has_eve: true, collect_id: 'annunciation', precedence: 70, on_clash: 'transfer' },
  { id: 'st_mark', month: 4, day: 25, name: { en: 'St. Mark, Evangelist', zh: '圣马可日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'st_mark', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_philip_and_st_james', month: 5, day: 1, name: { en: 'St. Philip and St. James, Apostles', zh: '圣腓力与圣雅各日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'st_philip_and_st_james', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_barnabas', month: 6, day: 11, name: { en: 'St. Barnabas, Apostle', zh: '圣巴拿巴日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'st_barnabas', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_john_baptist', month: 6, day: 24, name: { en: 'Nativity of St. John Baptist', zh: '圣约翰洗者诞辰日' }, rank: 'red_letter', color: 'white', has_eve: true, athanasian_creed: true, collect_id: 'st_john_baptist', precedence: 65, on_clash: 'commemorate' },
  { id: 'st_peter', month: 6, day: 29, name: { en: 'St. Peter, Apostle', zh: '圣彼得日' }, rank: 'red_letter', color: 'red', has_eve: true, collect_id: 'st_peter', precedence: 65, on_clash: 'commemorate' },
  { id: 'st_james', month: 7, day: 25, name: { en: 'St. James, Apostle', zh: '圣雅各日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_james', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_bartholomew', month: 8, day: 24, name: { en: 'St. Bartholomew, Apostle', zh: '圣巴多罗买日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_bartholomew', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_matthew', month: 9, day: 21, name: { en: 'St. Matthew, Apostle', zh: '圣马太日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_matthew', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_michael', month: 9, day: 29, name: { en: 'St. Michael and All Angels', zh: '圣米迦勒与诸天使日' }, rank: 'red_letter', color: 'white', has_eve: false, collect_id: 'st_michael', precedence: 65, on_clash: 'commemorate' },
  { id: 'st_luke', month: 10, day: 18, name: { en: 'St. Luke, Evangelist', zh: '圣路加日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'st_luke', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_simon_and_st_jude', month: 10, day: 28, name: { en: 'St. Simon and St. Jude, Apostles', zh: '圣西门与圣犹大日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_simon_and_st_jude', precedence: 60, on_clash: 'commemorate' },
  { id: 'all_saints', month: 11, day: 1, name: { en: "All Saints' Day", zh: '诸圣日' }, rank: 'principal', color: 'white', has_eve: true, collect_id: 'all_saints', precedence: 90, on_clash: 'supersede' },
  { id: 'st_andrew', month: 11, day: 30, name: { en: 'St. Andrew, Apostle', zh: '圣安德烈日' }, rank: 'red_letter', color: 'red', has_eve: true, athanasian_creed: true, collect_id: 'st_andrew', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_thomas', month: 12, day: 21, name: { en: 'St. Thomas, Apostle', zh: '圣多马日' }, rank: 'red_letter', color: 'red', has_eve: true, collect_id: 'st_thomas', precedence: 60, on_clash: 'commemorate' },
  { id: 'christmas', month: 12, day: 25, name: { en: 'Christmas Day', zh: '圣诞节' }, rank: 'principal', color: 'white', has_eve: true, athanasian_creed: true, collect_id: 'christmas', precedence: 100, on_clash: 'supersede' },
  { id: 'st_stephen', month: 12, day: 26, name: { en: 'St. Stephen, Martyr', zh: '圣司提反日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'st_stephen', precedence: 60, on_clash: 'commemorate' },
  { id: 'st_john_evangelist', month: 12, day: 27, name: { en: 'St. John, Evangelist', zh: '圣约翰使徒日' }, rank: 'red_letter', color: 'white', has_eve: false, collect_id: 'st_john_evangelist', precedence: 60, on_clash: 'commemorate' },
  { id: 'holy_innocents', month: 12, day: 28, name: { en: 'The Holy Innocents', zh: '诸婴孩殉道日' }, rank: 'red_letter', color: 'red', has_eve: false, collect_id: 'holy_innocents', precedence: 60, on_clash: 'commemorate' },
];

const SEASON_LABELS: Record<LiturgicalDayInfo['season'], BilingualString> = {
  advent: { en: 'Advent', zh: '将临期' },
  christmas: { en: 'Christmastide', zh: '圣诞期' },
  epiphany: { en: 'Epiphanytide', zh: '显现期' },
  pre_lent: { en: 'Pre-Lent', zh: '大斋前主日' },
  lent: { en: 'Lent', zh: '大斋期' },
  easter: { en: 'Eastertide', zh: '复活期' },
  ascension: { en: 'Ascensiontide', zh: '升天期' },
  whitsuntide: { en: 'Whitsuntide', zh: '圣灵降临期' },
  trinity: { en: 'Trinity Season', zh: '三一期' },
};

// Pure UTC date utilities to prevent local timezone DST glitches
export function makeUtcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return makeUtcDate(y, m, d);
}

export function formatISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function diffDays(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

/**
 * Anonymous Gregorian Computus algorithm for Easter Sunday.
 */
export function computeEaster(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeUtcDate(year, month, day);
}

/**
 * First Sunday in Advent: 4th Sunday before Christmas Day (nearest Sunday to Nov 30).
 */
export function computeAdventSunday(year: number): Date {
  const dec25 = makeUtcDate(year, 12, 25);
  const dow = dec25.getUTCDay(); // 0=Sun..6=Sat
  const sunday4 = addDays(dec25, -(dow === 0 ? 7 : dow));
  return addDays(sunday4, -21);
}

/**
 * Section 7.2(1): Auto-select office by local clock & handle cross-midnight Compline.
 * - 04:00–13:59 -> Morning Prayer (today)
 * - 14:00–20:59 -> Evening Prayer (today)
 * - 21:00–23:59 -> Compline (today)
 * - 00:00–03:59 -> Compline (yesterday, with isPreviousNightCompline = true)
 */
export function resolveDefaultOfficeAndDate(now: Date = new Date()): {
  dateISO: string;
  office: OfficeType;
  isPreviousNightCompline: boolean;
} {
  const h = now.getHours();
  const localToday = makeUtcDate(now.getFullYear(), now.getMonth() + 1, now.getDate());

  if (h >= 4 && h < 14) {
    return { dateISO: formatISODate(localToday), office: 'morning_prayer', isPreviousNightCompline: false };
  }
  if (h >= 14 && h < 21) {
    return { dateISO: formatISODate(localToday), office: 'evening_prayer', isPreviousNightCompline: false };
  }
  if (h >= 21) {
    return { dateISO: formatISODate(localToday), office: 'compline', isPreviousNightCompline: false };
  }
  // 00:00–03:59 -> Yesterday's Compline
  const yesterday = addDays(localToday, -1);
  return { dateISO: formatISODate(yesterday), office: 'compline', isPreviousNightCompline: true };
}

function buildHolyDayMap(calConfig?: CalendarConfig): Map<string, HolyDayDef> {
  const map = new Map<string, HolyDayDef>();
  for (const hd of DEFAULT_HOLY_DAYS) {
    map.set(`${hd.month}-${hd.day}`, hd);
  }
  if (calConfig?.holy_days) {
    for (const hd of calConfig.holy_days) {
      map.set(`${hd.month}-${hd.day}`, hd);
    }
  }
  return map;
}

const ORDINALS_EN = [
  '', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth',
  'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth',
  'Eighteenth', 'Nineteenth', 'Twentieth', 'Twenty-first', 'Twenty-second', 'Twenty-third',
  'Twenty-fourth', 'Twenty-fifth', 'Twenty-sixth', 'Twenty-seventh',
];

const ORDINALS_ZH = [
  '', '第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九', '第十',
  '第十一', '第十二', '第十三', '第十四', '第十五', '第十六', '第十七', '第十八', '第十九',
  '第二十', '第二十一', '第二十二', '第二十三', '第二十四', '第二十五', '第二十六', '第二十七',
];

interface ResolvedHolyDay {
  def: HolyDayDef;
  transferredFrom?: string | null;
}

/**
 * Resolves fixed & transferred Holy Days for a given civil year.
 * Any red-letter/principal Holy Day configured with `on_clash === 'transfer'`
 * (e.g., Annunciation on Mar 25) that collides with a protected feast/season
 * (Holy Week through the First Sunday after Easter, Ash Wednesday, Advent 1,
 * Ascension, Whitsunday, Trinity Sunday, Christmas) is transferred to the first
 * open weekday following the protected period (for Holy Week/Easter Week:
 * Monday after the First Sunday after Easter, i.e., Easter + 8 days).
 */
function buildYearHolyDaySchedule(
  year: number,
  holyDayMap: Map<string, HolyDayDef>,
  easterOverride?: Date,
): Map<string, ResolvedHolyDay> {
  const easter = easterOverride && easterOverride.getUTCFullYear() === year ? easterOverride : computeEaster(year);
  const advCur = computeAdventSunday(year);
  const ashWed = addDays(easter, -46);
  const palmSun = addDays(easter, -7);
  const easterOctaveEnd = addDays(easter, 7); // First Sunday after Easter (Low Sunday)
  const ascension = addDays(easter, 39);
  const whitsunday = addDays(easter, 49);
  const trinity = addDays(easter, 56);
  const dec25 = makeUtcDate(year, 12, 25);

  const isProtectedDate = (d: Date, selfId?: string): boolean => {
    if (d >= palmSun && d <= easterOctaveEnd) return true;
    if (diffDays(d, ashWed) === 0) return true;
    if (diffDays(d, ascension) === 0) return true;
    if (diffDays(d, whitsunday) === 0) return true;
    if (diffDays(d, trinity) === 0) return true;
    if (diffDays(d, advCur) === 0) return true;
    if (diffDays(d, dec25) === 0 && selfId !== 'christmas') return true;
    return false;
  };

  const schedule = new Map<string, ResolvedHolyDay>();
  const toTransfer: Array<{ origDate: Date; def: HolyDayDef }> = [];

  for (const [key, def] of holyDayMap.entries()) {
    const origDate = makeUtcDate(year, def.month, def.day);
    if (def.rank !== 'black_letter' && def.on_clash === 'transfer' && isProtectedDate(origDate, def.id)) {
      toTransfer.push({ origDate, def });
    } else {
      schedule.set(key, { def, transferredFrom: null });
    }
  }

  for (const { origDate, def } of toTransfer) {
    let candidate =
      origDate >= palmSun && origDate <= easterOctaveEnd
        ? addDays(easter, 8) // Monday after First Sunday after Easter
        : addDays(origDate, 1);

    // Find first open weekday (not Sunday, not protected, no existing red-letter/principal feast)
    for (let guard = 0; guard < 30; guard++) {
      const cKey = `${candidate.getUTCMonth() + 1}-${candidate.getUTCDate()}`;
      const existing = schedule.get(cKey);
      const occupied = Boolean(existing && existing.def.rank !== 'black_letter');
      if (candidate.getUTCDay() !== 0 && !isProtectedDate(candidate) && !occupied) {
        const origMmDd = `${String(def.month).padStart(2, '0')}-${String(def.day).padStart(2, '0')}`;
        schedule.set(cKey, { def, transferredFrom: origMmDd });
        break;
      }
      candidate = addDays(candidate, 1);
    }
  }

  return schedule;
}

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

interface BaseDayClassification {
  season: LiturgicalDayInfo['season'];
  liturgicalColor: LiturgicalColor;
  dayTitle: BilingualString;
  sundayId: string | null;
  holyDay: HolyDayDef | null;
  movableDayId: string | null;
  liturgicalDayKey: string;
  transferredFrom: string | null;
  collectOfTheDay: string;
  seasonalCollects: string[];
  commemorations: string[];
  lectionarySundayKey: string | null;
  properPsalmKey: string | null;
  isSunday: boolean;
  isEasterDay: boolean;
  isAscension: boolean;
  isWhitsunday: boolean;
  isTrinitySunday: boolean;
}

function classifyBaseDate(d: Date, holyDayMap: Map<string, HolyDayDef>, easterOverride?: Date): BaseDayClassification {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const dow = d.getUTCDay(); // 0=Sun
  const dowKey = WEEKDAY_KEYS[dow];
  const mmdd = `${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const isSunday = dow === 0;
  const lastSunday = addDays(d, -dow);

  const easter = easterOverride && easterOverride.getUTCFullYear() === y ? easterOverride : computeEaster(y);
  const advCur = computeAdventSunday(y);
  const sept = addDays(easter, -63);
  const sex = addDays(easter, -56);
  const quin = addDays(easter, -49);
  const ashWed = addDays(easter, -46);
  const palmSun = addDays(easter, -7);
  const goodFri = addDays(easter, -2);
  const ascension = addDays(easter, 39);
  const whitsunday = addDays(easter, 49);
  const trinity = addDays(easter, 56);

  const dec25 = makeUtcDate(y, 12, 25);
  const jan1 = makeUtcDate(y, 1, 1);
  const jan6 = makeUtcDate(y, 1, 6);

  const yearSchedule = buildYearHolyDaySchedule(y, holyDayMap, easterOverride);
  const resolvedHd = yearSchedule.get(`${m}-${day}`) ?? null;
  const holyDay = resolvedHd?.def ?? null;
  const transferredFrom = resolvedHd?.transferredFrom ?? null;

  let season: LiturgicalDayInfo['season'] = 'trinity';
  let liturgicalColor: LiturgicalColor = 'green';
  let sundayId: string | null = null;
  let movableDayId: string | null = null;
  let liturgicalDayKey: string = mmdd;
  let collectOfTheDay = 'trinity_1';
  let lectionarySundayKey: string | null = null;
  let properPsalmKey: string | null = null;
  let dayTitle: BilingualString = { en: 'Ordinary Day', zh: '常年期平日' };

  if (d >= advCur && d < dec25) {
    season = 'advent';
    liturgicalColor = 'purple';
    const wk = Math.floor(diffDays(d, advCur) / 7) + 1;
    sundayId = `advent_${wk}`;
    liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
    collectOfTheDay = sundayId;
    lectionarySundayKey = isSunday ? sundayId : null;
    dayTitle = isSunday
      ? { en: `${ORDINALS_EN[wk]} Sunday in Advent`, zh: `将临期${ORDINALS_ZH[wk]}主日` }
      : { en: `Advent Week ${wk}`, zh: `将临期第${wk}周` };
  } else if (d >= dec25 || d < jan6) {
    season = 'christmas';
    liturgicalColor = 'white';
    liturgicalDayKey = mmdd;
    if (m === 12 && day === 25) {
      collectOfTheDay = 'christmas';
      properPsalmKey = 'christmas';
      liturgicalDayKey = 'christmas';
      dayTitle = { en: 'Christmas Day', zh: '圣诞节' };
    } else if (d >= jan1 && d < jan6) {
      collectOfTheDay = 'circumcision';
      dayTitle = m === 1 && day === 1
        ? { en: 'The Circumcision of Christ', zh: '耶稣受割礼日' }
        : { en: 'After Circumcision', zh: '圣诞期平日' };
    } else {
      collectOfTheDay = 'christmas';
      dayTitle = { en: 'Christmastide', zh: '圣诞八日期' };
    }
  } else if (d >= jan6 && d < sept) {
    season = 'epiphany';
    liturgicalColor = d <= makeUtcDate(y, 1, 13) ? 'white' : 'green';
    const jan6Dow = jan6.getUTCDay();
    const firstSunAfterEpiph = addDays(jan6, 7 - jan6Dow);
    if (d < firstSunAfterEpiph) {
      collectOfTheDay = 'epiphany';
      liturgicalDayKey = m === 1 && day === 6 ? 'epiphany' : mmdd;
      dayTitle = m === 1 && day === 6
        ? { en: 'The Epiphany', zh: '显现节' }
        : { en: 'Epiphany Octave', zh: '显现期平日' };
    } else {
      const wk = Math.floor(diffDays(d, firstSunAfterEpiph) / 7) + 1;
      sundayId = `epiphany_${wk}`;
      liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
      collectOfTheDay = sundayId;
      lectionarySundayKey = isSunday ? sundayId : null;
      dayTitle = isSunday
        ? { en: `${ORDINALS_EN[wk]} Sunday after Epiphany`, zh: `显现后${ORDINALS_ZH[wk]}主日` }
        : { en: `After Epiphany ${wk}`, zh: `显现后第${wk}周` };
    }
  } else if (d >= sept && d < ashWed) {
    season = 'pre_lent';
    liturgicalColor = 'purple';
    if (d < sex) {
      sundayId = 'septuagesima';
      dayTitle = { en: 'Septuagesima', zh: '七旬主日' };
    } else if (d < quin) {
      sundayId = 'sexagesima';
      dayTitle = { en: 'Sexagesima', zh: '六旬主日' };
    } else {
      sundayId = 'quinquagesima';
      dayTitle = { en: 'Quinquagesima', zh: '五旬主日' };
    }
    liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
    collectOfTheDay = sundayId;
    lectionarySundayKey = isSunday ? sundayId : null;
  } else if (d >= ashWed && d < easter) {
    season = 'lent';
    const relEaster = diffDays(d, easter);
    liturgicalColor = diffDays(d, goodFri) === 0 ? 'black' : 'purple';
    if (diffDays(d, ashWed) === 0) {
      movableDayId = 'ash_wednesday';
      liturgicalDayKey = 'ash_wednesday';
      collectOfTheDay = 'ash_wednesday';
      properPsalmKey = 'ash_wednesday';
      dayTitle = { en: 'Ash Wednesday', zh: '圣灰星期三' };
    } else if (diffDays(d, goodFri) === 0) {
      movableDayId = 'good_friday';
      liturgicalDayKey = 'good_friday';
      collectOfTheDay = 'good_friday';
      properPsalmKey = 'good_friday';
      dayTitle = { en: 'Good Friday', zh: '受难节' };
    } else if (d >= palmSun) {
      sundayId = 'palm_sunday';
      collectOfTheDay = 'palm_sunday';
      lectionarySundayKey = isSunday ? 'palm_sunday' : null;
      if (isSunday) {
        liturgicalDayKey = 'palm_sunday';
        dayTitle = { en: 'Palm Sunday (Sunday Next Before Easter)', zh: '棕枝主日（圣周主日）' };
      } else if (relEaster === -6) {
        movableDayId = 'monday_before_easter';
        liturgicalDayKey = 'holy_week_mon';
        dayTitle = { en: 'Monday before Easter', zh: '圣周星期一' };
      } else if (relEaster === -5) {
        movableDayId = 'tuesday_before_easter';
        liturgicalDayKey = 'holy_week_tue';
        dayTitle = { en: 'Tuesday before Easter', zh: '圣周星期二' };
      } else if (relEaster === -4) {
        movableDayId = 'wednesday_before_easter';
        liturgicalDayKey = 'holy_week_wed';
        dayTitle = { en: 'Wednesday before Easter', zh: '圣周星期三' };
      } else if (relEaster === -3) {
        movableDayId = 'thursday_before_easter';
        liturgicalDayKey = 'maundy_thursday';
        dayTitle = { en: 'Thursday before Easter (Maundy Thursday)', zh: '圣周星期四（设立圣餐日）' };
      } else if (relEaster === -1) {
        movableDayId = 'easter_even';
        liturgicalDayKey = 'easter_even';
        dayTitle = { en: 'Easter Even', zh: '圣周星期六（复活前夕）' };
      } else {
        liturgicalDayKey = `holy_week_${dowKey}`;
        dayTitle = { en: 'Holy Week', zh: '圣周' };
      }
    } else {
      const lent1 = addDays(ashWed, 4);
      if (d < lent1) {
        collectOfTheDay = 'ash_wednesday';
        liturgicalDayKey = `ash_wednesday_${dowKey}`;
        dayTitle = { en: 'After Ash Wednesday', zh: '圣灰日后平日' };
      } else {
        const wk = Math.floor(diffDays(d, lent1) / 7) + 1;
        sundayId = `lent_${wk}`;
        liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
        collectOfTheDay = sundayId;
        lectionarySundayKey = isSunday ? sundayId : null;
        dayTitle = isSunday
          ? { en: `${ORDINALS_EN[wk]} Sunday in Lent`, zh: `大斋期${ORDINALS_ZH[wk]}主日` }
          : { en: `Lent Week ${wk}`, zh: `大斋期第${wk}周` };
      }
    }
  } else if (d >= easter && d < ascension) {
    season = 'easter';
    liturgicalColor = 'white';
    const relEaster = diffDays(d, easter);
    if (relEaster === 0) {
      sundayId = 'easter_day';
      liturgicalDayKey = 'easter_day';
      collectOfTheDay = 'easter_day';
      properPsalmKey = 'easter_day';
      lectionarySundayKey = 'easter_day';
      dayTitle = { en: 'Easter Day', zh: '复活节' };
    } else {
      const wk = Math.floor(diffDays(lastSunday, easter) / 7);
      sundayId = wk === 0 ? 'easter_day' : `easter_${wk}`;
      collectOfTheDay = sundayId;
      lectionarySundayKey = isSunday ? sundayId : null;
      if (relEaster === 1) {
        movableDayId = 'easter_monday';
        liturgicalDayKey = 'easter_mon';
        dayTitle = { en: 'Monday in Easter Week', zh: '复活节后星期一' };
      } else if (relEaster === 2) {
        movableDayId = 'easter_tuesday';
        liturgicalDayKey = 'easter_tue';
        dayTitle = { en: 'Tuesday in Easter Week', zh: '复活节后星期二' };
      } else if (wk === 0) {
        liturgicalDayKey = `easter_${dowKey}`;
        dayTitle = { en: 'Easter Week', zh: '复活八日期' };
      } else {
        liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
        dayTitle = isSunday
          ? { en: `${ORDINALS_EN[wk]} Sunday after Easter`, zh: `复活后${ORDINALS_ZH[wk]}主日` }
          : { en: `Eastertide Week ${wk}`, zh: `复活后第${wk}周` };
      }
    }
  } else if (d >= ascension && d < whitsunday) {
    season = 'ascension';
    liturgicalColor = 'white';
    if (diffDays(d, ascension) === 0) {
      movableDayId = 'ascension_day';
      liturgicalDayKey = 'ascension_day';
      collectOfTheDay = 'ascension_day';
      properPsalmKey = 'ascension_day';
      dayTitle = { en: 'Ascension Day', zh: '升天节' };
    } else {
      const sunAfterAsc = addDays(ascension, 3);
      if (d < sunAfterAsc) {
        collectOfTheDay = 'ascension_day';
        liturgicalDayKey = `ascension_${dowKey}`;
        dayTitle = { en: 'Ascensiontide', zh: '升天节后平日' };
      } else {
        sundayId = 'sunday_after_ascension';
        liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
        collectOfTheDay = sundayId;
        lectionarySundayKey = isSunday ? sundayId : null;
        dayTitle = { en: 'Sunday after Ascension Day', zh: '升天节后主日' };
      }
    }
  } else if (d >= whitsunday && d < trinity) {
    season = 'whitsuntide';
    liturgicalColor = 'red';
    sundayId = 'whitsunday';
    collectOfTheDay = 'whitsunday';
    const relWhit = diffDays(d, whitsunday);
    if (relWhit === 0) {
      properPsalmKey = 'whitsunday';
      liturgicalDayKey = 'whitsunday';
    } else if (relWhit === 1) {
      movableDayId = 'whitsun_monday';
      liturgicalDayKey = 'whitsun_mon';
    } else if (relWhit === 2) {
      movableDayId = 'whitsun_tuesday';
      liturgicalDayKey = 'whitsun_tue';
    } else {
      liturgicalDayKey = `whitsun_${dowKey}`;
    }
    lectionarySundayKey = isSunday ? 'whitsunday' : null;
    dayTitle = isSunday
      ? { en: 'Whitsunday (Pentecost)', zh: '圣灵降临节' }
      : relWhit === 1
        ? { en: 'Monday in Whitsun Week', zh: '圣灵降临后星期一' }
        : relWhit === 2
          ? { en: 'Tuesday in Whitsun Week', zh: '圣灵降临后星期二' }
          : { en: 'Whitsun Week', zh: '圣灵降临周' };
  } else {
    season = 'trinity';
    const isTrin = diffDays(d, trinity) === 0;
    liturgicalColor = isTrin ? 'white' : 'green';
    if (isTrin || diffDays(lastSunday, trinity) === 0) {
      sundayId = 'trinity_sunday';
      liturgicalDayKey = isTrin ? 'trinity_sunday' : `trinity_sunday_${dowKey}`;
      collectOfTheDay = 'trinity_sunday';
      lectionarySundayKey = isSunday ? 'trinity_sunday' : null;
      dayTitle = isTrin
        ? { en: 'Trinity Sunday', zh: '圣三一主日' }
        : { en: 'Week of Trinity Sunday', zh: '三一主日周' };
    } else {
      const sunBeforeAdv = addDays(advCur, -7);
      const totalTrinity = Math.floor(diffDays(sunBeforeAdv, trinity) / 7); // 22..27
      const wk = Math.floor(diffDays(lastSunday, trinity) / 7);
      if (diffDays(lastSunday, sunBeforeAdv) === 0) {
        // Stir-up Sunday ALWAYS uses Trinity 25 collect!
        sundayId = 'sunday_next_before_advent';
        liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
        collectOfTheDay = 'trinity_25';
        lectionarySundayKey = isSunday ? `trinity_${wk}` : null;
        dayTitle = isSunday
          ? { en: 'Sunday Next Before Advent (Stir-up Sunday)', zh: '将临期前主日（激发主日）' }
          : { en: 'Week Before Advent', zh: '将临期前平日' };
      } else {
        sundayId = `trinity_${wk}`;
        liturgicalDayKey = isSunday ? sundayId : `${sundayId}_${dowKey}`;
        lectionarySundayKey = isSunday ? sundayId : null;
        if (totalTrinity >= 26 && wk >= 25) {
          // 1662 overflow rubric: borrow unused Epiphany 5/6 collects for Trinity 25/26
          const overflowCount = totalTrinity - 25;
          const offset = wk - 25;
          const epiphNum = 6 - (overflowCount - 1 - offset);
          collectOfTheDay = `epiphany_${epiphNum}`;
        } else {
          collectOfTheDay = `trinity_${wk}`;
        }
        dayTitle = isSunday
          ? { en: `${ORDINALS_EN[wk] || wk} Sunday after Trinity`, zh: `三一后${ORDINALS_ZH[wk] || `第${wk}`}主日` }
          : { en: `After Trinity ${wk}`, zh: `三一后第${wk}周` };
      }
    }
  }

  // Occurrence / Clash Precedence with Fixed & Transferred Holy Days
  const commemorations: string[] = [];
  const principalFixedProtected = new Set([
    'easter_day',
    'good_friday',
    'ash_wednesday',
    'whitsunday',
    'trinity_sunday',
    'ascension_day',
  ]);

  if (holyDay && holyDay.rank !== 'black_letter') {
    const protectedPrincipal =
      principalFixedProtected.has(collectOfTheDay) ||
      (isSunday && (sundayId === 'advent_1' || sundayId === 'palm_sunday'));

    if (protectedPrincipal) {
      if (holyDay.on_clash !== 'omit') {
        commemorations.push(holyDay.collect_id);
      }
    } else {
      if (isSunday && sundayId && collectOfTheDay !== holyDay.collect_id) {
        commemorations.push(collectOfTheDay);
      }
      collectOfTheDay = holyDay.collect_id;
      liturgicalColor = holyDay.color;
      dayTitle = transferredFrom
        ? {
            en: `${holyDay.name.en ?? holyDay.id} (Transferred)`,
            zh: `${holyDay.name.zh ?? holyDay.name.en ?? holyDay.id}（移日）`,
          }
        : holyDay.name;
    }
  }

  // Seasonal appended collects (Advent 1 throughout Advent; Ash Wednesday throughout Lent)
  const seasonalCollects: string[] = [];
  if (season === 'advent' && collectOfTheDay !== 'advent_1') {
    seasonalCollects.push('advent_1');
  }
  if (season === 'lent' && d >= ashWed && collectOfTheDay !== 'ash_wednesday') {
    seasonalCollects.push('ash_wednesday');
  }

  return {
    season,
    liturgicalColor,
    dayTitle,
    sundayId,
    holyDay,
    movableDayId,
    liturgicalDayKey,
    transferredFrom,
    collectOfTheDay,
    seasonalCollects,
    commemorations,
    lectionarySundayKey,
    properPsalmKey,
    isSunday,
    isEasterDay: diffDays(d, easter) === 0,
    isAscension: diffDays(d, ascension) === 0,
    isWhitsunday: diffDays(d, whitsunday) === 0,
    isTrinitySunday: diffDays(d, trinity) === 0,
  };
}

/**
 * Full 1662 Liturgical Calendar resolver for a given ISO date and office.
 */
export function resolveLiturgicalDay(
  dateISO: string,
  office: OfficeType,
  calConfig?: CalendarConfig,
  easterOverride?: Date,
): LiturgicalDayInfo {
  const date = parseISODate(dateISO);
  const year = date.getUTCFullYear();
  const dayOfMonth = date.getUTCDate();
  const dow = date.getUTCDay();
  const advCur = computeAdventSunday(year);

  // 1961 Two-Year Lectionary Cycle: switches at Advent 1 Sunday
  const litEndYear = date >= advCur ? year + 1 : year;
  const liturgicalYear1961: 1 | 2 = litEndYear % 2 === 0 ? 2 : 1;

  const holyDayMap = buildHolyDayMap(calConfig);
  const base = classifyBaseDate(date, holyDayMap, easterOverride);

  let collectOfTheDay = base.collectOfTheDay;
  let seasonalCollects = [...base.seasonalCollects];
  let commemorations = [...base.commemorations];
  let isFirstEvensong = false;

  // First Evensong / Eve rule: applies to Collect on Eve of Sundays & Holy Days with Eve
  if (office === 'evening_prayer') {
    const tomorrow = addDays(date, 1);
    const tomBase = classifyBaseDate(tomorrow, holyDayMap, easterOverride);
    const tomHasEve = Boolean(tomBase.holyDay && (tomBase.holyDay.has_eve ?? true) && tomBase.holyDay.rank !== 'black_letter');
    if (tomBase.isSunday || tomHasEve || tomBase.isAscension) {
      collectOfTheDay = tomBase.collectOfTheDay;
      seasonalCollects = [...tomBase.seasonalCollects];
      commemorations = [...tomBase.commemorations];
      isFirstEvensong = true;
    }
  }

  // Psalter pipeline (30-day cycle + 5-part Psalm 119 division + 6 Major Feasts proper psalms + Compline)
  let psalms: number[];
  let psalmSelections: PsalmSelection[];
  let isProperPsalms = false;
  if (office === 'compline') {
    psalms = [...COMPLINE_PSALMS];
    psalmSelections = psalms.map((number) => ({ number }));
  } else {
    const officeKey = office === 'morning_prayer' || office === 'family_prayer' ? 'morning' : 'evening';
    const proper = base.properPsalmKey ? PROPER_PSALMS[base.properPsalmKey]?.[officeKey] : undefined;
    if (proper) {
      psalms = [...proper];
      psalmSelections = psalms.map((number) => ({ number }));
      isProperPsalms = true;
    } else {
      const psDay = Math.min(dayOfMonth, 30);
      psalms = [...PSALTER_30_DAY[psDay][officeKey]];
      const p119 = PSALM_119_DIVISIONS[`${psDay}:${officeKey}`];
      psalmSelections = psalms.map((number) =>
        number === 119 && p119
          ? { number, startVerse: p119.startVerse, endVerse: p119.endVerse }
          : { number },
      );
    }
  }

  // Invitatory rule
  let invitatory: string | null = 'venite';
  if (base.isEasterDay) {
    invitatory = 'easter_anthems';
  } else if (dayOfMonth === 19 && office === 'morning_prayer' && !isProperPsalms) {
    invitatory = null;
  }

  // Canticle disable / force rules
  const disabledCanticles: string[] = [];
  if (office === 'evening_prayer' && !isProperPsalms) {
    if (dayOfMonth === 19) disabledCanticles.push('cantate_domino');
    if (dayOfMonth === 12) disabledCanticles.push('deus_misereatur');
  }

  let forcedCanticle2: string | null = null;
  if (office === 'morning_prayer' && base.holyDay?.id === 'st_john_baptist') {
    forcedCanticle2 = 'jubilate';
  }

  // Athanasian Creed (13 feasts strictly on observed feast day at Morning Prayer)
  const athSet = calConfig?.athanasian_feasts
    ? new Set(calConfig.athanasian_feasts)
    : DEFAULT_ATHANASIAN_FEASTS;
  const observedExact = new Set<string>();
  if (base.holyDay && base.collectOfTheDay === base.holyDay.collect_id) {
    observedExact.add(base.holyDay.id);
  }
  if (base.isEasterDay) observedExact.add('easter_day');
  if (base.isAscension) observedExact.add('ascension_day');
  if (base.isWhitsunday) observedExact.add('whitsunday');
  if (base.isTrinitySunday) observedExact.add('trinity_sunday');

  let athanasianCreed = false;
  if (office === 'morning_prayer') {
    for (const k of observedExact) {
      if (athSet.has(k)) {
        athanasianCreed = true;
        break;
      }
    }
  }

  // Litany Day: Sunday (0), Wednesday (3), Friday (5) at Morning Prayer
  const isLitanyDay = office === 'morning_prayer' && (dow === 0 || dow === 3 || dow === 5);

  return {
    dateISO,
    office,
    season: base.season,
    seasonLabel: SEASON_LABELS[base.season],
    dayTitle: base.dayTitle,
    liturgicalColor: base.liturgicalColor,
    liturgicalYear1961,
    sundayId: base.sundayId,
    holyDayId: base.holyDay?.id ?? null,
    holyDayRank: base.holyDay?.rank ?? null,
    movableDayId: base.movableDayId,
    liturgicalDayKey: base.liturgicalDayKey,
    transferredFrom: base.transferredFrom,
    collectOfTheDay,
    seasonalCollects,
    commemorations,
    lectionarySundayKey: base.lectionarySundayKey,
    psalms,
    psalmSelections,
    isProperPsalms,
    invitatory,
    disabledCanticles,
    forcedCanticle2,
    athanasianCreed,
    isLitanyDay,
    isFirstEvensong,
    isSunday: base.isSunday,
    isEasterDay: base.isEasterDay,
  };
}

export interface CalendarCell {
  dateISO: string;
  day: number;
  inCurrentMonth: boolean;
  isSunday: boolean;
  isRedLetter: boolean;
  liturgicalColor: LiturgicalColor;
  dayTitle: BilingualString;
}

/**
 * Generates a 6-row (or 5-row) Sunday-start month grid for the Liturgical Calendar Drawer.
 */
export function getMonthCalendarGrid(year: number, month: number, calConfig?: CalendarConfig): CalendarCell[] {
  const first = makeUtcDate(year, month, 1);
  const startOffset = first.getUTCDay(); // 0=Sun
  const gridStart = addDays(first, -startOffset);
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    const iso = formatISODate(d);
    const info = resolveLiturgicalDay(iso, 'morning_prayer', calConfig);
    cells.push({
      dateISO: iso,
      day: d.getUTCDate(),
      inCurrentMonth: d.getUTCMonth() + 1 === month,
      isSunday: info.isSunday,
      isRedLetter: info.holyDayRank === 'principal' || info.holyDayRank === 'red_letter',
      liturgicalColor: info.liturgicalColor,
      dayTitle: info.dayTitle,
    });
  }
  // Trim trailing week if entirely outside current month
  if (cells.slice(35).every((c) => !c.inCurrentMonth)) {
    return cells.slice(0, 35);
  }
  return cells;
}
