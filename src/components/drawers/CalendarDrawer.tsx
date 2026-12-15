import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type {
  DatapackBundle,
  Lang,
  LectionarySystem,
  LiturgicalColor,
  OfficeType,
} from '../../types/datapack.ts';
import { getMonthCalendarGrid, resolveLiturgicalDay } from '../../engine/calendar1662.ts';
import { resolveLessons } from '../../engine/lectionary.ts';

const DOT_HEX: Record<LiturgicalColor, string> = {
  purple: '#5B3A70',
  white: '#C5A059',
  red: '#9E2A2B',
  green: '#2D6A4F',
  black: '#2B2B2B',
};

interface CalendarDrawerProps {
  open: boolean;
  selectedDateISO: string;
  office: OfficeType;
  lectionary: LectionarySystem;
  primaryLang: Lang;
  bundle: DatapackBundle;
  onSelectDate: (dateISO: string) => void;
  onClose: () => void;
}

export const CalendarDrawer: React.FC<CalendarDrawerProps> = ({
  open,
  selectedDateISO,
  office,
  lectionary,
  primaryLang,
  bundle,
  onSelectDate,
  onClose,
}) => {
  const [initYear, initMonth] = selectedDateISO.split('-').map(Number);
  const [viewYear, setViewYear] = useState(initYear);
  const [viewMonth, setViewMonth] = useState(initMonth);
  const [previewISO, setPreviewISO] = useState(selectedDateISO);

  useEffect(() => {
    if (open) {
      const [y, m] = selectedDateISO.split('-').map(Number);
      setViewYear(y);
      setViewMonth(m);
      setPreviewISO(selectedDateISO);
    }
  }, [open, selectedDateISO]);

  const cells = useMemo(
    () => getMonthCalendarGrid(viewYear, viewMonth, bundle.calendar),
    [viewYear, viewMonth, bundle.calendar],
  );

  const previewInfo = useMemo(
    () => resolveLiturgicalDay(previewISO, office, bundle.calendar),
    [previewISO, office, bundle.calendar],
  );

  const previewLessons = useMemo(
    () =>
      resolveLessons(
        previewISO,
        office === 'evening_prayer' ? 'evening_prayer' : 'morning_prayer',
        lectionary,
        previewInfo,
        bundle.civil1662,
        bundle.liturgical1961,
      ),
    [previewISO, office, lectionary, previewInfo, bundle.civil1662, bundle.liturgical1961],
  );

  if (!open) return null;

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth() + 1);
  };

  const weekdays =
    primaryLang === 'zh'
      ? ['日', '一', '二', '三', '四', '五', '六']
      : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <div
      id="calendar-drawer-backdrop"
      className="fixed inset-0 z-40 flex items-end justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.36)' }}
      onClick={onClose}
    >
      <div
        id="calendar-drawer"
        className="drawer-sheet w-full max-w-lg rounded-t-3xl px-4 pt-3 pb-6 max-h-[82vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          color: 'var(--ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full mx-auto mb-3" style={{ backgroundColor: 'var(--border)' }} />

        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg"
              style={{ color: 'var(--muted)' }}
              aria-label="Previous month"
            >
              <ChevronLeft size={18} />
            </button>
            <h2 className="text-sm font-semibold min-w-[112px] text-center">
              {primaryLang === 'zh'
                ? `${viewYear} 年 ${viewMonth} 月`
                : `${viewYear} · ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][viewMonth - 1]}`}
            </h2>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg"
              style={{ color: 'var(--muted)' }}
              aria-label="Next month"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--muted)' }}
            aria-label="Close calendar drawer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Weekday header */}
        <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
          {weekdays.map((w, i) => (
            <div
              key={i}
              className="text-[11px] font-medium py-1"
              style={{ color: i === 0 ? 'var(--rubric)' : 'var(--muted)' }}
            >
              {w}
            </div>
          ))}
        </div>

        {/* Month grid with Sunday/Red-Letter crimson markers */}
        <div className="grid grid-cols-7 gap-1 mb-4">
          {cells.map((cell) => {
            const isSelected = cell.dateISO === previewISO;
            const isActiveDay = cell.dateISO === selectedDateISO;
            return (
              <button
                key={cell.dateISO}
                type="button"
                onClick={() => setPreviewISO(cell.dateISO)}
                className="h-11 rounded-xl flex flex-col items-center justify-center relative transition-colors"
                style={{
                  opacity: cell.inCurrentMonth ? 1 : 0.32,
                  backgroundColor: isSelected
                    ? 'var(--ink)'
                    : isActiveDay
                      ? 'var(--surface)'
                      : 'transparent',
                  color: isSelected
                    ? 'var(--bg)'
                    : cell.isRedLetter || cell.isSunday
                      ? 'var(--rubric)'
                      : 'var(--ink)',
                  border: isActiveDay && !isSelected ? '1px solid var(--border)' : '1px solid transparent',
                }}
              >
                <span className="text-xs font-medium leading-none">{cell.day}</span>
                <span className="flex items-center gap-0.5 mt-1">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--bg)'
                        : cell.isRedLetter
                          ? '#9E2A2B'
                          : DOT_HEX[cell.liturgicalColor],
                      opacity: cell.isRedLetter || cell.isSunday ? 1 : 0.45,
                    }}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Bottom Day Preview Card */}
        <div
          className="rounded-2xl p-4"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: DOT_HEX[previewInfo.liturgicalColor] }}
              />
              <span className="text-xs font-semibold truncate">
                {previewInfo.dayTitle[primaryLang] ?? previewInfo.dayTitle.en}
              </span>
            </div>
            <span className="text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>
              {previewISO}
            </span>
          </div>

          <div className="text-xs space-y-1 mb-3" style={{ color: 'var(--muted)' }}>
            <div>
              {previewInfo.seasonLabel[primaryLang]} ·{' '}
              {lectionary === 'liturgical_1961'
                ? `1961 Year ${previewInfo.liturgicalYear1961 === 1 ? 'I' : 'II'}`
                : '1662 Civil'}
              {previewInfo.athanasianCreed
                ? primaryLang === 'zh'
                  ? ' · 亚他那修信经'
                  : ' · Athanasian Creed'
                : ''}
            </div>
            <div>
              {primaryLang === 'zh' ? '诗篇：' : 'Psalms: '}
              {previewInfo.psalmSelections
                .map((s) =>
                  s.startVerse != null && s.endVerse != null
                    ? `${s.number}:${s.startVerse}-${s.endVerse}`
                    : String(s.number),
                )
                .join(', ')}
            </div>
            {(previewLessons.lesson1 || previewLessons.lesson2) && (
              <div>
                {primaryLang === 'zh' ? '经课：' : 'Lessons: '}
                {[previewLessons.lesson1, previewLessons.lesson2].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectDate(previewISO);
              onClose();
            }}
            className="w-full py-2.5 rounded-xl text-xs font-medium"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            {primaryLang === 'zh' ? '前往该日日课' : 'Open This Date'}
          </button>
        </div>
      </div>
    </div>
  );
};
