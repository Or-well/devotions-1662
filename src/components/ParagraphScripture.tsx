import React from 'react';
import type { Lang, ScripturePassage, ScriptureVerse } from '../types/datapack.ts';

interface ParagraphScriptureProps {
  slotId: string;
  passage: ScripturePassage | null;
  lang: Lang;
  showVerseNumbers: boolean;
  loading?: boolean;
}

function groupIntoParagraphs(verses: ScriptureVerse[]): ScriptureVerse[][] {
  const paragraphs: ScriptureVerse[][] = [];
  let current: ScriptureVerse[] = [];
  for (const v of verses) {
    if (v.isParagraphStart && current.length > 0) {
      paragraphs.push(current);
      current = [v];
    } else {
      current.push(v);
    }
  }
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

/**
 * ParagraphScripture (Section 4.1 & 7.4).
 *
 * - Strictly respects `passage.hasParagraphs` from `manifest.json` (merges natural paragraphs
 *   when true; renders verse-by-verse lines when false, avoiding false fallbacks on short readings).
 * - Displays subtle `0.72em` 50%-opacity superscript verse numbers (toggleable).
 * - Renders manifest-configured `fallbackLabel` badge at top when CUV falls back on Apocrypha.
 * - Tags each verse/paragraph with `data-anchor` for dual `slot_id + verse` scroll restoration.
 */
export const ParagraphScripture: React.FC<ParagraphScriptureProps> = ({
  slotId,
  passage,
  lang,
  showVerseNumbers,
  loading = false,
}) => {
  if (loading) {
    return (
      <div className="py-3 text-sm" style={{ color: 'var(--muted)' }}>
        {lang === 'zh' ? '正在载入经文…' : 'Loading scripture…'}
      </div>
    );
  }

  if (!passage || passage.missing || passage.verses.length === 0) {
    return (
      <div
        className="py-3 px-3.5 rounded-xl text-xs"
        style={{
          backgroundColor: 'var(--surface)',
          color: 'var(--muted)',
          border: '1px dashed var(--border)',
        }}
      >
        {lang === 'zh'
          ? `本地数据包中未找到经段：${passage?.reference ?? '未指定'}（译本：${passage?.translationId ?? '-'}）`
          : `Passage not found in local datapack: ${passage?.reference ?? 'N/A'} (${passage?.translationId ?? '-'})`}
      </div>
    );
  }

  const langClass = lang === 'zh' ? 'lang-zh' : 'lang-en';

  return (
    <div className={langClass}>
      {/* Apocrypha fallback badge (e.g. [次经：和合本修订版]) */}
      {passage.fallbackUsed && passage.fallbackLabel && (
        <div className="mb-2.5">
          <span
            className="inline-block text-[11px] px-2 py-0.5 rounded-md font-sans"
            style={{
              backgroundColor: 'var(--surface)',
              color: 'var(--muted)',
              border: '1px solid var(--border)',
            }}
          >
            {passage.fallbackLabel}
          </span>
        </div>
      )}

      {passage.hasParagraphs ? (
        <div className="space-y-3.5">
          {groupIntoParagraphs(passage.verses).map((para, pIdx) => (
            <p
              key={pIdx}
              className="m-0"
              data-anchor={`${slotId}:${para[0].chapter}:${para[0].verse}`}
            >
              {para.map((v, vIdx) => (
                <React.Fragment key={`${v.chapter}:${v.verse}`}>
                  {vIdx > 0 && lang === 'en' ? ' ' : ''}
                  {showVerseNumbers && (
                    <sup className="verse-sup" data-anchor={`${slotId}:${v.chapter}:${v.verse}`}>
                      {v.verse}
                      {v.halfTag ?? ''}
                    </sup>
                  )}
                  <span>{v.text}</span>
                </React.Fragment>
              ))}
            </p>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {passage.verses.map((v) => (
            <p
              key={`${v.chapter}:${v.verse}`}
              className="m-0"
              data-anchor={`${slotId}:${v.chapter}:${v.verse}`}
            >
              {showVerseNumbers && (
                <sup className="verse-sup">
                  {v.verse}
                  {v.halfTag ?? ''}
                </sup>
              )}
              <span>{v.text}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
