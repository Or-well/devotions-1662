import React from 'react';

interface PointedTextProps {
  text: string;
  showPointing: boolean;
}

export interface PointedChunk {
  kind: 'text' | 'prev_bound' | 'next_bound' | 'section';
  value: string;
  mark?: string;
  trailingMark?: string;
}

/**
 * Tokenizes IVP Pointed Psalter notation (| || • * § 3) with exact anti-orphan line-break binding:
 *   - |, ||, •, * bind with white-space: nowrap to the PRECEDING word
 *   - § and 3 (three-syllable pickup) bind with white-space: nowrap to the FOLLOWING word
 *   - A word with both a leading mark (§ or 3) and trailing mark(s) (e.g. "§ A- |") keeps exact order.
 */
export function parsePointingChunks(raw: string): PointedChunk[] {
  const words = raw.split(/\s+/).filter(Boolean);
  const chunks: PointedChunk[] = [];
  const prevMarks = new Set(['|', '||', '•', '*']);

  const consumeTrailingPrevMarks = (startIdx: number): { trailing?: string; nextIdx: number } => {
    const marks: string[] = [];
    let j = startIdx;
    while (j < words.length && prevMarks.has(words[j])) {
      marks.push(words[j]);
      j += 1;
    }
    return {
      trailing: marks.length > 0 ? marks.join(' ') : undefined,
      nextIdx: j,
    };
  };

  let i = 0;
  while (i < words.length) {
    const tok = words[i];

    // Section mark § binds to following word (and preserves any trailing | || • * after that word)
    if (tok === '§') {
      const next = words[i + 1];
      if (next) {
        const { trailing, nextIdx } = consumeTrailingPrevMarks(i + 2);
        chunks.push({ kind: 'section', mark: '§', value: next, trailingMark: trailing });
        i = nextIdx;
      } else {
        chunks.push({ kind: 'section', mark: '§', value: '' });
        i += 1;
      }
      continue;
    }

    // 3-syllable pickup mark '3' -> binds to FOLLOWING word (preserving any trailing marks)
    if (tok === '3' && i + 1 < words.length) {
      const { trailing, nextIdx } = consumeTrailingPrevMarks(i + 2);
      chunks.push({ kind: 'next_bound', mark: '3', value: words[i + 1], trailingMark: trailing });
      i = nextIdx;
      continue;
    }

    // Check if next token(s) are preceding-word-bound pointing marks (| || • *)
    const nextTok = words[i + 1];
    if (nextTok && prevMarks.has(nextTok)) {
      const { trailing, nextIdx } = consumeTrailingPrevMarks(i + 1);
      chunks.push({ kind: 'prev_bound', value: tok, mark: trailing });
      i = nextIdx;
      continue;
    }

    // Standalone mark (rare, e.g. at very start of line)
    if (prevMarks.has(tok)) {
      if (chunks.length > 0) {
        const last = chunks[chunks.length - 1];
        if (last.kind === 'section' || last.kind === 'next_bound') {
          last.trailingMark = last.trailingMark ? `${last.trailingMark} ${tok}` : tok;
        } else {
          last.mark = last.mark ? `${last.mark} ${tok}` : tok;
        }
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
                {chunk.trailingMark ? (
                  <span className="pointing-mark" aria-hidden="true">
                    {' '}
                    {chunk.trailingMark}
                  </span>
                ) : null}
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
                {chunk.trailingMark ? (
                  <span className="pointing-mark" aria-hidden="true">
                    {' '}
                    {chunk.trailingMark}
                  </span>
                ) : null}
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
