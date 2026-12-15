import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PointedText, parsePointingChunks, stripPointing } from './PointedText.tsx';
import { GlossaryAnnotatedText } from './GlossaryPopover.tsx';
import { ParagraphScripture } from './ParagraphScripture.tsx';
import { BilingualBlock } from './BilingualBlock.tsx';
import { OrdoOutlineView } from './OrdoOutlineView.tsx';
import { TopBar } from './TopBar.tsx';
import { FirstRunImport } from './FirstRunImport.tsx';
import type { AssembledOffice, GlossaryEntry, ScripturePassage } from '../types/datapack.ts';

describe('PointedText Component & Parser', () => {
  it('binds preceding marks (| || • *) to preceding word and § / 3 to following word in exact order', () => {
    const sample = '§ A- | rise, O | Lord : * 3 thou, and the | ark • | of thy || strength.';
    const chunks = parsePointingChunks(sample);

    const section = chunks.find((c) => c.kind === 'section');
    assert.deepEqual(section, { kind: 'section', mark: '§', value: 'A-', trailingMark: '|' });

    const pickup = chunks.find((c) => c.kind === 'next_bound');
    assert.deepEqual(pickup, { kind: 'next_bound', mark: '3', value: 'thou,', trailingMark: undefined });

    const html = renderToStaticMarkup(
      React.createElement(PointedText, { text: sample, showPointing: true }),
    );
    assert.ok(html.includes('nowrap-unit'));
    assert.ok(html.includes('pointing-pickup'));
    assert.ok(html.includes('>§ </span>A-<span class="pointing-mark" aria-hidden="true"> |</span>'));
    assert.ok(html.includes('>3</span>thou,'));
  });

  it('strips all 6 IVP pointing symbols cleanly when showPointing is false', () => {
    const sample = '§ A- | rise, O | Lord : * 3 thou, and the | ark • | of thy || strength.';
    const stripped = stripPointing(sample);
    assert.equal(stripped, 'A- rise, O Lord : thou, and the ark of thy strength.');
    for (const sym of ['|', '||', '•', '*', '§']) {
      assert.ok(!stripped.includes(sym), `stripped text still contains ${sym}`);
    }

    const html = renderToStaticMarkup(
      React.createElement(PointedText, { text: sample, showPointing: false }),
    );
    assert.equal(html, stripped);
  });
});

describe('GlossaryAnnotatedText Component', () => {
  const glossary: GlossaryEntry[] = [
    {
      term: 'prevent',
      variants: ['preventeth'],
      definition: { en: 'To go before', zh: '先行引导' },
    },
    {
      term: 'quick',
      definition: { en: 'Living', zh: '活人' },
    },
  ];

  it('annotates exact glossary terms and variants without false substring hits', () => {
    const html = renderToStaticMarkup(
      React.createElement(GlossaryAnnotatedText, {
        text: 'Prevent us, O Lord; he preventeth quickly the quick and dead.',
        glossary,
        enabled: true,
        onSelectEntry: () => {},
      }),
    );
    assert.ok(html.includes('class="glossary-term">Prevent</span>'));
    assert.ok(html.includes('class="glossary-term">preventeth</span>'));
    assert.ok(html.includes('class="glossary-term">quick</span>'));
    // 'quickly' must NOT be annotated as 'quick'
    assert.ok(!html.includes('class="glossary-term">quickly</span>'));
  });

  it('renders plain text with zero glossary buttons when disabled', () => {
    const html = renderToStaticMarkup(
      React.createElement(GlossaryAnnotatedText, {
        text: 'Prevent us, O Lord.',
        glossary,
        enabled: false,
        onSelectEntry: () => {},
      }),
    );
    assert.equal(html, 'Prevent us, O Lord.');
  });
});

describe('ParagraphScripture Component', () => {
  const basePassage: ScripturePassage = {
    reference: 'Wis 1:1-3',
    bookId: 'Wis',
    translationId: 'cuv',
    effectiveTranslationId: 'rcuv',
    hasParagraphs: true,
    fallbackUsed: true,
    fallbackLabel: '[次经：和合本修订版]',
    missing: false,
    verses: [
      { chapter: 1, verse: 1, text: '第一句。', isParagraphStart: true },
      { chapter: 1, verse: 2, text: '第二句。', isParagraphStart: false },
      { chapter: 1, verse: 3, text: '第三句。', isParagraphStart: true },
    ],
  };

  it('merges paragraphs when hasParagraphs=true and shows Apocrypha fallback badge', () => {
    const html = renderToStaticMarkup(
      React.createElement(ParagraphScripture, {
        slotId: 'lesson_1',
        passage: basePassage,
        lang: 'zh',
        showVerseNumbers: true,
      }),
    );
    assert.ok(html.includes('[次经：和合本修订版]'));
    // 3 verses with 2 paragraph starts -> exactly 2 <p> elements
    const pCount = (html.match(/<p /g) ?? []).length;
    assert.equal(pCount, 2);
  });

  it('renders verse-by-verse when hasParagraphs=false and handles missing passages gracefully', () => {
    const html = renderToStaticMarkup(
      React.createElement(ParagraphScripture, {
        slotId: 'lesson_1',
        passage: { ...basePassage, hasParagraphs: false, fallbackUsed: false },
        lang: 'zh',
        showVerseNumbers: false,
      }),
    );
    const pCount = (html.match(/<p /g) ?? []).length;
    assert.equal(pCount, 3);
    assert.ok(!html.includes('verse-sup'));

    const missingHtml = renderToStaticMarkup(
      React.createElement(ParagraphScripture, {
        slotId: 'lesson_1',
        passage: { ...basePassage, verses: [], missing: true },
        lang: 'en',
        showVerseNumbers: true,
      }),
    );
    assert.ok(missingHtml.includes('Passage not found in local datapack'));
  });
});

