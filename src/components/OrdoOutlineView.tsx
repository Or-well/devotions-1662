import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ArrowUpRight } from 'lucide-react';
import type { AssembledOffice, Lang } from '../types/datapack.ts';

interface OrdoOutlineViewProps {
  assembled: AssembledOffice;
  primaryLang: Lang;
  onJumpToSlotInFullText: (slotId: string) => void;
}

/**
 * Ordo Outline View (Section 7.3).
 *
 * One-tap in-place collapse of the office into a clean single-line liturgical index
 * (Psalms, Lessons, Collect titles, Canticles). Users can expand a row inline or
 * jump straight back into that exact slot in the full-text reader.
 */
export const OrdoOutlineView: React.FC<OrdoOutlineViewProps> = ({
  assembled,
  primaryLang,
  onJumpToSlotInFullText,
}) => {
  const [expandedSlot, setExpandedSlot] = useState<string | null>(null);

  return (
    <section id="ordo-outline-view" className="space-y-1.5">
      <div
        className="flex items-center justify-between px-3 py-2 rounded-xl text-xs mb-3"
        style={{
          backgroundColor: 'var(--surface)',
          color: 'var(--muted)',
          border: '1px solid var(--border)',
        }}
      >
        <span>
          {primaryLang === 'zh'
            ? 'Ordo 纯提纲视图 · 点击可原地预览或跳回正文对应槽位'
            : 'Ordo Outline View · Tap to inspect or jump to full text'}
        </span>
      </div>

      {assembled.slots.map((slot, idx) => {
        const isOpen = expandedSlot === slot.slotId;
        const title = slot.title[primaryLang] ?? slot.title.en ?? slot.title.zh ?? slot.slotId;
        const summary =
          slot.summaryText[primaryLang] ?? slot.summaryText.en ?? slot.summaryText.zh ?? '';

        return (
          <div
            key={slot.slotId}
            className="rounded-xl overflow-hidden transition-colors"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border)',
            }}
          >
            <div className="flex items-center gap-2 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setExpandedSlot(isOpen ? null : slot.slotId)}
                className="flex-1 flex items-center gap-2.5 text-left min-w-0"
              >
                <span className="text-[11px] font-mono w-5 shrink-0" style={{ color: 'var(--muted)' }}>
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{title}</div>
                  {summary && summary !== title && (
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--rubric)' }}>
                      {summary}
                    </div>
                  )}
                </div>
                {isOpen ? (
                  <ChevronDown size={15} style={{ color: 'var(--muted)' }} />
                ) : (
                  <ChevronRight size={15} style={{ color: 'var(--muted)' }} />
                )}
              </button>

              <button
                type="button"
                onClick={() => onJumpToSlotInFullText(slot.slotId)}
                className="p-1.5 rounded-lg shrink-0"
                style={{
                  color: 'var(--rubric)',
                  backgroundColor: 'var(--accent-soft)',
                }}
                title={primaryLang === 'zh' ? '跳至正文此处' : 'Jump to full text'}
                aria-label="Jump to slot in full text"
              >
                <ArrowUpRight size={14} />
              </button>
            </div>

            {isOpen && (
              <div
                className="px-4 pb-3 pt-2 text-xs leading-relaxed"
                style={{
                  borderTop: '1px solid var(--border)',
                  color: 'var(--muted)',
                }}
              >
                {slot.rubric && (
                  <p className="rubric-text mb-1.5">
                    {slot.rubric[primaryLang] ?? slot.rubric.en ?? slot.rubric.zh}
                  </p>
                )}
                {slot.scriptureRef && (
                  <p className="font-medium" style={{ color: 'var(--ink)' }}>
                    {slot.scriptureRef}
                  </p>
                )}
                {slot.psalmSelections ? (
                  <p className="font-medium" style={{ color: 'var(--ink)' }}>
                    {primaryLang === 'zh'
                      ? `诗篇：第 ${slot.psalmSelections
                          .map((s) =>
                            s.startVerse != null && s.endVerse != null
                              ? `${s.number}（${s.startVerse}–${s.endVerse}节）`
                              : String(s.number),
                          )
                          .join('、')} 篇`
                      : `Psalms: ${slot.psalmSelections
                          .map((s) =>
                            s.startVerse != null && s.endVerse != null
                              ? `${s.number}:${s.startVerse}-${s.endVerse}`
                              : String(s.number),
                          )
                          .join(', ')}`}
                  </p>
                ) : (
                  slot.psalmNumbers && (
                    <p className="font-medium" style={{ color: 'var(--ink)' }}>
                      {primaryLang === 'zh'
                        ? `诗篇：第 ${slot.psalmNumbers.join('、')} 篇`
                        : `Psalms: ${slot.psalmNumbers.join(', ')}`}
                    </p>
                  )
                )}
                {slot.collects && (
                  <div className="space-y-2">
                    {slot.collects.map((c) => (
                      <div key={c.id}>
                        <div className="font-medium mb-0.5" style={{ color: 'var(--ink)' }}>
                          {c.title[primaryLang] ?? c.title.en}
                        </div>
                        <div>{c.body[primaryLang] ?? c.body.en}</div>
                      </div>
                    ))}
                  </div>
                )}
                {slot.prayer?.body && (
                  <p className="line-clamp-4">
                    {slot.prayer.body[primaryLang] ?? slot.prayer.body.en}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};
