import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, List, SlidersHorizontal, Settings, ChevronDown } from 'lucide-react';
import type { Lang, LiturgicalColor, OfficeType } from '../types/datapack.ts';

const LITURGICAL_HEX: Record<LiturgicalColor, string> = {
  purple: '#5B3A70',
  white: '#C5A059',
  red: '#9E2A2B',
  green: '#2D6A4F',
  black: '#2B2B2B',
};

const OFFICE_LABELS: Record<OfficeType, { zh: string; en: string }> = {
  morning_prayer: { zh: '早祷', en: 'Morning' },
  evening_prayer: { zh: '晚祷', en: 'Evening' },
  compline: { zh: '夜祷', en: 'Compline' },
  family_prayer: { zh: '家庭祷', en: 'Family' },
};

interface TopBarProps {
  visible: boolean;
  dateISO: string;
  todayISO: string;
  office: OfficeType;
  liturgicalColor: LiturgicalColor;
  primaryLang: Lang;
  isPreviousNightCompline: boolean;
  isOrdoMode: boolean;
  onChangeOffice: (office: OfficeType) => void;
  onStepDate: (deltaDays: number) => void;
  onJumpToday: () => void;
  onOpenCalendar: () => void;
  onOpenToc: () => void;
  onOpenAppearance: () => void;
  onOpenSettings: () => void;
}

function formatCompactDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (lang === 'zh') {
    const wk = ['日', '一', '二', '三', '四', '五', '六'][dt.getUTCDay()];
    return `${m}月${d}日 周${wk}`;
  }
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  const wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()];
  return `${wk}, ${mon} ${d}`;
}

export const TopBar: React.FC<TopBarProps> = ({
  visible,
  dateISO,
  todayISO,
  office,
  liturgicalColor,
  primaryLang,
  isPreviousNightCompline,
  isOrdoMode,
  onChangeOffice,
  onStepDate,
  onJumpToday,
  onOpenCalendar,
  onOpenToc,
  onOpenAppearance,
  onOpenSettings,
}) => {
  const [officeMenuOpen, setOfficeMenuOpen] = useState(false);
  const isToday = dateISO === todayISO;
  const barColor = LITURGICAL_HEX[liturgicalColor];

  return (
    <header
      id="reader-topbar"
      className={`topbar-shell fixed top-0 left-0 right-0 z-30 ${visible ? '' : 'topbar-hidden'}`}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg) 95%, transparent)',
        backdropFilter: 'blur(8px)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
      }}
    >
      <div className="h-[52px] px-2.5 flex items-center justify-between gap-1 max-w-2xl mx-auto">
        {/* Left: Office switcher capsule */}
        <div className="relative">
          <button
            id="btn-office-switcher"
            type="button"
            onClick={() => setOfficeMenuOpen((v) => !v)}
            className="h-8 px-2.5 rounded-full text-xs font-medium flex items-center gap-1 transition-colors"
            style={{
              backgroundColor: 'var(--surface)',
              color: 'var(--ink)',
              border: '1px solid var(--border)',
            }}
            aria-label="Switch Daily Office"
          >
            <span>{OFFICE_LABELS[office][primaryLang]}</span>
            <ChevronDown size={13} style={{ color: 'var(--muted)' }} />
          </button>

          {officeMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setOfficeMenuOpen(false)}
              />
              <div
                className="absolute left-0 mt-1.5 w-36 rounded-xl py-1 shadow-lg z-40"
                style={{
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                {(['morning_prayer', 'evening_prayer', 'compline', 'family_prayer'] as OfficeType[]).map(
                  (off) => {
                    const active = off === office;
                    return (
                      <button
                        key={off}
                        type="button"
                        onClick={() => {
                          setOfficeMenuOpen(false);
                          onChangeOffice(off);
                        }}
                        className="w-full text-left px-3 py-2 text-xs flex items-center justify-between"
                        style={{
                          color: active ? 'var(--rubric)' : 'var(--ink)',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        <span>{OFFICE_LABELS[off][primaryLang]}</span>
                        <span className="text-[10px]" style={{ color: 'var(--muted)' }}>
                          {OFFICE_LABELS[off][primaryLang === 'zh' ? 'en' : 'zh']}
                        </span>
                      </button>
                    );
                  },
                )}
              </div>
            </>
          )}
        </div>

        {/* Center: < Date > + Today quick chip + Cross-midnight Compline badge */}
        <div className="flex items-center gap-0.5 min-w-0">
          <button
            id="btn-prev-day"
            type="button"
            onClick={() => onStepDate(-1)}
            className="p-1.5 rounded-lg active:opacity-60"
            style={{ color: 'var(--muted)' }}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} />
          </button>

          <button
            id="btn-open-calendar"
            type="button"
            onClick={onOpenCalendar}
            className="px-1.5 py-1 rounded-lg flex flex-col items-center leading-tight active:opacity-70"
          >
            <span className="text-xs font-medium whitespace-nowrap">
              {formatCompactDate(dateISO, primaryLang)}
            </span>
            {isPreviousNightCompline && office === 'compline' && (
              <span
                className="text-[10px] leading-none mt-0.5"
                style={{ color: 'var(--rubric)' }}
              >
                {primaryLang === 'zh' ? '昨晚夜祷' : 'Last Night'}
              </span>
            )}
            {isOrdoMode && !(isPreviousNightCompline && office === 'compline') && (
              <span className="text-[10px] leading-none mt-0.5" style={{ color: 'var(--muted)' }}>
                Ordo
              </span>
            )}
          </button>

          <button
            id="btn-next-day"
            type="button"
            onClick={() => onStepDate(1)}
            className="p-1.5 rounded-lg active:opacity-60"
            style={{ color: 'var(--muted)' }}
            aria-label="Next day"
          >
            <ChevronRight size={16} />
          </button>

          {!isToday && (
            <button
              id="btn-jump-today"
              type="button"
              onClick={onJumpToday}
              className="ml-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--rubric)',
              }}
              aria-label="Jump to today"
            >
              {primaryLang === 'zh' ? '今' : 'Now'}
            </button>
          )}
        </div>

        {/* Right: TOC + Quick Appearance + Settings */}
        <div className="flex items-center gap-0.5">
          <button
            id="btn-open-toc"
            type="button"
            onClick={onOpenToc}
            className="p-2 rounded-lg active:opacity-60"
            style={{ color: 'var(--ink)' }}
            aria-label="Table of Contents"
          >
            <List size={17} />
          </button>
          <button
            id="btn-open-appearance"
            type="button"
            onClick={onOpenAppearance}
            className="p-2 rounded-lg active:opacity-60"
            style={{ color: 'var(--ink)' }}
            aria-label="Appearance & Quick Toggles"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            id="btn-open-settings"
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-lg active:opacity-60"
            style={{ color: 'var(--muted)' }}
            aria-label="System & Datapack Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      {/* 2.5px Liturgical Year Color Hairline (Section 7.3) */}
      <div
        className="w-full"
        style={{
          height: '2.5px',
          backgroundColor: barColor,
          opacity: 0.9,
        }}
        title={`Liturgical color: ${liturgicalColor}`}
      />
    </header>
  );
};
