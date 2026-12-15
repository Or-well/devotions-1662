import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, BookMarked, Loader2 } from 'lucide-react';
import type {
  AssembledSlot,
  DatapackBundle,
  GlossaryEntry,
  OfficeType,
  PrayerEntry,
  ScripturePassage,
  UserPreferences,
} from './types/datapack.ts';
import {
  addDays,
  formatISODate,
  parseISODate,
  psalmSelectionToScriptureRef,
  resolveDefaultOfficeAndDate,
} from './engine/calendar1662.ts';
import { assembleOffice } from './engine/assembler.ts';
import {
  getActivePackStatus,
  loadActiveDatapackBundle,
  pickAndImportDatapack,
  setNativeKeepScreenOn,
  syncNativeTheme,
  type ActivePackPointer,
  type ImportProgressEvent,
} from './adapters/datapackLoader.ts';
import { fetchScripturePassage } from './adapters/bibleRepo.ts';
import { FirstRunImport } from './components/FirstRunImport.tsx';
import { TopBar } from './components/TopBar.tsx';
import { BilingualBlock } from './components/BilingualBlock.tsx';
import { ParagraphScripture } from './components/ParagraphScripture.tsx';
import { PointedText, stripPointing } from './components/PointedText.tsx';
import { GlossaryAnnotatedText, GlossaryPopover } from './components/GlossaryPopover.tsx';
import { OrdoOutlineView } from './components/OrdoOutlineView.tsx';
import { CalendarDrawer } from './components/drawers/CalendarDrawer.tsx';
import { TocDrawer } from './components/drawers/TocDrawer.tsx';
import { AppearanceDrawer } from './components/drawers/AppearanceDrawer.tsx';
import { AdditionalPrayersDrawer } from './components/drawers/AdditionalPrayersDrawer.tsx';
import { SettingsPage } from './components/SettingsPage.tsx';

const PREFS_STORAGE_KEY = 'devotions1662_prefs';

const DEFAULT_PREFS: UserPreferences = {
  theme: 'sepia',
  fontSize: 17,
  primaryLang: 'zh',
  role: 'lay',
  lectionary: 'liturgical_1961',
  enTranslation: 'kjv',
  zhTranslation: 'cuv',
  showVerseNumbers: true,
  showPointing: true,
  showGlossaryHints: true,
  bilingualInterleavedCollects: false,
  bilingualInterleavedPsalms: false,
  includeOptionalBracketedVerses: true,
  useModernPsalter: false,
  keepScreenOn: true,
};

function loadSavedPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<UserPreferences>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export const App: React.FC = () => {
  const [prefs, setPrefs] = useState<UserPreferences>(loadSavedPrefs);
  const [bootLoading, setBootLoading] = useState(true);
  const [appVersion, setAppVersion] = useState('0.1.0');
  const [activePack, setActivePack] = useState<ActivePackPointer | null>(null);
  const [bundle, setBundle] = useState<DatapackBundle | null>(null);

  // Import state (First-Run + Hot-Swap Blocking Lock)
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgressEvent | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Initial office + cross-midnight Compline date
  const initialClock = useMemo(() => resolveDefaultOfficeAndDate(), []);
  const [dateISO, setDateISO] = useState(initialClock.dateISO);
  const [office, setOffice] = useState<OfficeType>(initialClock.office);
  const [isPreviousNightCompline, setIsPreviousNightCompline] = useState(
    initialClock.isPreviousNightCompline,
  );

  // Reading view states
  const [isOrdoMode, setIsOrdoMode] = useState(false);
  const [canticleChoices, setCanticleChoices] = useState<Record<string, string>>({});
  const [collapsedSlots, setCollapsedSlots] = useState<Record<string, boolean>>({
    exhortation: true,
  });
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [topbarVisible, setTopbarVisible] = useState(true);

  // Flat topology overlays (1 Main Screen + 4 Overlays + Settings)
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [extrasDrawerPrayers, setExtrasDrawerPrayers] = useState<PrayerEntry[] | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeGlossary, setActiveGlossary] = useState<GlossaryEntry | null>(null);
  const [exitToast, setExitToast] = useState(false);

  // Scripture passages cache for Lesson 1 & Lesson 2 (primary + secondary translations)
  const [passages, setPassages] = useState<
    Record<string, { primary: ScripturePassage | null; secondary: ScripturePassage | null }>
  >({});
  const [loadingPassages, setLoadingPassages] = useState(false);

  // Optional modern Bible-translation Psalter passages (only queried when prefs.useModernPsalter is true)
  const [modernPsalmPassages, setModernPsalmPassages] = useState<
    Record<string, { primary: ScripturePassage | null; secondary: ScripturePassage | null }>
  >({});
  const [loadingModernPsalms, setLoadingModernPsalms] = useState(false);

  // Dual Anchor (`slot_id + verse`) scroll preservation refs
  const savedAnchorRef = useRef<string | null>(null);
  const lastBackPressRef = useRef<number>(0);

  // Persist prefs + sync theme & font size
  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    // Capture current visible reading anchor BEFORE re-layout!
    const anchors = document.querySelectorAll<HTMLElement>('[data-anchor]');
    for (const el of anchors) {
      const rect = el.getBoundingClientRect();
      if (rect.top >= 48 && rect.top < window.innerHeight * 0.6) {
        savedAnchorRef.current = el.dataset.anchor ?? null;
        break;
      }
    }
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    syncNativeTheme(prefs.theme);
    document.documentElement.style.setProperty('--reader-font-size', `${prefs.fontSize}px`);
  }, [prefs.theme, prefs.fontSize]);

  // Restore dual anchor after theme / font size / primaryLang / Ordo toggle
  useLayoutEffect(() => {
    if (!savedAnchorRef.current || isOrdoMode || settingsOpen) return;
    const target = document.querySelector<HTMLElement>(
      `[data-anchor="${CSS.escape(savedAnchorRef.current)}"]`,
    );
    if (target) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
      window.scrollBy(0, -64);
    }
    savedAnchorRef.current = null;
  }, [prefs.fontSize, prefs.theme, prefs.primaryLang, prefs.role, isOrdoMode, settingsOpen]);

  // Wake Lock: KEEP_SCREEN_ON only on Main Reader, released on Settings / background (Section 7.2.5)
  useEffect(() => {
    const shouldKeepOn = Boolean(bundle) && !settingsOpen && prefs.keepScreenOn;
    setNativeKeepScreenOn(shouldKeepOn);

    const onVis = () => {
      if (document.hidden) {
        setNativeKeepScreenOn(false);
      } else {
        setNativeKeepScreenOn(shouldKeepOn);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      setNativeKeepScreenOn(false);
    };
  }, [bundle, settingsOpen, prefs.keepScreenOn]);

  // Cold-start datapack status check
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await getActivePackStatus();
        if (cancelled) return;
        setAppVersion(status.app_version);
        if (status.installed && status.active) {
          setActivePack(status.active);
          const loaded = await loadActiveDatapackBundle();
          if (!cancelled) setBundle(loaded);
        }
      } catch (err) {
        if (!cancelled) {
          setImportError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setBootLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Assemble current office
  const assembled = useMemo(() => {
    if (!bundle) return null;
    return assembleOffice(bundle, {
      dateISO,
      office,
      role: prefs.role,
      lectionary: prefs.lectionary,
      primaryLang: prefs.primaryLang,
      canticleChoices,
    });
  }, [bundle, dateISO, office, prefs.role, prefs.lectionary, prefs.primaryLang, canticleChoices]);

  // Load Lesson 1 & Lesson 2 passages from Rust read-only rusqlite
  useEffect(() => {
    if (!bundle || !assembled) return;
    let cancelled = false;
    const primaryTrans = prefs.primaryLang === 'zh' ? prefs.zhTranslation : prefs.enTranslation;
    const secondaryTrans = prefs.primaryLang === 'zh' ? prefs.enTranslation : prefs.zhTranslation;

    const scriptureSlots = assembled.slots.filter(
      (s) => s.type === 'dynamic_scripture' && s.scriptureRef,
    );
    if (scriptureSlots.length === 0) {
      setPassages({});
      return;
    }

    setLoadingPassages(true);
    (async () => {
      const next: Record<string, { primary: ScripturePassage | null; secondary: ScripturePassage | null }> =
        {};
      for (const slot of scriptureSlots) {
        if (!slot.scriptureRef) continue;
        const [p1, p2] = await Promise.all([
          fetchScripturePassage({
            reference: slot.scriptureRef,
            translationId: primaryTrans,
            manifest: bundle.manifest,
            versification: bundle.versification,
            includeOptionalBrackets: prefs.includeOptionalBracketedVerses,
          }),
          fetchScripturePassage({
            reference: slot.scriptureRef,
            translationId: secondaryTrans,
            manifest: bundle.manifest,
            versification: bundle.versification,
            includeOptionalBrackets: prefs.includeOptionalBracketedVerses,
          }),
        ]);
        next[slot.slotId] = { primary: p1, secondary: p2 };
      }
      if (!cancelled) {
        setPassages(next);
        setLoadingPassages(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    bundle,
    assembled,
    prefs.primaryLang,
    prefs.zhTranslation,
    prefs.enTranslation,
    prefs.includeOptionalBracketedVerses,
  ]);

  // Load modern translation Psalms from bibles.sqlite ONLY when explicitly enabled (Section 4.2)
  useEffect(() => {
    if (!bundle || !assembled || !prefs.useModernPsalter) {
      setModernPsalmPassages({});
      setLoadingModernPsalms(false);
      return;
    }
    let cancelled = false;
    const primaryTrans = prefs.primaryLang === 'zh' ? prefs.zhTranslation : prefs.enTranslation;
    const secondaryTrans = prefs.primaryLang === 'zh' ? prefs.enTranslation : prefs.zhTranslation;

    const psalterSlots = assembled.slots.filter(
      (s) => s.type === 'dynamic_psalter' && s.psalmSelections && s.psalmSelections.length > 0,
    );
    if (psalterSlots.length === 0) {
      setModernPsalmPassages({});
      return;
    }

    setLoadingModernPsalms(true);
    (async () => {
      const next: Record<string, { primary: ScripturePassage | null; secondary: ScripturePassage | null }> =
        {};
      for (const slot of psalterSlots) {
        for (const sel of slot.psalmSelections ?? []) {
          const ref = psalmSelectionToScriptureRef(sel);
          const key = `${slot.slotId}:${ref}`;
          const [p1, p2] = await Promise.all([
            fetchScripturePassage({
              reference: ref,
              translationId: primaryTrans,
              manifest: bundle.manifest,
              versification: bundle.versification,
            }),
            fetchScripturePassage({
              reference: ref,
              translationId: secondaryTrans,
              manifest: bundle.manifest,
              versification: bundle.versification,
            }),
          ]);
          next[key] = { primary: p1, secondary: p2 };
        }
      }
      if (!cancelled) {
        setModernPsalmPassages(next);
        setLoadingModernPsalms(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    bundle,
    assembled,
    prefs.useModernPsalter,
    prefs.primaryLang,
    prefs.zhTranslation,
    prefs.enTranslation,
  ]);

  // Immersive TopBar scroll hide (>40px down) / show (>20px up) — NEVER tap-blank-space!
  useEffect(() => {
    let lastY = window.scrollY;
    let downAccum = 0;
    let upAccum = 0;

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;

      if (y <= 16) {
        setTopbarVisible(true);
        downAccum = 0;
        upAccum = 0;
      } else if (dy > 0) {
        downAccum += dy;
        upAccum = 0;
        if (downAccum > 40) setTopbarVisible(false);
      } else if (dy < 0) {
        upAccum += -dy;
        downAccum = 0;
        if (upAccum > 20) setTopbarVisible(true);
      }

      // Track active slot for TOC drawer highlight
      const slotEls = document.querySelectorAll<HTMLElement>('[data-slot-id]');
      let current: string | null = null;
      for (const el of slotEls) {
        if (el.getBoundingClientRect().top <= 110) {
          current = el.dataset.slotId ?? null;
        }
      }
      if (current) setActiveSlotId(current);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Android Back-button stack: Popover -> Drawers -> Settings -> MainReader (2s double-back exit)
  useEffect(() => {
    window.__DEVOTIONS_ON_BACK__ = () => {
      if (importing) return 'HANDLED';
      if (activeGlossary) {
        setActiveGlossary(null);
        return 'HANDLED';
      }
      if (extrasDrawerPrayers) {
        setExtrasDrawerPrayers(null);
        return 'HANDLED';
      }
      if (appearanceOpen) {
        setAppearanceOpen(false);
        return 'HANDLED';
      }
      if (tocOpen) {
        setTocOpen(false);
        return 'HANDLED';
      }
      if (calendarOpen) {
        setCalendarOpen(false);
        return 'HANDLED';
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return 'HANDLED';
      }
      if (isOrdoMode) {
        setIsOrdoMode(false);
        return 'HANDLED';
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return 'EXIT';
      }
      lastBackPressRef.current = now;
      setExitToast(true);
      window.setTimeout(() => setExitToast(false), 2000);
      return 'HANDLED';
    };
    return () => {
      delete window.__DEVOTIONS_ON_BACK__;
    };
  }, [
    importing,
    activeGlossary,
    extrasDrawerPrayers,
    appearanceOpen,
    tocOpen,
    calendarOpen,
    settingsOpen,
    isOrdoMode,
  ]);

  // Explicit Date / Office change resets scroll to top (Section 7.2.2)
  const handleChangeDate = (nextISO: string) => {
    setDateISO(nextISO);
    setIsPreviousNightCompline(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleStepDate = (delta: number) => {
    const next = formatISODate(addDays(parseISODate(dateISO), delta));
    handleChangeDate(next);
  };

  const handleJumpToday = () => {
    const nowRes = resolveDefaultOfficeAndDate();
    setDateISO(nowRes.dateISO);
    setOffice(nowRes.office);
    setIsPreviousNightCompline(nowRes.isPreviousNightCompline);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleChangeOffice = (nextOffice: OfficeType) => {
    setOffice(nextOffice);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleImportPack = async () => {
    setImporting(true);
    setImportError(null);
    setImportProgress(null);
    try {
      const ptr = await pickAndImportDatapack((ev) => setImportProgress(ev));
      if (!ptr) {
        setImporting(false);
        return;
      }
      const reloaded = await loadActiveDatapackBundle();
      setActivePack(ptr);
      setBundle(reloaded);
      setSettingsOpen(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const scrollToSlot = (slotId: string) => {
    const el = document.querySelector<HTMLElement>(`[data-slot-id="${CSS.escape(slotId)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.scrollBy(0, -64);
    }
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg)' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--muted)' }} />
      </div>
    );
  }

  // Page 0: First-Run Import Gate
  if (!bundle || !assembled) {
    return (
      <FirstRunImport
        importing={importing}
        progress={importProgress}
        error={importError}
        onImportClick={handleImportPack}
      />
    );
  }

  // Page 2: System & Data Management
  if (settingsOpen) {
    return (
      <>
        <SettingsPage
          appVersion={appVersion}
          prefs={prefs}
          manifest={bundle.manifest}
          activePack={activePack}
          importing={importing}
          onUpdatePrefs={updatePrefs}
          onImportNewPack={handleImportPack}
          onBack={() => setSettingsOpen(false)}
        />
        {importing && (
          <div
            className="fixed inset-0 z-50 flex flex-col items-center justify-center px-8 text-center"
            style={{ backgroundColor: 'rgba(18,18,18,0.78)', color: '#FAF8F5' }}
          >
            <Loader2 size={28} className="animate-spin mb-4" />
            <div className="text-sm font-medium mb-1">
              {importProgress?.message_zh ?? '正在原子热替换本地数据包…'}
            </div>
            <div className="text-xs opacity-75">
              {importProgress
                ? `Step ${importProgress.step}/${importProgress.total_steps} · ${importProgress.message_en}`
                : '请勿退出应用，原数据包在切换完成前将保持完好'}
            </div>
          </div>
        )}
      </>
    );
  }

  const primaryLang = prefs.primaryLang;
  const secondaryLang = primaryLang === 'zh' ? 'en' : 'zh';
  const todayISO = formatISODate(
    new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())),
  );

  const renderEnText = (text: string, pointed?: string) => {
    if (pointed && prefs.showPointing) {
      return <PointedText text={pointed} showPointing={true} />;
    }
    const cleanText = pointed ? stripPointing(text) : text;
    return (
      <GlossaryAnnotatedText
        text={cleanText}
        glossary={bundle.glossary}
        enabled={prefs.showGlossaryHints}
        onSelectEntry={setActiveGlossary}
      />
    );
  };

  const renderPrayerSlotBody = (slot: AssembledSlot) => {
    const prayer = slot.prayer;
    if (!prayer) return null;

    // Versicle & Response 2-column Flex layout (Section 7.4)
    if (prayer.lines && prayer.lines.length > 0) {
      const renderLines = (lang: 'zh' | 'en') => (
        <div className="space-y-1">
          {prayer.lines!.map((ln, idx) => {
            const label =
              ln.label?.[lang] ??
              (lang === 'zh'
                ? ln.speaker === 'V' || ln.speaker === 'O'
                  ? '启：'
                  : '应：'
                : `${ln.speaker}.`);
            const txt = ln.text[lang] ?? ln.text.en ?? ln.text.zh ?? '';
            return (
              <div key={idx} className="vr-row">
                <span className="vr-label">{label}</span>
                <span className="vr-text">
                  {lang === 'en' ? renderEnText(txt) : txt}
                </span>
              </div>
            );
          })}
        </div>
      );

      return (
        <BilingualBlock
          primaryLang={primaryLang}
          primaryContent={renderLines(primaryLang)}
          secondaryContent={renderLines(secondaryLang)}
          anchorId={`${slot.slotId}:0:1`}
        />
      );
    }

    // Structured bilingual paragraphs (liturgy.schema.json `prayer.paragraphs`)
    if (prayer.paragraphs && prayer.paragraphs.length > 0) {
      const enParas = prayer.paragraphs.map((p) => p.en).filter((s): s is string => Boolean(s));
      const zhParas = prayer.paragraphs.map((p) => p.zh).filter((s): s is string => Boolean(s));
      const enNode =
        enParas.length > 0 ? (
          <div className="space-y-2.5">
            {enParas.map((para, i) => (
              <p key={i} className="m-0">
                {renderEnText(para)}
              </p>
            ))}
          </div>
        ) : null;
      const zhNode =
        zhParas.length > 0 ? (
          <div className="space-y-2.5">
            {zhParas.map((para, i) => (
              <p key={i} className="m-0">
                {para}
              </p>
            ))}
          </div>
        ) : null;

      return (
        <BilingualBlock
          primaryLang={primaryLang}
          primaryContent={primaryLang === 'zh' ? zhNode : enNode}
          secondaryContent={primaryLang === 'zh' ? enNode : zhNode}
          anchorId={`${slot.slotId}:0:1`}
        />
      );
    }

    // Pointed canticle lines or standard prayer body (with optional zh_variant)
    const zhBody = slot.zhVariantPrayer?.body?.zh ?? prayer.body?.zh ?? null;
    const enNode =
      prayer.pointed_en && prefs.showPointing ? (
        <div className="space-y-2">
          {prayer.pointed_en.map((line, i) => (
            <p key={i} className="m-0">
              {renderEnText(line, line)}
            </p>
          ))}
        </div>
      ) : prayer.body?.en ? (
        <div className="space-y-2.5">
          {prayer.body.en.split('\n').map((para, i) => (
            <p key={i} className="m-0">
              {renderEnText(para)}
            </p>
          ))}
        </div>
      ) : prayer.pointed_en ? (
        <div className="space-y-2">
          {prayer.pointed_en.map((line, i) => (
            <p key={i} className="m-0">
              {renderEnText(line, line)}
            </p>
          ))}
        </div>
      ) : null;

    const zhNode = zhBody ? (
      <div className="space-y-2.5">
        {zhBody.split('\n').map((para, i) => (
          <p key={i} className="m-0">
            {para}
          </p>
        ))}
      </div>
    ) : null;

    return (
      <BilingualBlock
        primaryLang={primaryLang}
        primaryContent={primaryLang === 'zh' ? zhNode : enNode}
        secondaryContent={primaryLang === 'zh' ? enNode : zhNode}
        anchorId={`${slot.slotId}:0:1`}
      />
    );
  };

  return (
    <div id="main-reader-shell" className="min-h-screen" style={{ backgroundColor: 'var(--bg)' }}>
      <TopBar
        visible={topbarVisible}
        dateISO={dateISO}
        todayISO={todayISO}
        office={office}
        liturgicalColor={assembled.dayInfo.liturgicalColor}
        primaryLang={primaryLang}
        isPreviousNightCompline={isPreviousNightCompline}
        isOrdoMode={isOrdoMode}
        onChangeOffice={handleChangeOffice}
        onStepDate={handleStepDate}
        onJumpToday={handleJumpToday}
        onOpenCalendar={() => setCalendarOpen(true)}
        onOpenToc={() => setTocOpen(true)}
        onOpenAppearance={() => setAppearanceOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Page 1: Main Reader Canvas */}
      <main
        id="main-reader"
        className="max-w-2xl mx-auto px-5 pt-[74px] pb-24 reader-body"
      >
        {/* Liturgical Day Header */}
        <header className="mb-7 pb-5" style={{ borderBottom: '1px solid var(--border)' }}>
          <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5" style={{ color: 'var(--rubric)' }}>
            <span>{assembled.dayInfo.seasonLabel[primaryLang]}</span>
            <span>·</span>
            <span>
              {prefs.lectionary === 'liturgical_1961'
                ? `1961 Year ${assembled.dayInfo.liturgicalYear1961 === 1 ? 'I' : 'II'}`
                : '1662 Civil'}
            </span>
            <span>·</span>
            <span>{prefs.role === 'lay' ? (primaryLang === 'zh' ? '平信徒独诵' : 'Lay Mode') : primaryLang === 'zh' ? '司铎模式' : 'Priest Mode'}</span>
            {assembled.dayInfo.isFirstEvensong && (
              <>
                <span>·</span>
                <span>{primaryLang === 'zh' ? '前夕晚祷' : 'First Evensong'}</span>
              </>
            )}
          </div>
          <h1
            className={`text-xl font-semibold m-0 ${primaryLang === 'zh' ? 'lang-zh' : 'lang-en'}`}
          >
            {assembled.dayInfo.dayTitle[primaryLang] ?? assembled.dayInfo.dayTitle.en}
          </h1>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {assembled.dayInfo.dayTitle[secondaryLang]}
          </div>
        </header>

        {isOrdoMode ? (
          <OrdoOutlineView
            assembled={assembled}
            primaryLang={primaryLang}
            onJumpToSlotInFullText={(slotId) => {
              savedAnchorRef.current = `${slotId}:0:1`;
              setIsOrdoMode(false);
              requestAnimationFrame(() => scrollToSlot(slotId));
            }}
          />
        ) : (
          <div className="space-y-8">
            {assembled.slots.map((slot) => {
              const title = slot.title[primaryLang] ?? slot.title.en ?? slot.slotId;
              const isCollapsed = Boolean(slot.collapsible && collapsedSlots[slot.slotId]);

              return (
                <section
                  key={`${dateISO}:${office}:${slot.slotId}`}
                  data-slot-id={slot.slotId}
                  data-anchor={`${slot.slotId}:0:0`}
                  className="scroll-mt-16"
                >
                  {/* Slot Header Row */}
                  <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {slot.collapsible ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSlots((prev) => ({
                              ...prev,
                              [slot.slotId]: !prev[slot.slotId],
                            }))
                          }
                          className="flex items-center gap-1.5 text-left"
                        >
                          {isCollapsed ? (
                            <ChevronRight size={15} style={{ color: 'var(--rubric)' }} />
                          ) : (
                            <ChevronDown size={15} style={{ color: 'var(--rubric)' }} />
                          )}
                          <h2
                            className="text-sm font-semibold tracking-wide m-0"
                            style={{ color: 'var(--rubric)' }}
                          >
                            {title}
                          </h2>
                        </button>
                      ) : (
                        <h2
                          className="text-sm font-semibold tracking-wide m-0"
                          style={{ color: 'var(--rubric)' }}
                        >
                          {title}
                        </h2>
                      )}
                      {slot.subtitle && (
                        <span className="text-xs ml-1" style={{ color: 'var(--muted)' }}>
                          {slot.subtitle[primaryLang] ?? slot.subtitle.en}
                        </span>
                      )}
                    </div>

                    {/* Canticle inline segmented capsule (Section 7.3) */}
                    {slot.type === 'canticle_choice' && slot.canticleOptions && (
                      <div
                        className="inline-flex rounded-full p-0.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--surface)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        {slot.canticleOptions.map((opt) => {
                          const selected = opt.id === slot.selectedCanticleId;
                          const shortLabel =
                            (opt.prayer.title[primaryLang] ?? opt.id).split('（')[0].split(' (')[0];
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={opt.disabled}
                              title={opt.disabledReason?.[primaryLang]}
                              onClick={() =>
                                setCanticleChoices((prev) => ({ ...prev, [slot.slotId]: opt.id }))
                              }
                              className="px-2.5 py-0.5 rounded-full transition-colors disabled:opacity-40"
                              style={{
                                backgroundColor: selected ? 'var(--bg)' : 'transparent',
                                color: selected ? 'var(--rubric)' : 'var(--muted)',
                                fontWeight: selected ? 600 : 400,
                              }}
                            >
                              {shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Disabled canticle rubric explanation */}
                  {slot.type === 'canticle_choice' &&
                    slot.canticleOptions?.some((o) => o.disabled && o.disabledReason) && (
                      <p className={`rubric-text mb-2.5 ${primaryLang === 'zh' ? 'lang-zh' : 'lang-en'}`}>
                        {slot.canticleOptions
                          .filter((o) => o.disabled && o.disabledReason)
                          .map((o) => `${o.prayer.title[primaryLang]}：${o.disabledReason?.[primaryLang]}`)
                          .join(' · ')}
                      </p>
                    )}

                  {/* Rubric line */}
                  {slot.rubric && !isCollapsed && (
                    <p className={`rubric-text mb-2.5 ${primaryLang === 'zh' ? 'lang-zh' : 'lang-en'}`}>
                      {slot.rubric[primaryLang] ?? slot.rubric.en ?? slot.rubric.zh}
                    </p>
                  )}

                  {isCollapsed ? null : slot.type === 'dynamic_psalter' && slot.psalms ? (
                    <div className="space-y-6">
                      {prefs.useModernPsalter && slot.psalmSelections
                        ? slot.psalmSelections.map((sel, sIdx) => {
                            const ref = psalmSelectionToScriptureRef(sel);
                            const key = `${slot.slotId}:${ref}`;
                            const entry = modernPsalmPassages[key];
                            const fallbackPsalm = slot.psalms?.[sIdx];
                            return (
                              <div key={ref}>
                                <div className="flex items-baseline justify-between mb-2">
                                  <h3 className="text-sm font-semibold m-0">
                                    {fallbackPsalm?.title[primaryLang] ?? ref}
                                  </h3>
                                  <span
                                    className="text-[11px] px-1.5 py-0.5 rounded"
                                    style={{
                                      backgroundColor: 'var(--surface)',
                                      color: 'var(--muted)',
                                      border: '1px solid var(--border)',
                                    }}
                                  >
                                    {(primaryLang === 'zh'
                                      ? prefs.zhTranslation
                                      : prefs.enTranslation
                                    ).toUpperCase()}
                                  </span>
                                </div>
                                <BilingualBlock
                                  primaryLang={primaryLang}
                                  primaryContent={
                                    <ParagraphScripture
                                      slotId={`${slot.slotId}_p${sel.number}`}
                                      passage={entry?.primary ?? null}
                                      lang={primaryLang}
                                      showVerseNumbers={prefs.showVerseNumbers}
                                      loading={loadingModernPsalms}
                                    />
                                  }
                                  secondaryContent={
                                    entry?.secondary ? (
                                      <ParagraphScripture
                                        slotId={`${slot.slotId}_p${sel.number}_sec`}
                                        passage={entry.secondary}
                                        lang={secondaryLang}
                                        showVerseNumbers={prefs.showVerseNumbers}
                                      />
                                    ) : null
                                  }
                                  forceExpanded={prefs.bilingualInterleavedPsalms}
                                  anchorId={`${slot.slotId}:${sel.number}:${sel.startVerse ?? 1}`}
                                />
                              </div>
                            );
                          })
                        : slot.psalms.map((psalm) => (
                            <div key={psalm.number}>
                              <div className="flex items-baseline justify-between mb-2">
                                <h3 className="text-sm font-semibold m-0">
                                  {psalm.title[primaryLang] ?? `Psalm ${psalm.number}`}
                                </h3>
                                {psalm.latin_title && (
                                  <span
                                    className="text-xs italic lang-en"
                                    style={{ color: 'var(--muted)' }}
                                  >
                                    {psalm.latin_title}
                                  </span>
                                )}
                              </div>
                              {psalm.verses.length === 0 ? (
                                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                                  {primaryLang === 'zh'
                                    ? `（当前示例数据包尚未收录诗篇第 ${psalm.number} 篇全文）`
                                    : `(Psalm ${psalm.number} text not yet populated in this sample datapack)`}
                                </p>
                              ) : (
                                <div className="space-y-2.5">
                                  {psalm.verses.map((v) => {
                                    const enPsalmNode = (
                                      <span>
                                        {prefs.showVerseNumbers && <sup className="verse-sup">{v.verse}</sup>}
                                        {v.en_pointed && prefs.showPointing ? (
                                          <PointedText text={v.en_pointed} showPointing={true} />
                                        ) : (
                                          renderEnText(v.en)
                                        )}
                                      </span>
                                    );
                                    const zhPsalmNode = (
                                      <span>
                                        {prefs.showVerseNumbers && <sup className="verse-sup">{v.verse}</sup>}
                                        {v.zh}
                                      </span>
                                    );
                                    return (
                                      <BilingualBlock
                                        key={v.verse}
                                        primaryLang={primaryLang}
                                        primaryContent={primaryLang === 'zh' ? zhPsalmNode : enPsalmNode}
                                        secondaryContent={primaryLang === 'zh' ? enPsalmNode : zhPsalmNode}
                                        forceExpanded={prefs.bilingualInterleavedPsalms}
                                        anchorId={`${slot.slotId}:${psalm.number}:${v.verse}`}
                                      />
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ))}
                    </div>
                  ) : slot.type === 'dynamic_scripture' ? (
                    <BilingualBlock
                      primaryLang={primaryLang}
                      primaryContent={
                        <ParagraphScripture
                          slotId={slot.slotId}
                          passage={passages[slot.slotId]?.primary ?? null}
                          lang={primaryLang}
                          showVerseNumbers={prefs.showVerseNumbers}
                          loading={loadingPassages}
                        />
                      }
                      secondaryContent={
                        passages[slot.slotId]?.secondary ? (
                          <ParagraphScripture
                            slotId={`${slot.slotId}_sec`}
                            passage={passages[slot.slotId]?.secondary ?? null}
                            lang={secondaryLang}
                            showVerseNumbers={prefs.showVerseNumbers}
                          />
                        ) : null
                      }
                      anchorId={`${slot.slotId}:0:1`}
                    />
                  ) : (slot.type === 'dynamic_collect' || slot.type === 'dynamic_collect_list') &&
                    slot.collects ? (
                    <div className="space-y-4">
                      {slot.collects.map((col) => (
                        <div key={col.id}>
                          {slot.collects!.length > 1 && (
                            <div className="text-xs font-medium mb-1" style={{ color: 'var(--muted)' }}>
                              {col.title[primaryLang] ?? col.title.en}
                            </div>
                          )}
                          <BilingualBlock
                            primaryLang={primaryLang}
                            primaryContent={
                              primaryLang === 'zh'
                                ? col.body.zh
                                : col.body.en
                                  ? renderEnText(col.body.en)
                                  : null
                            }
                            secondaryContent={
                              primaryLang === 'zh'
                                ? col.body.en
                                  ? renderEnText(col.body.en)
                                  : null
                                : col.body.zh ?? null
                            }
                            forceExpanded={prefs.bilingualInterleavedCollects}
                            anchorId={`${slot.slotId}:${col.id}`}
                          />
                        </div>
                      ))}
                    </div>
                  ) : slot.type === 'optional_drawer' && slot.extraPrayers ? (
                    <button
                      type="button"
                      onClick={() => setExtrasDrawerPrayers(slot.extraPrayers ?? null)}
                      className="w-full py-3 px-4 rounded-xl text-xs font-medium flex items-center justify-between"
                      style={{
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border)',
                        color: 'var(--ink)',
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <BookMarked size={15} style={{ color: 'var(--rubric)' }} />
                        <span>
                          {primaryLang === 'zh'
                            ? `展开 1662 IE 附录祷文（${slot.extraPrayers.length} 篇）`
                            : `Open Occasional & Additional Prayers (${slot.extraPrayers.length})`}
                        </span>
                      </span>
                      <ChevronRight size={15} style={{ color: 'var(--muted)' }} />
                    </button>
                  ) : (
                    renderPrayerSlotBody(slot)
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Four Overlays */}
      <CalendarDrawer
        open={calendarOpen}
        selectedDateISO={dateISO}
        office={office}
        lectionary={prefs.lectionary}
        primaryLang={primaryLang}
        bundle={bundle}
        onSelectDate={handleChangeDate}
        onClose={() => setCalendarOpen(false)}
      />

      <TocDrawer
        open={tocOpen}
        slots={assembled.slots}
        activeSlotId={activeSlotId}
        primaryLang={primaryLang}
        onJumpSlot={(id) => {
          setIsOrdoMode(false);
          requestAnimationFrame(() => scrollToSlot(id));
        }}
        onClose={() => setTocOpen(false)}
      />

      <AppearanceDrawer
        open={appearanceOpen}
        prefs={prefs}
        isOrdoMode={isOrdoMode}
        onUpdatePrefs={updatePrefs}
        onToggleOrdoMode={() => setIsOrdoMode((v) => !v)}
        onClose={() => setAppearanceOpen(false)}
      />

      <AdditionalPrayersDrawer
        open={Boolean(extrasDrawerPrayers)}
        prayers={extrasDrawerPrayers ?? []}
        primaryLang={primaryLang}
        glossary={bundle.glossary}
        showGlossaryHints={prefs.showGlossaryHints}
        onSelectGlossary={setActiveGlossary}
        onClose={() => setExtrasDrawerPrayers(null)}
      />

      <GlossaryPopover entry={activeGlossary} onClose={() => setActiveGlossary(null)} />

      {/* Double-back exit toast (Android) */}
      {exitToast && (
        <div
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs shadow-lg"
          style={{
            backgroundColor: 'var(--ink)',
            color: 'var(--bg)',
          }}
        >
          {primaryLang === 'zh' ? '再按一次返回键退出常礼' : 'Press back again to exit'}
        </div>
      )}
    </div>
  );
};

export default App;
