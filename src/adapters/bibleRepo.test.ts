import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchScripturePassage, type RawVerseRow, type VerseFetcher } from './bibleRepo.ts';
import type { DatapackManifest, VersificationConfig } from '../types/datapack.ts';

let tempFixtureRoot: string | null = null;

function ensureFixtureDir(): string {
  const localDir = path.resolve(process.cwd(), 'my-local-datapack/normalized');
  if (fs.existsSync(path.join(localDir, 'manifest.json'))) {
    return localDir;
  }
  if (!tempFixtureRoot) {
    tempFixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devotions1662-repo-'));
    const outDir = path.join(tempFixtureRoot, 'normalized');
    execFileSync('python3', ['tools/generate_sample_datapack.py', '--out', outDir], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
  }
  return path.join(tempFixtureRoot, 'normalized');
}

after(() => {
  if (tempFixtureRoot) {
    fs.rmSync(tempFixtureRoot, { recursive: true, force: true });
    tempFixtureRoot = null;
  }
});

function buildInMemoryFetcher(): {
  manifest: DatapackManifest;
  versification: VersificationConfig;
  fetcher: VerseFetcher;
} {
  const root = ensureFixtureDir();
  const manifest: DatapackManifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf-8'));
  const versification: VersificationConfig = JSON.parse(fs.readFileSync(path.join(root, 'versification.json'), 'utf-8'));

  const records: Array<{ translation: string; book: string; chapter: number; verse: number; p: boolean; text: string }> = [];
  for (const file of fs.readdirSync(path.join(root, 'bibles'))) {
    if (!file.endsWith('.jsonl')) continue;
    const lines = fs.readFileSync(path.join(root, 'bibles', file), 'utf-8').trim().split('\n');
    for (const line of lines) {
      if (line.trim()) records.push(JSON.parse(line));
    }
  }

  const fetcher: VerseFetcher = async (translation, bookId, sc, sv, ec, ev) => {
    const matched: RawVerseRow[] = records
      .filter((r) => {
        if (r.translation !== translation || r.book !== bookId) return false;
        if (sc === ec) return r.chapter === sc && r.verse >= sv && r.verse <= ev;
        return (
          (r.chapter === sc && r.verse >= sv) ||
          (r.chapter > sc && r.chapter < ec) ||
          (r.chapter === ec && r.verse <= ev)
        );
      })
      .sort((a, b) => (a.chapter !== b.chapter ? a.chapter - b.chapter : a.verse - b.verse))
      .map((r) => ({
        chapter: r.chapter,
        verse: r.verse,
        is_paragraph_start: Boolean(r.p),
        text: r.text,
      }));
    return matched;
  };

  return { manifest, versification, fetcher };
}

describe('BibleRepo Adapter', () => {
  it('slices half-verse John 12:20-36a cleanly across KJV and CUV', async () => {
    const { manifest, versification, fetcher } = buildInMemoryFetcher();

    const kjv = await fetchScripturePassage({
      reference: 'John 12:20-36a',
      translationId: 'kjv',
      manifest,
      versification,
      fetcher,
    });
    const lastKjv = kjv.verses[kjv.verses.length - 1];
    assert.equal(lastKjv.verse, 36);
    assert.equal(lastKjv.halfTag, 'a');
    assert.ok(lastKjv.text.endsWith('children of light.'));
    assert.ok(!lastKjv.text.includes('These things spake Jesus'));

    const cuv = await fetchScripturePassage({
      reference: 'John 12:20-36a',
      translationId: 'cuv',
      manifest,
      versification,
      fetcher,
    });
    const lastCuv = cuv.verses[cuv.verses.length - 1];
    assert.equal(lastCuv.text, '你们应当趁着有光，信从这光，使你们成为光明之子。');
  });

  it('triggers CUV -> RCUV fallback with manifest badge on Apocrypha Wis 1:1-5', async () => {
    const { manifest, versification, fetcher } = buildInMemoryFetcher();

    const res = await fetchScripturePassage({
      reference: 'Wis 1:1-5',
      translationId: 'cuv',
      manifest,
      versification,
      fetcher,
    });
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.effectiveTranslationId, 'rcuv');
    assert.equal(res.fallbackLabel, '[次经：和合本修订版]');
    assert.equal(res.hasParagraphs, true);
    assert.equal(res.verses.length, 5);
  });

  it('applies rsv2ce Catholic versification remaps for Sus 1 and Dan 3:24-26', async () => {
    const { manifest, versification, fetcher } = buildInMemoryFetcher();

    const sus = await fetchScripturePassage({
      reference: 'Sus 1:1-3',
      translationId: 'rsv2ce',
      manifest,
      versification,
      fetcher,
    });
    assert.equal(sus.verses.length, 3);
    assert.equal(sus.verses[0].chapter, 13);
    assert.ok(sus.verses[0].text.includes('Dan 13:1'));

    const dan = await fetchScripturePassage({
      reference: 'Dan 3:24-26',
      translationId: 'rsv2ce',
      manifest,
      versification,
      fetcher,
    });
    assert.equal(dan.verses.length, 3);
    assert.equal(dan.verses[0].verse, 91);
    assert.equal(dan.verses[2].verse, 93);
  });
});
