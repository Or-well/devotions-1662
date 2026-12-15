import React from 'react';
import { X, Minus, Plus } from 'lucide-react';
import type { DevotionRole, Lang, ThemeMode, UserPreferences } from '../../types/datapack.ts';

interface AppearanceDrawerProps {
  open: boolean;
  prefs: UserPreferences;
  isOrdoMode: boolean;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onToggleOrdoMode: () => void;
  onClose: () => void;
}

const THEMES: Array<{ id: ThemeMode; zh: string; en: string; bg: string; ink: string }> = [
  { id: 'light', zh: '日间纸白', en: 'Paper', bg: '#FAF8F5', ink: '#1F1D1B' },
  { id: 'sepia', zh: '羊皮纸', en: 'Sepia', bg: '#F3ECD8', ink: '#2C231A' },
  { id: 'dark', zh: '夜间 OLED', en: 'OLED', bg: '#121212', ink: '#D6D2C8' },
];

export const AppearanceDrawer: React.FC<AppearanceDrawerProps> = ({
  open,
  prefs,
  isOrdoMode,
  onUpdatePrefs,
  onToggleOrdoMode,
  onClose,
}) => {
  if (!open) return null;
  const zh = prefs.primaryLang === 'zh';

  const ToggleRow: React.FC<{
    label: string;
    checked: boolean;
    onChange: (next: boolean) => void;
  }> = ({ label, checked, onChange }) => (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between py-2.5 px-1 text-sm"
    >
      <span>{label}</span>
      <span
        className="w-10 h-6 rounded-full p-0.5 transition-colors flex items-center"
        style={{
          backgroundColor: checked ? 'var(--rubric)' : 'var(--border)',
          justifyContent: checked ? 'flex-end' : 'flex-start',
        }}
      >
        <span className="w-5 h-5 rounded-full shadow-sm" style={{ backgroundColor: '#FFFFFF' }} />
      </span>
    </button>
  );

  return (
    <div
      id="appearance-drawer-backdrop"
      className="fixed inset-0 z-40 flex items-end justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.36)' }}
      onClick={onClose}
    >
      <div
        id="appearance-drawer"
        className="drawer-sheet w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-7 max-h-[82vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          color: 'var(--ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full mx-auto mb-3" style={{ backgroundColor: 'var(--border)' }} />

        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold">
            {zh ? '外观与快捷开关' : 'Appearance & Quick Toggles'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--muted)' }}
            aria-label="Close appearance drawer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Theme Swatches */}
        <div className="grid grid-cols-3 gap-2.5 mb-5">
          {THEMES.map((t) => {
            const active = prefs.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdatePrefs({ theme: t.id })}
                className="py-2.5 px-2 rounded-xl text-xs font-medium flex flex-col items-center gap-1.5"
                style={{
                  backgroundColor: t.bg,
                  color: t.ink,
                  border: active ? '2px solid var(--rubric)' : '1px solid var(--border)',
                }}
              >
                <span>{zh ? t.zh : t.en}</span>
              </button>
            );
          })}
        </div>

        {/* Font Size 14px–24px */}
        <div
          className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 mb-4"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)',
          }}
        >
          <span className="text-xs font-medium">{zh ? '正文字号' : 'Font Size'}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onUpdatePrefs({ fontSize: Math.max(14, prefs.fontSize - 1) })}
              className="p-1.5 rounded-lg"
              style={{ backgroundColor: 'var(--bg)', border: '1px solid var(--border)' }}
              aria-label="Decrease font size"
            >
              <Minus size={14} />
            </button>
            <span className="text-xs font-mono w-10 text-center">{prefs.fontSize}px</span>
            <button
              type="button"
              onClick={() => onUpdatePrefs({ fontSize: Math.min(24, prefs.fontSize + 1) })}
              className="p-1.5 rounded-lg"
              style={{ backgroundColor: 'var(--bg)', border: '1px solid var(--border)' }}
              aria-label="Increase font size"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* Primary Language & Lay/Priest Mode segmented pills */}
        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <div
            className="p-1 rounded-xl flex"
            style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            {(['zh', 'en'] as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onUpdatePrefs({ primaryLang: l })}
                className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors"
                style={{
                  backgroundColor: prefs.primaryLang === l ? 'var(--bg)' : 'transparent',
                  color: prefs.primaryLang === l ? 'var(--ink)' : 'var(--muted)',
                }}
              >
                {l === 'zh' ? '中文主语' : 'English'}
              </button>
            ))}
          </div>

          <div
            className="p-1 rounded-xl flex"
            style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            {(['lay', 'priest'] as DevotionRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onUpdatePrefs({ role: r })}
                className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors"
                style={{
                  backgroundColor: prefs.role === r ? 'var(--bg)' : 'transparent',
                  color: prefs.role === r ? 'var(--ink)' : 'var(--muted)',
                }}
              >
                {r === 'lay' ? (zh ? '平信徒' : 'Lay') : zh ? '司铎' : 'Priest'}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Switches */}
        <div
          className="divide-y"
          style={{ borderColor: 'var(--border)' }}
        >
          <ToggleRow
            label={zh ? 'Ordo 纯提纲视图' : 'Ordo Outline View'}
            checked={isOrdoMode}
            onChange={() => onToggleOrdoMode()}
          />
          <ToggleRow
            label={zh ? '显示圣经节号' : 'Show Scripture Verse Numbers'}
            checked={prefs.showVerseNumbers}
            onChange={(v) => onUpdatePrefs({ showVerseNumbers: v })}
          />
          <ToggleRow
            label={zh ? '显示 IVP 诗篇唱诵标点 (| || • * § 3)' : 'Show IVP Psalter Pointing'}
            checked={prefs.showPointing}
            onChange={(v) => onUpdatePrefs({ showPointing: v })}
          />
          <ToggleRow
            label={zh ? '1662 古词虚线下划线提示' : '1662 Glossary Underlines'}
            checked={prefs.showGlossaryHints}
            onChange={(v) => onUpdatePrefs({ showGlossaryHints: v })}
          />
          <ToggleRow
            label={zh ? '祝文双语交错展开' : 'Interleaved Bilingual Collects'}
            checked={prefs.bilingualInterleavedCollects}
            onChange={(v) => onUpdatePrefs({ bilingualInterleavedCollects: v })}
          />
          <ToggleRow
            label={zh ? '诗篇双语交错展开' : 'Interleaved Bilingual Psalms'}
            checked={prefs.bilingualInterleavedPsalms}
            onChange={(v) => onUpdatePrefs({ bilingualInterleavedPsalms: v })}
          />
        </div>
      </div>
    </div>
  );
};
