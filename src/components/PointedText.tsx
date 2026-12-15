import React from 'react';

interface PointedTextProps {
  text: string;
  showPointing: boolean;
}

export interface PointedChunk {
  kind: 'text' | 'prev_bound' | 'next_bound' | 'section';
  value: string;
  mark?: string;
}

/**
 * Tokenizes IVP Pointed Psalter notation (| || • * § 3) with exact anti-orphan line-break binding:
 *   - |, ||, •, *, § bind with white-space: nowrap to the PRECEDING word
 *   - 3 (three-syllable pickup) binds with white-space: nowrap to the FOLLOWING word
 */
export function parsePointingChunks(raw: string): PointedChunk[] {
  const words = raw.split(/\s+/).filter(Boolean);
  const chunks: PointedChunk[] = [];
  const prevMarks = new Set(['|', '||', '•', '*']);

  let i = 0;
  while (i < words.length) {
    const tok = words[i];

    // Section mark § (binds to following word if at start, or preceding if mid-line)
    if (tok === '§') {
      const next = words[i + 1];
      if (next) {
        chunks.push({ kind: 'section', mark: '§', value: next });
        i += 2;
      } else {
        chunks.push({ kind: 'section', mark: '§', value: '' });
        i += 1;
      }
      continue;
    }

    // 3-syllable pickup mark '3' -> binds to FOLLOWING word!
    if (tok === '3' && i + 1 < words.length) {
      chunks.push({ kind: 'next_bound', mark: '3', value: words[i + 1] });
      i += 2;
      continue;
    }

    // Check if next token is a preceding-word-bound pointing mark (| || • *)
    const nextTok = words[i + 1];
    if (nextTok && prevMarks.has(nextTok)) {
      chunks.push({ kind: 'prev_bound', value: tok, mark: nextTok });
      i += 2;
      continue;
    }

    // Standalone mark (rare, e.g. consecutive marks '* ||')
    if (prevMarks.has(tok)) {
      if (chunks.length > 0) {
        const last = chunks[chunks.length - 1];
        last.mark = last.mark ? `${last.mark} ${tok}` : tok;
      } else {
        chunks.push({ kind: 'prev_bound', value: '', mark: tok });
      }
      i += 1;
      continue;
    }

    chunks.push({ kind: 'text', value: tok });
    i += 1;
  }

  return chunks;
}

export function stripPointing(raw: string): string {
  return raw
    .replace(/(?:^|\s)(?:\|\||\||•|\*|§|3)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const PointedText: React.FC<PointedTextProps> = ({ text, showPointing }) => {
  if (!showPointing) {
    return <>{stripPointing(text)}</>;
  }

  const chunks = parsePointingChunks(text);

  return (
    <>
      {chunks.map((chunk, idx) => {
        const sep = idx > 0 ? ' ' : '';
        if (chunk.kind === 'prev_bound') {
          return (
            <React.Fragment key={idx}>
              {sep}
              <span className="nowrap-unit">
                {chunk.value}
                {chunk.mark ? (
                  <span className="pointing-mark" aria-hidden="true">
                    {' '}
                    {chunk.mark}
                  </span>
                ) : null}
              </span>
            </React.Fragment>
          );
        }
        if (chunk.kind === 'next_bound') {
          return (
            <React.Fragment key={idx}>
              {sep}
              <span className="nowrap-unit">
                <span className="pointing-pickup" aria-hidden="true">
                  {chunk.mark}
                </span>
                {chunk.value}
              </span>
            </React.Fragment>
          );
        }
        if (chunk.kind === 'section') {
          return (
            <React.Fragment key={idx}>
              {sep}
              <span className="nowrap-unit">
                <span className="pointing-mark" aria-hidden="true">
                  {chunk.mark}{' '}
                </span>
                {chunk.value}
              </span>
            </React.Fragment>
          );
        }
        return (
          <React.Fragment key={idx}>
            {sep}
            {chunk.value}
          </React.Fragment>
        );
      })}
    </>
  );
};
