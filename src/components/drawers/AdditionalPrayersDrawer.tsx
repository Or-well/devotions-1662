import React from 'react';
import { X } from 'lucide-react';
import type { GlossaryEntry, Lang, PrayerEntry } from '../../types/datapack.ts';
import { BilingualBlock } from '../BilingualBlock.tsx';
import { GlossaryAnnotatedText } from '../GlossaryPopover.tsx';

interface AdditionalPrayersDrawerProps {
  open: boolean;
  prayers: PrayerEntry[];
  primaryLang: Lang;
  glossary: GlossaryEntry[];
  showGlossaryHints: boolean;
  onSelectGlossary: (entry: GlossaryEntry) => void;
  onClose: () => void;
}

export const AdditionalPrayersDrawer: React.FC<AdditionalPrayersDrawerProps> = ({
  open,
  prayers,
  primaryLang,
  glossary,
  showGlossaryHints,
  onSelectGlossary,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      id="additional-prayers-backdrop"
      className="fixed inset-0 z-40 flex items-end justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.36)' }}
      onClick={onClose}
    >
      <div
        id="additional-prayers-drawer"
        className="drawer-sheet w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-7 max-h-[80vh] flex flex-col"
        style={{
          backgroundColor: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          color: 'var(--ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full mx-auto mb-3 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        <div className="flex items-center justify-between mb-4 shrink-0">
          <h2 className="text-sm font-semibold">
            {primaryLang === 'zh' ? '1662 IE 附录与特别祷文' : 'Occasional & Additional Prayers'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--muted)' }}
            aria-label="Close additional prayers drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto space-y-5 reader-body pr-1">
          {prayers.map((p) => {
            const enText = p.body?.en ? (
              <GlossaryAnnotatedText
                text={p.body.en}
                glossary={glossary}
                enabled={showGlossaryHints}
                onSelectEntry={onSelectGlossary}
              />
            ) : null;
            const zhText = p.body?.zh ?? null;

            return (
              <article
                key={p.id}
                className="rounded-2xl p-4"
                style={{
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <h3 className="text-sm font-semibold mb-2" style={{ color: 'var(--rubric)' }}>
                  {p.title[primaryLang] ?? p.title.en ?? p.title.zh}
                </h3>
                <BilingualBlock
                  primaryLang={primaryLang}
                  primaryContent={primaryLang === 'zh' ? zhText : enText}
                  secondaryContent={primaryLang === 'zh' ? enText : zhText}
                />
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
