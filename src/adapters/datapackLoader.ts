import type { DatapackBundle, ThemeMode } from '../types/datapack.ts';

export interface ActivePackPointer {
  pack_dir_name: string;
  pack_version: string;
  spec_version: string;
  activated_at_epoch: number;
  verse_count: number;
}

export interface PackStatus {
  installed: boolean;
  active: ActivePackPointer | null;
  app_version: string;
}

export interface ImportProgressEvent {
  step: number;
  total_steps: number;
  code: string;
  message_zh: string;
  message_en: string;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    DevotionsAndroid?: {
      setKeepScreenOn: (enabled: boolean) => void;
      syncSystemBars: (bgHex: string, darkIcons: boolean) => void;
    };
    __DEVOTIONS_ON_BACK__?: () => 'HANDLED' | 'EXIT';
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/**
 * Queries cold-start active datapack status from Rust backend.
 */
export async function getActivePackStatus(): Promise<PackStatus> {
  if (!isTauriRuntime()) {
    return { installed: false, active: null, app_version: '0.1.0' };
  }
  return tauriInvoke<PackStatus>('get_active_pack_status');
}

/**
 * Loads all JSON metadata & liturgical texts from the active versioned pack directory.
 */
export async function loadActiveDatapackBundle(): Promise<DatapackBundle> {
  const readJson = async <T>(rel: string): Promise<T> => {
    const raw = await tauriInvoke<string>('read_datapack_json', { relativePath: rel });
    return JSON.parse(raw) as T;
  };

  const [
    manifest,
    officeFlow,
    prayers,
    collects,
    psalter,
    glossary,
    calendar,
    civil1662,
    liturgical1961,
    versification,
  ] = await Promise.all([
    readJson<DatapackBundle['manifest']>('manifest.json'),
    readJson<DatapackBundle['officeFlow']>('liturgy/office_flow.json'),
    readJson<DatapackBundle['prayers']>('liturgy/prayers.json'),
    readJson<DatapackBundle['collects']>('liturgy/collects.json'),
    readJson<DatapackBundle['psalter']>('liturgy/psalter.json'),
    readJson<DatapackBundle['glossary']>('liturgy/glossary.json'),
    readJson<DatapackBundle['calendar']>('liturgy/1662_calendar.json'),
    readJson<DatapackBundle['civil1662']>('lectionary/civil_1662.json'),
    readJson<DatapackBundle['liturgical1961']>('lectionary/liturgical_1961.json'),
    readJson<DatapackBundle['versification']>('versification.json'),
  ]);

  return {
    manifest,
    officeFlow,
    prayers,
    collects,
    psalter,
    glossary,
    calendar,
    civil1662,
    liturgical1961,
    versification,
  };
}

/**
 * Opens Android SAF document picker for `devotions1662_data.zip`,
 * copies the content:// stream into App private cache, and triggers
 * the Rust 6-step zero-downtime atomic import.
 */
export async function pickAndImportDatapack(
  onProgress: (ev: ImportProgressEvent) => void,
): Promise<ActivePackPointer | null> {
  if (!isTauriRuntime()) {
    throw new Error('SAF native import requires Tauri Android runtime');
  }

  const { open } = await import('@tauri-apps/plugin-dialog');
  const { readFile, writeFile, BaseDirectory } = await import('@tauri-apps/plugin-fs');
  const { appCacheDir, join } = await import('@tauri-apps/api/path');
  const { listen } = await import('@tauri-apps/api/event');

  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'Devotions Datapack', extensions: ['zip'] }],
  });

  if (!selected || typeof selected !== 'string') {
    return null; // User cancelled picker
  }

  onProgress({
    step: 1,
    total_steps: 6,
    code: 'saf_copy',
    message_zh: '正在从系统文件选择器拷贝数据包至私有缓存…',
    message_en: 'Copying selected ZIP from Android SAF into app cache…',
  });

  // Stream/copy from content:// URI into private AppCache
  const bytes = await readFile(selected);
  const stagingName = 'import_staging.zip';
  await writeFile(stagingName, bytes, { baseDir: BaseDirectory.AppCache });
  const cacheBase = await appCacheDir();
  const stagedPath = await join(cacheBase, stagingName);

  const unlisten = await listen<ImportProgressEvent>('datapack-import-progress', (event) => {
    onProgress(event.payload);
  });

  try {
    return await tauriInvoke<ActivePackPointer>('import_datapack_from_cache', {
      cachedZipPath: stagedPath,
    });
  } finally {
    unlisten();
  }
}

const THEME_BG: Record<ThemeMode, { hex: string; darkIcons: boolean }> = {
  light: { hex: '#FAF8F5', darkIcons: true },
  sepia: { hex: '#F3ECD8', darkIcons: true },
  dark: { hex: '#121212', darkIcons: false },
};

export function syncNativeTheme(theme: ThemeMode): void {
  const cfg = THEME_BG[theme];
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', cfg.hex);

  if (typeof window !== 'undefined' && window.DevotionsAndroid) {
    try {
      window.DevotionsAndroid.syncSystemBars(cfg.hex, cfg.darkIcons);
    } catch {
      // Ignore bridge errors outside Android
    }
  }
  if (isTauriRuntime()) {
    tauriInvoke('sync_system_bars', {
      theme,
      bgHex: cfg.hex,
      isDarkIcons: cfg.darkIcons,
    }).catch(() => {});
  }
}

export function setNativeKeepScreenOn(enabled: boolean): void {
  if (typeof window !== 'undefined' && window.DevotionsAndroid) {
    try {
      window.DevotionsAndroid.setKeepScreenOn(enabled);
    } catch {
      // Ignore
    }
  }
  if (isTauriRuntime()) {
    tauriInvoke('set_keep_screen_on', { enabled }).catch(() => {});
  }
}
