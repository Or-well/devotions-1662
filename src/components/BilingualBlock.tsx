import React, { useState } from 'react';
import type { Lang } from '../types/datapack.ts';

interface BilingualBlockProps {
  primaryLang: Lang;
  primaryContent: React.ReactNode;
  secondaryContent: React.ReactNode | null;
  forceExpanded?: boolean;
  anchorId?: string;
}

/**
 * On-demand Bilingual Accordion Block (Section 7.3).
 *
 * Immersive single-language by default. Clicking the subtle top-right '译' / 'EN'
 * toggle OR double-clicking the paragraph expands the companion language with a
 * thin left vertical rule — never intercepting single-tap scroll or text selection.
 */
export const BilingualBlock: React.FC<BilingualBlockProps> = ({
  primaryLang,
  primaryContent,
  secondaryContent,
  forceExpanded = false,
  anchorId,
}) => {
  const [localExpanded, setLocalExpanded] = useState(false);
  const expanded = forceExpanded || localExpanded;
  const secondaryLang: Lang = primaryLang === 'zh' ? 'en' : 'zh';
  const toggleBadge = primaryLang === 'zh' ? 'EN' : '译';

  const handleDoubleClick = () => {
    if (!secondaryContent || forceExpanded) return;
    const sel = window.getSelection?.();
    if (sel && sel.toString().length > 0) return;
    setLocalExpanded((v) => !v);
  };

  return (
    <div
      className="relative group"
      data-anchor={anchorId}
      onDoubleClick={handleDoubleClick}
    >
      {secondaryContent && !forceExpanded && (
        <button
          type="button"
          onClick={() => setLocalExpanded((v) => !v)}
          className="float-right ml-2 mb-1 px-1.5 py-0.5 rounded text-[11px] font-medium transition-opacity"
          style={{
            color: expanded ? 'var(--rubric)' : 'var(--muted)',
            backgroundColor: expanded ? 'var(--accent-soft)' : 'transparent',
            border: '1px solid var(--border)',
            opacity: expanded ? 0.95 : 0.62,
          }}
          aria-expanded={expanded}
          aria-label="Toggle companion translation"
        >
          {toggleBadge}
        </button>
      )}

      <div className={primaryLang === 'zh' ? 'lang-zh' : 'lang-en'}>{primaryContent}</div>

      {secondaryContent && expanded && (
        <div className={`bilingual-secondary ${secondaryLang === 'zh' ? 'lang-zh' : 'lang-en'}`}>
          {secondaryContent}
        </div>
      )}
    </div>
  );
};