describe('BilingualBlock, OrdoOutlineView, TopBar, and FirstRunImport', () => {
  it('hides companion language by default and renders it when forceExpanded=true', () => {
    const collapsed = renderToStaticMarkup(
      React.createElement(BilingualBlock, {
        primaryLang: 'zh',
        primaryContent: '中文正文',
        secondaryContent: 'English companion',
        forceExpanded: false,
      }),
    );
    assert.ok(collapsed.includes('中文正文'));
    assert.ok(!collapsed.includes('English companion'));

    const expanded = renderToStaticMarkup(
      React.createElement(BilingualBlock, {
        primaryLang: 'zh',
        primaryContent: '中文正文',
        secondaryContent: 'English companion',
        forceExpanded: true,
      }),
    );
    assert.ok(expanded.includes('English companion'));
  });

  it('renders cross-midnight Compline badge and Today quick chip in TopBar', () => {
    const html = renderToStaticMarkup(
      React.createElement(TopBar, {
        visible: true,
        dateISO: '2026-03-28',
        todayISO: '2026-03-29',
        office: 'compline',
        liturgicalColor: 'purple',
        primaryLang: 'zh',
        isPreviousNightCompline: true,
        isOrdoMode: false,
        onChangeOffice: () => {},
        onStepDate: () => {},
        onJumpToday: () => {},
        onOpenCalendar: () => {},
        onOpenToc: () => {},
        onOpenAppearance: () => {},
        onOpenSettings: () => {},
      }),
    );
    assert.ok(html.includes('昨晚夜祷'));
    assert.ok(html.includes('btn-jump-today'));
  });

  it('renders OrdoOutlineView slot summaries and FirstRunImport progress & error states', () => {
    const fakeOffice: AssembledOffice = {
      dayInfo: {
        dateISO: '2026-01-24',
        office: 'evening_prayer',
        season: 'epiphany',
        seasonLabel: { en: 'Epiphanytide', zh: '显现期' },
        dayTitle: { en: 'After Epiphany 2', zh: '显现后第2周' },
        liturgicalColor: 'green',
        liturgicalYear1961: 2,
        sundayId: 'epiphany_2',
        holyDayId: null,
        holyDayRank: null,
        collectOfTheDay: 'epiphany_2',
        seasonalCollects: [],
        commemorations: [],
        lectionarySundayKey: null,
        psalms: [119],
        psalmSelections: [{ number: 119, startVerse: 1, endVerse: 32 }],
        isProperPsalms: false,
        invitatory: 'venite',
        disabledCanticles: [],
        forcedCanticle2: null,
        athanasianCreed: false,
        isLitanyDay: false,
        isFirstEvensong: true,
        isSunday: false,
        isEasterDay: false,
      },
      lesson1Ref: 'Gen 1:1-5',
      lesson2Ref: 'John 1:1-14',
      slots: [
        {
          slotId: 'psalms',
          type: 'dynamic_psalter',
          title: { en: 'The Psalms Appointed', zh: '本日诗篇' },
          psalmNumbers: [119],
          psalmSelections: [{ number: 119, startVerse: 1, endVerse: 32 }],
          summaryText: { en: 'Psalms 119:1-32', zh: '诗篇 第 119（1–32节） 篇' },
        },
      ],
    };

    const ordoHtml = renderToStaticMarkup(
      React.createElement(OrdoOutlineView, {
        assembled: fakeOffice,
        primaryLang: 'zh',
        onJumpToSlotInFullText: () => {},
      }),
    );
    assert.ok(ordoHtml.includes('119（1–32节）'));

    const importHtml = renderToStaticMarkup(
      React.createElement(FirstRunImport, {
        importing: true,
        progress: {
          step: 3,
          total_steps: 6,
          code: 'extract_verify',
          message_zh: '正在校验 SHA-256…',
          message_en: 'Verifying SHA-256…',
        },
        error: 'SHA-256 mismatch',
        onImportClick: () => {},
      }),
    );
    assert.ok(importHtml.includes('50%'));
    assert.ok(importHtml.includes('SHA-256 mismatch'));
  });
});
