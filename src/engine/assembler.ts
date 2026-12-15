import type {
  AssembledCanticleOption,
  AssembledOffice,
  AssembledSlot,
  BilingualString,
  CollectEntry,
  DatapackBundle,
  DevotionRole,
  Lang,
  LectionarySystem,
  OfficeSlotDef,
  OfficeType,
  PrayerEntry,
  PsalmEntry,
  PsalmSelection,
} from '../types/datapack.ts';
import { formatPsalmSelection, resolveLiturgicalDay } from './calendar1662.ts';
import { lessonContainsLuke1Benedictus, resolveLessons } from './lectionary.ts';

export interface AssembleOptions {
  dateISO: string;
  office: OfficeType;
  role: DevotionRole;
  lectionary: LectionarySystem;
  primaryLang: Lang;
  canticleChoices?: Record<string, string>;
  includeLitany?: boolean; // defaults to dayInfo.isLitanyDay
}

function getPrayer(bundle: DatapackBundle, id: string): PrayerEntry | undefined {
  return bundle.prayers[id];
}

function formatPsalmsSummary(selections: PsalmSelection[]): BilingualString {
  const enList = selections.map(formatPsalmSelection).join(', ');
  const zhList = selections
    .map((s) =>
      s.startVerse != null && s.endVerse != null
        ? `${s.number}（${s.startVerse}–${s.endVerse}节）`
        : String(s.number),
    )
    .join('、');
  return {
    en: `Psalms ${enList}`,
    zh: `诗篇 第 ${zhList} 篇`,
  };
}

/**
 * Declarative Office Slot Assembler (Section 4.3).
 *
 * Evaluates office_flow.json slots against 1662 liturgical calendar rules,
 * Lay/Priest role switching, bilingual single-side slot insertion (`lang_only`),
 * Chinese variant substitution (`zh_variant`), canticle rules, and Litany full-text
 * deduplication (ensuring Chrysostom & The Grace are not rendered twice).
 */
