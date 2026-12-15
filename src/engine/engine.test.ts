import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeEaster,
  formatISODate,
  psalmSelectionToScriptureRef,
  resolveDefaultOfficeAndDate,
  resolveLiturgicalDay,
} from './calendar1662.ts';
import { lessonContainsLuke1Benedictus, parseScriptureRef, resolveLessons } from './lectionary.ts';
import { assembleOffice } from './assembler.ts';
import type { DatapackBundle } from '../types/datapack.ts';

let tempFixtureRoot: string | null = null;
let cachedBundle: DatapackBundle | null = null;

function ensureFixtureDir(): string {
  const localDir = path.resolve(process.cwd(), 'my-local-datapack/normalized');
  if (fs.existsSync(path.join(localDir, 'manifest.json'))) {
    return localDir;
  }
  if (!tempFixtureRoot) {
    tempFixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devotions1662-test-'));
    const outDir = path.join(tempFixtureRoot, 'normalized');
    execFileSync('python3', ['tools/generate_sample_datapack.py', '--out', outDir], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
  }
  return path.join(tempFixtureRoot, 'normalized');
}

function loadSampleBundle(): DatapackBundle {
  if (cachedBundle) return cachedBundle;
  const root = ensureFixtureDir();
  const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf-8'));
  cachedBundle = {
    manifest: read('manifest.json'),
    officeFlow: read('liturgy/office_flow.json'),
    prayers: read('liturgy/prayers.json'),
    collects: read('liturgy/collects.json'),
    psalter: read('liturgy/psalter.json'),
    glossary: read('liturgy/glossary.json'),
    calendar: read('liturgy/1662_calendar.json'),
    civil1662: read('lectionary/civil_1662.json'),
    liturgical1961: read('lectionary/liturgical_1961.json'),
    versification: read('versification.json'),
  };
  return cachedBundle;
}

before(() => {
  loadSampleBundle();
});

after(() => {
  if (tempFixtureRoot) {
    fs.rmSync(tempFixtureRoot, { recursive: true, force: true });
    tempFixtureRoot = null;
    cachedBundle = null;
  }
});

describe('1662 Liturgical Calendar Engine', () => {
  it('computes Gregorian Easter accurately across multiple years', () => {
    assert.equal(formatISODate(computeEaster(2024)), '2024-03-31');
    assert.equal(formatISODate(computeEaster(2025)), '2025-04-20');
    assert.equal(formatISODate(computeEaster(2026)), '2026-04-05');
    assert.equal(formatISODate(computeEaster(2027)), '2027-03-28');
  });

  it('passes all spec/golden_tests/golden_dates.json cases', () => {
    const goldenPath = path.resolve(process.cwd(), 'spec/golden_tests/golden_dates.json');
    const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf-8'));
    const bundle = loadSampleBundle();

    for (const c of golden.cases) {
      const actual = resolveLiturgicalDay(c.date, c.office, bundle.calendar);
      const exp = c.expected;
      if ('season' in exp) assert.equal(actual.season, exp.season, `${c.id}: season`);
      if ('liturgical_color' in exp) assert.equal(actual.liturgicalColor, exp.liturgical_color, `${c.id}: color`);
      if ('liturgical_year_1961' in exp) assert.equal(actual.liturgicalYear1961, exp.liturgical_year_1961, `${c.id}: year1961`);
      if ('collect_of_the_day' in exp) assert.equal(actual.collectOfTheDay, exp.collect_of_the_day, `${c.id}: collect`);
      if ('seasonal_collects' in exp) assert.deepEqual(actual.seasonalCollects, exp.seasonal_collects, `${c.id}: seasonal`);
      if ('is_litany_day' in exp) assert.equal(actual.isLitanyDay, exp.is_litany_day, `${c.id}: litany`);
      if ('athanasian_creed' in exp) assert.equal(actual.athanasianCreed, exp.athanasian_creed, `${c.id}: athanasian`);
      if ('psalms' in exp) assert.deepEqual(actual.psalms, exp.psalms, `${c.id}: psalms`);
      if ('proper_psalms' in exp) {
        assert.equal(actual.isProperPsalms, true, `${c.id}: isProperPsalms`);
        assert.deepEqual(actual.psalms, exp.proper_psalms, `${c.id}: proper_psalms`);
      }
      if ('invitatory' in exp) assert.equal(actual.invitatory, exp.invitatory, `${c.id}: invitatory`);
      if ('disabled_canticles' in exp) assert.deepEqual(actual.disabledCanticles, exp.disabled_canticles, `${c.id}: disabledCanticles`);
      if ('forced_canticle_2' in exp) assert.equal(actual.forcedCanticle2, exp.forced_canticle_2, `${c.id}: forcedCanticle2`);
      if ('holy_day_id' in exp) assert.equal(actual.holyDayId, exp.holy_day_id, `${c.id}: holyDayId`);
      if ('sunday_id' in exp) assert.equal(actual.sundayId, exp.sunday_id, `${c.id}: sundayId`);
      if ('lectionary_sunday_key' in exp) assert.equal(actual.lectionarySundayKey, exp.lectionary_sunday_key, `${c.id}: lectionarySundayKey`);
      if ('is_first_evensong' in exp) assert.equal(actual.isFirstEvensong, exp.is_first_evensong, `${c.id}: isFirstEvensong`);
    }
  });

  it('handles cross-midnight Compline (00:00–03:59 belongs to yesterday)', () => {
    const afterMidnight = new Date(2026, 2, 29, 1, 30, 0); // 2026-03-29 01:30 local
    const res = resolveDefaultOfficeAndDate(afterMidnight);
    assert.equal(res.office, 'compline');
    assert.equal(res.dateISO, '2026-03-28');
    assert.equal(res.isPreviousNightCompline, true);

    const morning = new Date(2026, 2, 29, 7, 15, 0);
    const resM = resolveDefaultOfficeAndDate(morning);
    assert.equal(resM.office, 'morning_prayer');
    assert.equal(resM.dateISO, '2026-03-29');
    assert.equal(resM.isPreviousNightCompline, false);
  });

  it('reuses Day 30 psalms on the 31st day of a month', () => {
    const info = resolveLiturgicalDay('2026-01-31', 'evening_prayer');
    assert.deepEqual(info.psalms, [147, 148, 149, 150]);
  });

  it('splits Psalm 119 into its 5 traditional 1662 BCP divisions across Days 24–26', () => {
    const d24e = resolveLiturgicalDay('2026-01-24', 'evening_prayer');
    assert.deepEqual(d24e.psalmSelections, [{ number: 119, startVerse: 1, endVerse: 32 }]);
    assert.equal(psalmSelectionToScriptureRef(d24e.psalmSelections[0]), 'Ps 119:1-32');

    const d25m = resolveLiturgicalDay('2026-01-25', 'morning_prayer');
    assert.deepEqual(d25m.psalmSelections, [{ number: 119, startVerse: 33, endVerse: 72 }]);

    const d25e = resolveLiturgicalDay('2026-01-25', 'evening_prayer');
    assert.deepEqual(d25e.psalmSelections, [{ number: 119, startVerse: 73, endVerse: 104 }]);

    const d26m = resolveLiturgicalDay('2026-01-26', 'morning_prayer');
    assert.deepEqual(d26m.psalmSelections, [{ number: 119, startVerse: 105, endVerse: 144 }]);

    const d26e = resolveLiturgicalDay('2026-01-26', 'evening_prayer');
    assert.deepEqual(d26e.psalmSelections, [{ number: 119, startVerse: 145, endVerse: 176 }]);
  });

  it('transfers Annunciation when it clashes with Holy Week (2024) to Monday after Easter 1', () => {
    const bundle = loadSampleBundle();
    // 2024 Easter = Mar 31, Palm Sunday = Mar 24 => Mar 25 is Monday in Holy Week!
    const mar25 = resolveLiturgicalDay('2024-03-25', 'morning_prayer', bundle.calendar);
    assert.equal(mar25.holyDayId, null);
    assert.equal(mar25.collectOfTheDay, 'palm_sunday');

    // Transferred to Easter + 8 = April 8, 2024
    const apr8 = resolveLiturgicalDay('2024-04-08', 'morning_prayer', bundle.calendar);
    assert.equal(apr8.holyDayId, 'annunciation');
    assert.equal(apr8.collectOfTheDay, 'annunciation');
    assert.equal(apr8.transferredFrom, '03-25');

    // First Evensong on April 7 evening uses transferred Annunciation collect
    const apr7Eve = resolveLiturgicalDay('2024-04-07', 'evening_prayer', bundle.calendar);
    assert.equal(apr7Eve.isFirstEvensong, true);
    assert.equal(apr7Eve.collectOfTheDay, 'annunciation');

    // In 2026 (Easter = Apr 5, Palm Sunday = Mar 29), Mar 25 is Lent 5 Wed -> NOT transferred
    const mar25_2026 = resolveLiturgicalDay('2026-03-25', 'morning_prayer', bundle.calendar);
    assert.equal(mar25_2026.holyDayId, 'annunciation');
    assert.equal(mar25_2026.transferredFrom, null);
  });
});

describe('Dual Lectionary & Scripture Parser', () => {
  it('parses half-verses, cross-chapter ranges, and optional brackets', () => {
    const hv = parseScriptureRef('John 12:20-36a');
    assert.equal(hv.bookId, 'John');
    assert.equal(hv.segments.length, 1);
    assert.equal(hv.segments[0].endVerse, 36);
    assert.equal(hv.segments[0].endHalf, 'a');

    const cross = parseScriptureRef('Gen 1:1-2:3,[2:4-7]', false);
    assert.equal(cross.segments.length, 1);
    assert.equal(cross.segments[0].endChapter, 2);
    assert.equal(cross.segments[0].endVerse, 3);

    const crossInc = parseScriptureRef('Gen 1:1-2:3,[2:4-7]', true);
    assert.equal(crossInc.segments.length, 2);
    assert.equal(crossInc.segments[1].optional, true);
  });

  it('detects Luke 1:39-80 for Benedictus -> Jubilate rubric', () => {
    assert.equal(lessonContainsLuke1Benedictus('Luke 1:39-80'), true);
    assert.equal(lessonContainsLuke1Benedictus('Luke 1:57-80'), true);
    assert.equal(lessonContainsLuke1Benedictus('Luke 1:1-25'), false);
    assert.equal(lessonContainsLuke1Benedictus('John 12:20-36a'), false);
  });

  it('resolves 1662 civil lessons independently per lesson and 1961 Year II half-verses', () => {
    const bundle = loadSampleBundle();
    const d1 = resolveLiturgicalDay('2026-03-29', 'evening_prayer', bundle.calendar);
    const l1961 = resolveLessons('2026-03-29', 'evening_prayer', 'liturgical_1961', d1, bundle.civil1662, bundle.liturgical1961);
    assert.equal(l1961.lesson2, 'John 12:20-36a');
    assert.equal(l1961.year1961, 2);

    const l1662 = resolveLessons('2026-03-29', 'morning_prayer', 'civil_1662', d1, bundle.civil1662, bundle.liturgical1961);
    // Proper Sunday overrides lesson_1; lesson_2 falls back independently to civil_days 03-29
    assert.equal(l1662.lesson1, 'Gen 1:1-5');
    assert.equal(l1662.lesson2, 'John 12:20-36');
  });

  it('resolves movable feasts (Ash Wednesday, Good Friday, Holy Week, Ascension) in both 1662 and 1961 lectionaries', () => {
    const bundle = loadSampleBundle();
    // 2026 Easter = Apr 5 => Ash Wed = Feb 18, Maundy Thu = Apr 2, Good Fri = Apr 3, Ascension = May 14
    const ashWed = resolveLiturgicalDay('2026-02-18', 'morning_prayer', bundle.calendar);
    assert.equal(ashWed.movableDayId, 'ash_wednesday');
    assert.equal(ashWed.liturgicalDayKey, 'ash_wednesday');

    const maundyThu = resolveLiturgicalDay('2026-04-02', 'morning_prayer', bundle.calendar);
    assert.equal(maundyThu.movableDayId, 'thursday_before_easter');
    assert.equal(maundyThu.liturgicalDayKey, 'maundy_thursday');

    const goodFri = resolveLiturgicalDay('2026-04-03', 'morning_prayer', bundle.calendar);
    assert.equal(goodFri.movableDayId, 'good_friday');
    assert.equal(goodFri.liturgicalDayKey, 'good_friday');

    const ascension = resolveLiturgicalDay('2026-05-14', 'morning_prayer', bundle.calendar);
    assert.equal(ascension.movableDayId, 'ascension_day');
    assert.equal(ascension.liturgicalDayKey, 'ascension_day');

    const civilWithMovables = {
      ...bundle.civil1662,
      proper_holy_days: {
        ...bundle.civil1662.proper_holy_days,
        good_friday: { morning: { lesson_1: 'Gen 22:1-19', lesson_2: 'John 18:1-40' } },
        ascension_day: { morning: { lesson_1: 'Dan 7:9-14', lesson_2: 'Luke 24:44-53' } },
      },
    };
    const gfCivil = resolveLessons('2026-04-03', 'morning_prayer', 'civil_1662', goodFri, civilWithMovables, bundle.liturgical1961);
    assert.equal(gfCivil.lesson1, 'Gen 22:1-19');
    assert.equal(gfCivil.lesson2, 'John 18:1-40');

    const ascCivil = resolveLessons('2026-05-14', 'morning_prayer', 'civil_1662', ascension, civilWithMovables, bundle.liturgical1961);
    assert.equal(ascCivil.lesson1, 'Dan 7:9-14');
    assert.equal(ascCivil.lesson2, 'Luke 24:44-53');
  });

  it('resolves 1961 Church Year weekday keys (e.g. lent_2_wed, advent_1_wed) with MM-DD fallback', () => {
    const bundle = loadSampleBundle();
    // 2026-03-04 is Wednesday in Lent Week 2 (Year II)
    const lent2Wed = resolveLiturgicalDay('2026-03-04', 'morning_prayer', bundle.calendar);
    assert.equal(lent2Wed.liturgicalDayKey, 'lent_2_wed');
    assert.equal(lent2Wed.liturgicalYear1961, 2);

    const lit1961WithWeekday = {
      ...bundle.liturgical1961,
      years: {
        ...bundle.liturgical1961.years,
        year_2: {
          ...bundle.liturgical1961.years.year_2,
          lent_2_wed: {
            morning: { lesson_1: 'Exod 3:1-15', lesson_2: 'Mark 4:1-20' },
            evening: { lesson_1: 'Exod 4:1-17', lesson_2: 'Rom 4:1-12' },
          },
        },
      },
    };

    const resolved = resolveLessons('2026-03-04', 'morning_prayer', 'liturgical_1961', lent2Wed, bundle.civil1662, lit1961WithWeekday);
    assert.equal(resolved.lesson1, 'Exod 3:1-15');
    assert.equal(resolved.lesson2, 'Mark 4:1-20');
  });
});

describe('Declarative Office Assembler', () => {
  it('switches Lay vs Priest mode for Absolution and Salutation', () => {
    const bundle = loadSampleBundle();
    const layOffice = assembleOffice(bundle, {
      dateISO: '2026-03-29',
      office: 'morning_prayer',
      role: 'lay',
      lectionary: 'liturgical_1961',
      primaryLang: 'zh',
    });
    const absLay = layOffice.slots.find((s) => s.slotId === 'absolution');
    const salLay = layOffice.slots.find((s) => s.slotId === 'salutation');
    assert.equal(absLay?.prayer?.id, 'collect_trinity_21_or_omit');
    assert.equal(salLay?.prayer?.id, 'domine_exaudi');

    const priestOffice = assembleOffice(bundle, {
      dateISO: '2026-03-29',
      office: 'morning_prayer',
      role: 'priest',
      lectionary: 'liturgical_1961',
      primaryLang: 'en',
    });
    const absPriest = priestOffice.slots.find((s) => s.slotId === 'absolution');
    const salPriest = priestOffice.slots.find((s) => s.slotId === 'salutation');
    assert.equal(absPriest?.prayer?.id, 'priest_absolution');
    assert.equal(salPriest?.prayer?.id, 'dominus_vobiscum');
  });

  it('deduplicates St. Chrysostom & The Grace on Litany days when Litany has full text', () => {
    const bundle = loadSampleBundle();
    // 2026-03-29 is Sunday -> Litany day
    const litanyDay = assembleOffice(bundle, {
      dateISO: '2026-03-29',
      office: 'morning_prayer',
      role: 'lay',
      lectionary: 'civil_1662',
      primaryLang: 'zh',
    });
    const ids = litanyDay.slots.map((s) => s.slotId);
    assert.ok(ids.includes('the_litany'));
    assert.ok(!ids.includes('prayers_for_state_and_clergy'));
    assert.ok(!ids.includes('prayer_all_conditions'));
    assert.ok(!ids.includes('prayer_of_chrysostom'));
    assert.ok(!ids.includes('the_grace'));

    // 2026-03-30 is Monday -> non-Litany day
    const nonLitanyDay = assembleOffice(bundle, {
      dateISO: '2026-03-30',
      office: 'morning_prayer',
      role: 'lay',
      lectionary: 'civil_1662',
      primaryLang: 'zh',
    });
    const idsMon = nonLitanyDay.slots.map((s) => s.slotId);
    assert.ok(!idsMon.includes('the_litany'));
    assert.ok(idsMon.includes('prayers_for_state_and_clergy'));
    assert.ok(idsMon.includes('prayer_of_chrysostom'));
    assert.ok(idsMon.includes('the_grace'));
  });

  it('omits Venite on Day 19 Morning and disables Cantate Domino on Day 19 Evening', () => {
    const bundle = loadSampleBundle();
    const mp19 = assembleOffice(bundle, {
      dateISO: '2026-01-19',
      office: 'morning_prayer',
      role: 'lay',
      lectionary: 'civil_1662',
      primaryLang: 'en',
    });
    assert.equal(mp19.slots.find((s) => s.slotId === 'invitatory'), undefined);

    const ep19 = assembleOffice(bundle, {
      dateISO: '2026-01-19',
      office: 'evening_prayer',
      role: 'lay',
      lectionary: 'civil_1662',
      primaryLang: 'en',
    });
    const c1 = ep19.slots.find((s) => s.slotId === 'canticle_1_ep');
    const cantate = c1?.canticleOptions?.find((o) => o.id === 'cantate_domino');
    assert.equal(cantate?.disabled, true);
  });

  it('slices Psalm 119 verses inside dynamic_psalter slot for Day 24 Evening', () => {
    const base = loadSampleBundle();
    const synthetic119 = {
      number: 119,
      title: { en: 'Psalm 119', zh: '诗篇 第 119 篇' },
      verses: Array.from({ length: 176 }, (_, idx) => ({
        verse: idx + 1,
        en: `Verse ${idx + 1}`,
        zh: `第 ${idx + 1} 节`,
      })),
    };
    const bundle: DatapackBundle = {
      ...base,
      psalter: { ...base.psalter, psalms: { ...base.psalter.psalms, '119': synthetic119 } },
    };

    const ep24 = assembleOffice(bundle, {
      dateISO: '2026-01-24',
      office: 'evening_prayer',
      role: 'lay',
      lectionary: 'civil_1662',
      primaryLang: 'en',
    });
    const psSlot = ep24.slots.find((s) => s.slotId === 'psalms');
    assert.ok(psSlot?.psalms && psSlot.psalms.length === 1);
    assert.equal(psSlot.psalms[0].verses.length, 32);
    assert.equal(psSlot.psalms[0].verses[0].verse, 1);
    assert.equal(psSlot.psalms[0].verses[31].verse, 32);
  });
});
