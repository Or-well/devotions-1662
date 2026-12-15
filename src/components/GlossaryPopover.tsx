import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { GlossaryEntry } from '../types/datapack.ts';

interface GlossaryAnnotatedTextProps {
  text: string;
  glossary: GlossaryEntry[];
  enabled: boolean;
  onSelectEntry: (entry: GlossaryEntry) => void;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Annotates ONLY exact 1662 Glossary terms with a subtle dotted underline.
 * Single tap opens the lightweight popover; long-press text selection stays native.
 */
export const GlossaryAnnotatedText: React.FC<GlossaryAnnotatedTextProps> = ({
  text,
  glossary,
  enabled,
  onSelectEntry,
}) => {
  const { regex, lookup } = useMemo(() => {
    const map = new Map<string, GlossaryEntry>();
    const words: string[] = [];
    for (const entry of glossary) {
      const forms = [entry.term, ...(entry.variants ?? [])];
      for (const f of forms) {
        const lower = f.toLowerCase();
        if (!map.has(lower)) {
          map.set(lower, entry);
          words.push(escapeRegExp(f));
        }
      }
    }
    words.sort((a, b) => b.length - a.length);
    const re = words.length > 0 ? new RegExp(`\\b(${words.join('|')})\\b`, 'gi') : null;
    return { regex: re, lookup: map };
  }, [glossary]);

  if (!enabled || !regex) {
    return <>{text}</>;
  }

  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, i) => {
        const hit = lookup.get(part.toLowerCase());
        if (!hit) return <React.Fragment key={i}>{part}</React.Fragment>;
        return (
          <span
            key={i}
            role="button"
            tabIndex={0}
            className="glossary-term"
            onClick={(e) => {
              // Do not hijack text selection
              const sel = window.getSelection?.();
              if (sel && sel.toString().length > 0) return;
              e.stopPropagation();
              onSelectEntry(hit);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectEntry(hit);
              }
            }}
          >
            {part}
          </span>
        );
      })}
    </>
  );
};

interface GlossaryPopoverProps {
  entry: GlossaryEntry | null;
  onClose: () => void;
}

export const GlossaryPopover: React.FC<GlossaryPopoverProps> = ({ entry, onClose }) => {
  if (!entry) return null;

  return (
    <div
      id="glossary-popover-backdrop"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.28)' }}
      onClick={onClose}
    >
      <div
        id="glossary-popover"
        className="w-full max-w-sm rounded-2xl p-4 shadow-xl"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--border)',
          color: 'var(--ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <div>
            <span className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--rubric)' }}>
              1662 古词释义 · Glossary
            </span>
            <h3
              className="text-lg font-semibold mt-0.5"
              style={{ fontFamily: 'var(--font-en)' }}
            >
              {entry.term}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg"
            style={{ color: 'var(--muted)' }}
            aria-label="Close glossary popover"
          >
            <X size={16} />
          </button>
        </div>

        {entry.definition.zh && (
          <p className="text-sm leading-relaxed mb-2 lang-zh">{entry.definition.zh}</p>
        )}
        {entry.definition.en && (
          <p className="text-sm leading-relaxed lang-en" style={{ color: 'var(--muted)' }}>
            {entry.definition.en}
          </p>
        )}
        {entry.example && (
          <blockquote
            className="mt-3 pt-2.5 text-xs italic lang-en"
            style={{
              borderTop: '1px solid var(--border)',
              color: 'var(--muted)',
            }}
          >
            “{entry.example}”
          </blockquote>
        )}
      </div>
    </div>
  );
};
