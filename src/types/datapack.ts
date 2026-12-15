export type Lang = 'zh' | 'en';
export type ThemeMode = 'light' | 'sepia' | 'dark';
export type OfficeType = 'morning_prayer' | 'evening_prayer' | 'compline' | 'family_prayer';
export type LectionarySystem = 'civil_1662' | 'liturgical_1961';
export type DevotionRole = 'lay' | 'priest';
export type LiturgicalColor = 'purple' | 'white' | 'red' | 'green' | 'black';

export interface BilingualString {
  en?: string;
  zh?: string;
}

export interface TranslationMeta {
  id: string;
  name: string;
  short_name?: string;
  lang: Lang;
  has_paragraphs: boolean;
  includes_apocrypha: boolean;
  apocrypha_fallback_id?: string | null;
  apocrypha_fallback_label?: string | null;
  source_note?: string;
}

export interface LiturgyEditions {
  en: string;
  zh: string;
  compline_en?: string;
  compline_zh?: string;
  psalter_pointing?: string;
}

export interface DatapackManifest {
  spec_version: string;
  pack_version: string;
  min_app_version: string;
  created_at: string;
  description?: string;
  is_sample?: boolean;
  translations: TranslationMeta[];
  liturgy_editions: LiturgyEditions;
  files: Record<string, string>;
}

export interface VersicleLine {
  speaker: 'V' | 'R' | 'O' | 'P' | 'rubric';
  label?: BilingualString;
  text: BilingualString;
}

export interface PrayerEntry {
  id: string;
  title: BilingualString;
  rubric?: BilingualString;
  body?: BilingualString;
  paragraphs?: BilingualString[];
  lines?: VersicleLine[];
  pointed_en?: string[];
  is_full_text?: boolean;
  category?: string;
}

export interface CollectEntry {
  id: string;
  title: BilingualString;
  body: BilingualString;
  season?: string;
}

export interface PsalmVerse {
  verse: number;
  en: string;
  en_pointed?: string;
  zh: string;
}

export interface PsalmEntry {
  number: number;
  latin_title?: string;
  title: BilingualString;
  verses: PsalmVerse[];
}

export interface PsalterBundle {
  edition?: string;
  psalms: Record<string, PsalmEntry>;
}

export interface GlossaryEntry {
  term: string;
  variants?: string[];
  definition: BilingualString;
  example?: string;
}

export interface HolyDayDef {
  id: string;
  month: number;
  day: number;
  name: BilingualString;
  rank: 'principal' | 'red_letter' | 'black_letter';
  color: LiturgicalColor;
  has_eve?: boolean;
  athanasian_creed?: boolean;
  collect_id: string;
  precedence?: number;
  on_clash?: 'supersede' | 'transfer' | 'commemorate' | 'omit';
}

export interface CalendarConfig {
  version: string;
  athanasian_feasts: string[];
  holy_days: HolyDayDef[];
}

export interface SlotRule {
  when: string;
  use?: string | null;
  force?: string;
  disable?: string[];
}

export interface OfficeSlotDef {
  slot: string;
  type:
    | 'dynamic_sentence'
    | 'static_prayer'
    | 'role_conditional'
    | 'versicle_response'
    | 'conditional_canticle'
    | 'dynamic_psalter'
    | 'dynamic_scripture'
    | 'canticle_choice'
    | 'conditional_prayer'
    | 'dynamic_collect'
    | 'dynamic_collect_list'
    | 'conditional_block'
    | 'optional_drawer';
  title?: BilingualString;
  prayer_id?: string;
  default?: string;
  zh_variant?: string;
  priest?: string;
  lay?: string;
  options?: string[];
  condition?: string;
  collapsible?: boolean;
  optional?: boolean;
  supports_pointing?: boolean;
  source?: string;
  lang_only?: Lang;
  rules?: SlotRule[];
}

export interface OfficeFlow {
  morning_prayer: OfficeSlotDef[];
  evening_prayer: OfficeSlotDef[];
  compline: OfficeSlotDef[];
  family_prayer: OfficeSlotDef[];
}

export interface OfficeLessonPair {
  lesson_1?: string;
  lesson_2?: string;
}

export interface DayLessonTable {
  morning: { lesson_1: string; lesson_2: string };
  evening: { lesson_1: string; lesson_2: string };
}

export interface PartialDayLessonTable {
  morning?: OfficeLessonPair;
  evening?: OfficeLessonPair;
}

export interface Civil1662Lectionary {
  system: 'civil_1662';
  version: string;
  civil_days: Record<string, DayLessonTable>;
  proper_sundays?: Record<string, PartialDayLessonTable>;
  proper_holy_days?: Record<string, PartialDayLessonTable>;
  proper_eves?: Record<string, OfficeLessonPair>;
}

export interface Liturgical1961Lectionary {
  system: 'liturgical_1961';
  version: string;
  years: {
    year_1: Record<string, DayLessonTable>;
    year_2: Record<string, DayLessonTable>;
  };
  proper_holy_days?: Record<string, PartialDayLessonTable>;
  proper_eves?: Record<string, OfficeLessonPair>;
}

