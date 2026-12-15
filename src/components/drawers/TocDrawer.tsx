import React from 'react';
import { X } from 'lucide-react';
import type { AssembledSlot, Lang } from '../../types/datapack.ts';

interface TocDrawerProps {
  open: boolean;
  slots: AssembledSlot[];
  activeSlotId: string | null;
  primaryLang: Lang;
  onJumpSlot: (slotId: string) => void;
  onClose: () => void;
}

export const TocDrawer: React.FC<TocDrawerProps> = ({
  open,
  slots,
  activeSlotId,
  primaryLang,
  onJumpSlot,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      id="toc-drawer-backdrop"
      className="fixed inset-0 z-40 flex items-end justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.36)' }}
      onClick={onClose}
    >
      <div
        id="toc-drawer"
        className="drawer-sheet w-full max-w-lg rounded-t-3xl px-4 pt-3 pb-6 max-h-[75vh] flex flex-col"
        style={{
          backgroundColor: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          color: 'var(--ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full mx-auto mb-3 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        <div className="flex items-center justify-between mb-3 shrink-0">
          <h2 className="text-sm font-semibold">
            {primaryLang === 'zh' ? '章节目录 (TOC)' : 'Office Contents'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--muted)' }}
            aria-label="Close TOC drawer"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="overflow-y-auto space-y-1 pr-1">
          {slots.map((slot, idx) => {
            const active = slot.slotId === activeSlotId;
            const title = slot.title[primaryLang] ?? slot.title.en ?? slot.slotId;
            const sub = slot.summaryText[primaryLang] ?? slot.summaryText.en ?? '';

            return (
              <button
                key={slot.slotId}
                type="button"
                onClick={() => {
                  onJumpSlot(slot.slotId);
                  onClose();
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--rubric)' : 'var(--ink)',
                }}
              >
                <span className="text-[11px] font-mono w-5 shrink-0" style={{ color: 'var(--muted)' }}>
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{title}</div>
                  {sub && sub !== title && (
                    <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                      {sub}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
