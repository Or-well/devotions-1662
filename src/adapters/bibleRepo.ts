import type {
  DatapackManifest,
  HalfVerseSplit,
  ScripturePassage,
  ScriptureVerse,
  TranslationMeta,
  VersificationConfig,
} from '../types/datapack.ts';
import { parseScriptureRef } from '../engine/lectionary.ts';
import { isTauriRuntime } from './datapackLoader.ts';

// Deuterocanonical / Apocrypha OSIS IDs (mirrors spec/osis_books.json)
const APOCRYPHA_BOOKS = new Set<string>([
  'Tob',
  'Jdt',
  'AddEsth',
  'Wis',
  'Sir',
  'Bar',
  'EpJer',
  'PrAzar',
  'Sus',
  'Bel',
  '1Macc',
  '2Macc',
  '1Esd',
  'PrMan',
  '2Esd',
  '3Macc',
  '4Macc',
  'AddPs',
]);

export interface RawVerseRow {
  chapter: number;
  verse: number;
  is_paragraph_start: boolean;
  text: string;
}

export type VerseFetcher = (
  translation: string,
  bookId: string,
  startChapter: number,
  startVerse: number,
  endChapter: number,
  endVerse: number,
) => Promise<RawVerseRow[]>;

/**
 * Default verse fetcher via Tauri IPC -> Rust read-only rusqlite.
 */
export const tauriVerseFetcher: VerseFetcher = async (
  translation,
  bookId,
  startChapter,
  startVerse,
  endChapter,
  endVerse,
) => {
  if (!isTauriRuntime()) {
    return [];
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<RawVerseRow[]>('query_bible_verses', {
    translation,
    bookId,
    startChapter,
    startVerse,
    endChapter,
    endVerse,
  });
};

/**
 * Slices a verse string for half-verse references (`a` = prefix before split point, `b` = suffix from split point).
 * Prefers `anchor_substring`, falling back to `char_offset`.
 */
export function sliceHalfVerse(text: string, side: 'a' | 'b', cfg?: HalfVerseSplit): string {
  if (!cfg) return text;
  let splitIdx = -1;
  if (cfg.anchor_substring) {
    splitIdx = text.indexOf(cfg.anchor_substring);
  }
  if (splitIdx <= 0 && typeof cfg.char_offset === 'number' && cfg.char_offset > 0 && cfg.char_offset < text.length) {
    splitIdx = cfg.char_offset;
  }
  if (splitIdx <= 0) return text;
  return side === 'a' ? text.slice(0, splitIdx).trimEnd() : text.slice(splitIdx).trimStart();
}

export interface FetchPassageOptions {
  reference: string;
  translationId: string;
  manifest: DatapackManifest;
  versification: VersificationConfig;
  includeOptionalBrackets?: boolean;
  fetcher?: VerseFetcher;
}

/**
 * Resolves a scripture reference against bibles.sqlite with:
 *   1. Automatic Apocrypha fallback (e.g. CUV -> RCUV with manifest-configured badge label)
 *   2. Per-translation book/chapter remaps (Sus 1 -> Dan 13, Bel 1 -> Dan 14, EpJer 1 -> Bar 6)
 *   3. Per-translation verse range offsets (rsv2ce Dan 3:24-30 -> Dan 3:91-97)
 *   4. Half-verse (a/b) text slicing via versification.json anchors
 */
export async function fetchScripturePassage(opts: FetchPassageOptions): Promise<ScripturePassage> {
  const { reference, translationId, manifest, versification } = opts;
  const fetcher = opts.fetcher ?? tauriVerseFetcher;
  const includeOptional = opts.includeOptionalBrackets ?? true;

  const { bookId, segments } = parseScriptureRef(reference, includeOptional);

  const transMap = new Map<string, TranslationMeta>(
    manifest.translations.map((t) => [t.id, t]),
  );
  const requestedMeta = transMap.get(translationId);

  let effectiveTrans = translationId;
  let fallbackUsed = false;
  let fallbackLabel: string | null = null;

  if (
    APOCRYPHA_BOOKS.has(bookId) &&
    requestedMeta &&
    !requestedMeta.includes_apocrypha &&
    requestedMeta.apocrypha_fallback_id
  ) {
    effectiveTrans = requestedMeta.apocrypha_fallback_id;
    fallbackUsed = true;
    fallbackLabel = requestedMeta.apocrypha_fallback_label ?? `[Apocrypha: ${effectiveTrans.toUpperCase()}]`;
  }

  const effectiveMeta = transMap.get(effectiveTrans) ?? requestedMeta;
  const hasParagraphs = effectiveMeta?.has_paragraphs ?? false;

  const tVers = versification.translations?.[effectiveTrans];
  const bookRemaps = tVers?.book_chapter_remaps ?? [];
  const verseRanges = tVers?.verse_ranges ?? [];
  const halfVerses = tVers?.half_verses ?? {};

  const versesOut: ScriptureVerse[] = [];

  for (const seg of segments) {
    let qBook = seg.bookId;
    let qSC = seg.startChapter;
    let qEC = seg.endChapter;
    let vOff = 0;

    // 1. Apply book/chapter remap (e.g. Sus 1 -> Dan 13 in rsv2ce)
    if (qSC === qEC) {
      const rm = bookRemaps.find((r) => r.from_book === qBook && r.from_chapter === qSC);
      if (rm) {
        qBook = rm.to_book;
        qSC = rm.to_chapter;
        qEC = rm.to_chapter;
        vOff = rm.verse_offset ?? 0;
      }
    }

    let qSV = seg.startVerse + vOff;
    let qEV = seg.endVerse >= 999 ? 999 : seg.endVerse + vOff;

    // 2. Apply verse range offset (e.g. Dan 3:24-30 -> Dan 3:91-97 in rsv2ce)
    if (qSC === qEC) {
      const vr = verseRanges.find(
        (r) =>
          r.book === qBook &&
          r.chapter === qSC &&
          qSV >= r.from_start &&
          qEV <= r.from_end,
      );
      if (vr) {
        const delta = vr.to_start - vr.from_start;
        qBook = vr.to_book ?? qBook;
        qSC = vr.to_chapter ?? qSC;
        qEC = qSC;
        qSV += delta;
        qEV += delta;
      }
    }

    const rows = await fetcher(effectiveTrans, qBook, qSC, qSV, qEC, qEV);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let text = row.text;
      let halfTag: 'a' | 'b' | null = null;

      // Apply startHalf on very first verse of segment
      if (seg.startHalf && row.chapter === qSC && row.verse === qSV) {
        const hvKey = `${seg.bookId} ${seg.startChapter}:${seg.startVerse}`;
        text = sliceHalfVerse(text, seg.startHalf, halfVerses[hvKey]);
        halfTag = seg.startHalf;
      }
      // Apply endHalf on very last verse of segment
      if (seg.endHalf && row.chapter === qEC && row.verse === qEV) {
        const hvKey = `${seg.bookId} ${seg.endChapter}:${seg.endVerse}`;
        text = sliceHalfVerse(text, seg.endHalf, halfVerses[hvKey]);
        halfTag = seg.endHalf;
      }

      versesOut.push({
        chapter: row.chapter,
        verse: row.verse,
        text,
        isParagraphStart: row.is_paragraph_start,
        halfTag,
      });
    }
  }

  return {
    reference,
    bookId,
    translationId,
    effectiveTranslationId: effectiveTrans,
    hasParagraphs,
    fallbackUsed,
    fallbackLabel,
    verses: versesOut,
    missing: versesOut.length === 0,
  };
}