export interface BookChapterRemap {
  from_book: string;
  from_chapter: number;
  to_book: string;
  to_chapter: number;
  verse_offset?: number;
}

export interface VerseRangeRemap {
  book: string;
  chapter: number;
  from_start: number;
  from_end: number;
  to_book?: string;
  to_chapter?: number;
  to_start: number;
}

export interface HalfVerseSplit {
  char_offset?: number;
  anchor_substring?: string;
}

export interface TranslationVersification {
  book_chapter_remaps?: BookChapterRemap[];
  verse_ranges?: VerseRangeRemap[];
  half_verses?: Record<string, HalfVerseSplit>;
}

export interface VersificationConfig {
  version: string;
  notes?: string;
  translations: Record<string, TranslationVersification>;
}

export interface DatapackBundle {
  manifest: DatapackManifest;
  officeFlow: OfficeFlow;
  prayers: Record<string, PrayerEntry>;
  collects: Record<string, CollectEntry>;
  psalter: PsalterBundle;
  glossary: GlossaryEntry[];
  calendar: CalendarConfig;
  civil1662: Civil1662Lectionary;
  liturgical1961: Liturgical1961Lectionary;
  versification: VersificationConfig;
}

export interface PsalmSelection {
  number: number;
  startVerse?: number;
  endVerse?: number;
}

export interface LiturgicalDayInfo {
  dateISO: string;
  office: OfficeType;
  season:
    | 'advent'
    | 'christmas'
    | 'epiphany'
    | 'pre_lent'
    | 'lent'
    | 'easter'
    | 'ascension'
    | 'whitsuntide'
    | 'trinity';
  seasonLabel: BilingualString;
  dayTitle: BilingualString;
  liturgicalColor: LiturgicalColor;
  liturgicalYear1961: 1 | 2;
  sundayId: string | null;
  holyDayId: string | null;
  holyDayRank: 'principal' | 'red_letter' | 'black_letter' | null;
  movableDayId?: string | null;
  liturgicalDayKey?: string;
  transferredFrom?: string | null;
  collectOfTheDay: string;
  seasonalCollects: string[];
  commemorations: string[];
  lectionarySundayKey: string | null;
  psalms: number[];
  psalmSelections: PsalmSelection[];
  isProperPsalms: boolean;
  invitatory: string | null;
  disabledCanticles: string[];
  forcedCanticle2: string | null;
  athanasianCreed: boolean;
  isLitanyDay: boolean;
  isFirstEvensong: boolean;
  isSunday: boolean;
  isEasterDay: boolean;
}

export interface ScriptureSegment {
  bookId: string;
  startChapter: number;
  startVerse: number;
  startHalf: 'a' | 'b' | null;
  endChapter: number;
  endVerse: number;
  endHalf: 'a' | 'b' | null;
  optional: boolean;
}

export interface ScriptureVerse {
  chapter: number;
  verse: number;
  text: string;
  isParagraphStart: boolean;
  halfTag?: 'a' | 'b' | null;
}

export interface ScripturePassage {
  reference: string;
  bookId: string;
  translationId: string;
  effectiveTranslationId: string;
  hasParagraphs: boolean;
  fallbackUsed: boolean;
  fallbackLabel: string | null;
  verses: ScriptureVerse[];
  missing?: boolean;
}

export interface AssembledCanticleOption {
  id: string;
  prayer: PrayerEntry;
  disabled: boolean;
  disabledReason?: BilingualString;
}

export interface AssembledSlot {
  slotId: string;
  type: OfficeSlotDef['type'];
  title: BilingualString;
  subtitle?: BilingualString;
  rubric?: BilingualString;
  collapsible?: boolean;
  optional?: boolean;
  supportsPointing?: boolean;
  langOnly?: Lang;
  // Payload depending on slot type
  prayer?: PrayerEntry;
  zhVariantPrayer?: PrayerEntry;
  collects?: CollectEntry[];
  psalmNumbers?: number[];
  psalmSelections?: PsalmSelection[];
  psalms?: PsalmEntry[];
  scriptureRef?: string;
  canticleOptions?: AssembledCanticleOption[];
  selectedCanticleId?: string;
  forcedCanticleId?: string | null;
  extraPrayers?: PrayerEntry[];
  summaryText: BilingualString;
}

export interface AssembledOffice {
  dayInfo: LiturgicalDayInfo;
  lesson1Ref: string | null;
  lesson2Ref: string | null;
  slots: AssembledSlot[];
}

export interface UserPreferences {
  theme: ThemeMode;
  fontSize: number;
  primaryLang: Lang;
  role: DevotionRole;
  lectionary: LectionarySystem;
  enTranslation: string;
  zhTranslation: string;
  showVerseNumbers: boolean;
  showPointing: boolean;
  showGlossaryHints: boolean;
  bilingualInterleavedCollects: boolean;
  bilingualInterleavedPsalms: boolean;
  includeOptionalBracketedVerses: boolean;
  useModernPsalter: boolean;
  keepScreenOn: boolean;
}