export function assembleOffice(bundle: DatapackBundle, opts: AssembleOptions): AssembledOffice {
  const dayInfo = resolveLiturgicalDay(opts.dateISO, opts.office, bundle.calendar);
  const lessons = resolveLessons(
    opts.dateISO,
    opts.office,
    opts.lectionary,
    dayInfo,
    bundle.civil1662,
    bundle.liturgical1961,
  );

  // Also check if Lesson 2 contains Luke 1:39-80 (Benedictus) -> force Jubilate
  let forcedCanticle2 = dayInfo.forcedCanticle2;
  if (opts.office === 'morning_prayer' && lessonContainsLuke1Benedictus(lessons.lesson2)) {
    forcedCanticle2 = 'jubilate';
  }
  const effectiveDayInfo = { ...dayInfo, forcedCanticle2 };

  const flow: OfficeSlotDef[] = bundle.officeFlow[opts.office] ?? [];
  const litanyActive = opts.includeLitany ?? effectiveDayInfo.isLitanyDay;
  const litanyPrayer = getPrayer(bundle, 'the_litany');
  const litanyHasFullText = Boolean(litanyActive && litanyPrayer?.is_full_text);

  const evalCondition = (cond?: string): boolean => {
    switch (cond) {
      case 'is_litany_day':
        return litanyActive;
      case 'not_litany_day':
        return !litanyActive;
      case 'not_litany_full_text':
        return !litanyHasFullText;
      case 'is_easter_day':
        return effectiveDayInfo.isEasterDay;
      case 'is_day_19':
        return Number(opts.dateISO.slice(8, 10)) === 19 && !effectiveDayInfo.isProperPsalms;
      case 'is_day_12':
        return Number(opts.dateISO.slice(8, 10)) === 12 && !effectiveDayInfo.isProperPsalms;
      case 'is_athanasian_feast':
        return effectiveDayInfo.athanasianCreed;
      case 'lesson_2_contains_luke_1_39_80_or_st_john_baptist':
        return forcedCanticle2 === 'jubilate';
      default:
        return true;
    }
  };

  const slots: AssembledSlot[] = [];

  for (const def of flow) {
    // Allow single-language slot omission/insertion (Section 4.3)
    if (def.lang_only && def.lang_only !== opts.primaryLang) {
      continue;
    }

    if (def.type === 'conditional_block') {
      if (!evalCondition(def.condition)) {
        continue;
      }
      const p = getPrayer(bundle, def.prayer_id ?? def.slot);
      if (!p) continue;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? p.title,
        rubric: p.rubric,
        prayer: p,
        optional: def.optional,
        collapsible: def.collapsible,
        summaryText: p.title,
      });
      continue;
    }

    if (def.type === 'dynamic_sentence' || def.type === 'static_prayer' || def.type === 'versicle_response') {
      const p = getPrayer(bundle, def.prayer_id ?? def.slot);
      if (!p) continue;
      const zhVar = def.zh_variant ? getPrayer(bundle, def.zh_variant) : undefined;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? p.title,
        rubric: p.rubric,
        prayer: p,
        zhVariantPrayer: zhVar,
        collapsible: def.collapsible,
        optional: def.optional,
        summaryText: p.title,
      });
      continue;
    }

    if (def.type === 'role_conditional') {
      const targetId = opts.role === 'priest' ? def.priest : def.lay;
      if (!targetId) continue;
      const p = getPrayer(bundle, targetId);
      if (!p) continue;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? p.title,
        rubric: p.rubric,
        prayer: p,
        summaryText: p.title,
      });
      continue;
    }

    if (def.type === 'conditional_canticle' || def.type === 'conditional_prayer') {
      let chosenId: string | null | undefined = def.default;
      for (const rule of def.rules ?? []) {
        if (evalCondition(rule.when)) {
          chosenId = rule.use;
          break;
        }
      }
      if (!chosenId) continue; // e.g., Day 19 Morning Prayer omits Venite
      const p = getPrayer(bundle, chosenId);
      if (!p) continue;
      const zhVar =
        chosenId === def.default && def.zh_variant ? getPrayer(bundle, def.zh_variant) : undefined;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? p.title,
        rubric: p.rubric,
        prayer: p,
        zhVariantPrayer: zhVar,
        supportsPointing: def.supports_pointing ?? Boolean(p.pointed_en),
        summaryText: p.title,
      });
      continue;
    }

    if (def.type === 'dynamic_psalter') {
      const psalmNums = effectiveDayInfo.psalms;
      const selections = effectiveDayInfo.psalmSelections;
      const psalms: PsalmEntry[] = selections.map((sel) => {
        const rangeSuffixEn =
          sel.startVerse != null && sel.endVerse != null ? `:${sel.startVerse}–${sel.endVerse}` : '';
        const rangeSuffixZh =
          sel.startVerse != null && sel.endVerse != null
            ? `（${sel.startVerse}–${sel.endVerse}节）`
            : '';
        const entry = bundle.psalter.psalms[String(sel.number)];
        if (entry) {
          const verses =
            sel.startVerse != null && sel.endVerse != null
              ? entry.verses.filter(
                  (v) => v.verse >= sel.startVerse! && v.verse <= sel.endVerse!,
                )
              : entry.verses;
          return {
            ...entry,
            title: {
              en: `${entry.title.en ?? `Psalm ${sel.number}`}${rangeSuffixEn}`,
              zh: `${entry.title.zh ?? `诗篇 第 ${sel.number} 篇`}${rangeSuffixZh}`,
            },
            verses,
          };
        }
        return {
          number: sel.number,
          title: {
            en: `Psalm ${sel.number}${rangeSuffixEn}`,
            zh: `诗篇 第 ${sel.number} 篇${rangeSuffixZh}`,
          },
          verses: [],
        };
      });
      const subtitle = effectiveDayInfo.isProperPsalms
        ? { en: `Proper Psalms: ${psalmNums.join(', ')}`, zh: `节日专有诗篇：${psalmNums.join('、')}` }
        : formatPsalmsSummary(selections);

      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? { en: 'The Psalms Appointed', zh: '本日诗篇' },
        subtitle,
        psalmNumbers: psalmNums,
        psalmSelections: selections,
        psalms,
        supportsPointing: def.supports_pointing ?? true,
        summaryText: subtitle,
      });
      continue;
    }

    if (def.type === 'dynamic_scripture') {
      const ref = def.slot === 'lesson_1' ? lessons.lesson1 : lessons.lesson2;
      const defaultTitle: BilingualString =
        def.slot === 'lesson_1'
          ? { en: 'The First Lesson', zh: '第一经课' }
          : { en: 'The Second Lesson', zh: '第二经课' };
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: def.title ?? defaultTitle,
        subtitle: ref ? { en: ref, zh: ref } : { en: 'Unassigned', zh: '未配置经课' },
        scriptureRef: ref ?? undefined,
        summaryText: ref
          ? { en: `${defaultTitle.en}: ${ref}`, zh: `${defaultTitle.zh}：${ref}` }
          : defaultTitle,
      });
      continue;
    }

    if (def.type === 'canticle_choice') {
      const optionIds = def.options ?? [];
      const disabledSet = new Set<string>(effectiveDayInfo.disabledCanticles);
      let forced: string | null = null;

      for (const rule of def.rules ?? []) {
        if (evalCondition(rule.when)) {
          if (rule.force) forced = rule.force;
          if (rule.disable) {
            for (const d of rule.disable) disabledSet.add(d);
          }
        }
      }

      const canticleOptions: AssembledCanticleOption[] = [];
      for (const oid of optionIds) {
        const p = getPrayer(bundle, oid);
        if (!p) continue;
        const isDisabled = disabledSet.has(oid) || (forced !== null && forced !== oid);
        let disabledReason: BilingualString | undefined;
        if (disabledSet.has(oid)) {
          disabledReason = { en: 'Already read in today’s Psalms', zh: '本日诗篇已诵' };
        } else if (forced !== null && forced !== oid) {
          disabledReason = { en: 'Rubric appoints alternate canticle today', zh: '本日规章指定诵读替代圣颂' };
        }
        canticleOptions.push({ id: oid, prayer: p, disabled: isDisabled, disabledReason });
      }

      if (canticleOptions.length === 0) continue;

      const requested = opts.canticleChoices?.[def.slot];
      let selectedId = forced ?? requested ?? def.default ?? canticleOptions[0].id;
      const selectedOpt = canticleOptions.find((o) => o.id === selectedId && !o.disabled);
      if (!selectedOpt) {
        const firstEnabled = canticleOptions.find((o) => !o.disabled) ?? canticleOptions[0];
        selectedId = firstEnabled.id;
      }
      const chosen = canticleOptions.find((o) => o.id === selectedId) ?? canticleOptions[0];

      slots.push({
        slotId: def.slot,
        type: def.type,
        title: chosen.prayer.title,
        prayer: chosen.prayer,
        canticleOptions,
        selectedCanticleId: chosen.id,
        forcedCanticleId: forced,
        supportsPointing: Boolean(chosen.prayer.pointed_en),
        summaryText: chosen.prayer.title,
      });
      continue;
    }

    if (def.type === 'dynamic_collect') {
      const col: CollectEntry = bundle.collects[effectiveDayInfo.collectOfTheDay] ?? {
        id: effectiveDayInfo.collectOfTheDay,
        title: effectiveDayInfo.dayTitle,
        body: {
          en: `[Collect '${effectiveDayInfo.collectOfTheDay}' not present in local datapack]`,
          zh: `【本地数据包尚未收录祝文：${effectiveDayInfo.collectOfTheDay}】`,
        },
      };
      const rubric: BilingualString | undefined = effectiveDayInfo.isFirstEvensong
        ? {
            en: 'First Evensong / Eve: Collect of tomorrow’s Sunday or Holy Day is used.',
            zh: '前夕晚祷：依 1662 规章自今晚起使用次日主日或圣日祝文。',
          }
        : undefined;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: { en: 'The Collect of the Day', zh: '本日祝文' },
        subtitle: col.title,
        rubric,
        collects: [col],
        summaryText: col.title,
      });
      continue;
    }

    if (def.type === 'dynamic_collect_list') {
      const ids = [...effectiveDayInfo.seasonalCollects, ...effectiveDayInfo.commemorations];
      if (ids.length === 0) continue;
      const list: CollectEntry[] = ids.map((id) => {
        return (
          bundle.collects[id] ?? {
            id,
            title: { en: id, zh: id },
            body: {
              en: `[Appended Collect '${id}']`,
              zh: `【附加/纪念祝文：${id}】`,
            },
          }
        );
      });
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: { en: 'Seasonal & Commemoration Collects', zh: '节期附加与纪念祝文' },
        collects: list,
        summaryText: {
          en: list.map((c) => c.title.en ?? c.id).join(' · '),
          zh: list.map((c) => c.title.zh ?? c.id).join(' · '),
        },
      });
      continue;
    }

    if (def.type === 'optional_drawer') {
      const extras = Object.values(bundle.prayers).filter(
        (p) => p.category && p.category === def.source,
      );
      if (extras.length === 0) continue;
      slots.push({
        slotId: def.slot,
        type: def.type,
        title: { en: 'Occasional & Additional Prayers', zh: '附录与特别祷文' },
        extraPrayers: extras,
        optional: true,
        summaryText: {
          en: `${extras.length} additional prayers available`,
          zh: `共 ${extras.length} 篇可选附录祷文`,
        },
      });
    }
  }

  return {
    dayInfo: effectiveDayInfo,
    lesson1Ref: lessons.lesson1,
    lesson2Ref: lessons.lesson2,
    slots,
  };
}
