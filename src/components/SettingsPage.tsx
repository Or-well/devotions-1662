import React, { useState } from 'react';
import { ArrowLeft, FolderUp, RefreshCw, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react';
import type {
  DatapackManifest,
  LectionarySystem,
  UserPreferences,
} from '../types/datapack.ts';
import type { ActivePackPointer } from '../adapters/datapackLoader.ts';
import {
  checkLatestApkRelease,
  openReleaseInSystemBrowser,
  type ApkUpdateCheckResult,
} from '../adapters/apkUpdater.ts';

interface SettingsPageProps {
  appVersion: string;
  prefs: UserPreferences;
  manifest: DatapackManifest;
  activePack: ActivePackPointer | null;
  importing: boolean;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onImportNewPack: () => void;
  onBack: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  appVersion,
  prefs,
  manifest,
  activePack,
  importing,
  onUpdatePrefs,
  onImportNewPack,
  onBack,
}) => {
  const zh = prefs.primaryLang === 'zh';
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<ApkUpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const enTranslations = manifest.translations.filter((t) => t.lang === 'en');
  const zhTranslations = manifest.translations.filter((t) => t.lang === 'zh');

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const res = await checkLatestApkRelease(appVersion);
      setUpdateResult(res);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div
      id="settings-page"
      className="min-h-screen pb-12"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--ink)' }}
    >
      <header
        className="sticky top-0 z-20 h-[52px] px-3 flex items-center gap-2 max-w-2xl mx-auto"
        style={{
          backgroundColor: 'var(--bg)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <button
          id="btn-settings-back"
          type="button"
          onClick={onBack}
          className="p-2 rounded-lg"
          aria-label="Back to reader"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-base font-semibold">
          {zh ? '系统与数据管理' : 'System & Datapack'}
        </h1>
      </header>

      <div className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
        {/* Lectionary System */}
        <section
          className="rounded-2xl p-4"
          style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--rubric)' }}>
            {zh ? '经课表体系' : 'Lectionary System'}
          </h2>
          <div className="space-y-2">
            {(
              [
                {
                  id: 'liturgical_1961' as LectionarySystem,
                  zhTitle: '1662 IE 附录 IV · 1961 教会年经课表（两年制）',
                  enTitle: '1961 Church Year Lectionary (Year I / II + Half-verses)',
                  descZh: '将临期第一主日切换 Year I / II，支持跨章选读与半节切分。',
                  descEn: 'Switches Year I/II at Advent 1; supports cross-chapter and half-verse readings.',
                },
                {
                  id: 'civil_1662' as LectionarySystem,
                  zhTitle: '1662 原版公历经课表',
                  enTitle: 'Original 1662 Civil Calendar Lectionary',
                  descZh: '按单课独立解析：普通主日仅替换第一课，三一后第 26 主日按自有条目读取。',
                  descEn: 'Independent per-lesson resolution; ordinary Sundays replace First Lesson only.',
                },
              ] as const
            ).map((opt) => {
              const active = prefs.lectionary === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ lectionary: opt.id })}
                  className="w-full text-left p-3 rounded-xl transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg)' : 'transparent',
                    border: active ? '1.5px solid var(--rubric)' : '1px solid var(--border)',
                  }}
                >
                  <div className="text-sm font-medium">{zh ? opt.zhTitle : opt.enTitle}</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                    {zh ? opt.descZh : opt.descEn}
                  </div>
                </button>
              );
            })}
          </div>

          <label className="mt-3 pt-3 flex items-center justify-between text-xs cursor-pointer" style={{ borderTop: '1px solid var(--border)' }}>
            <span>{zh ? '包含 1961 经课表括号内选读经节 [...]' : 'Include 1961 optional bracketed verses [...]'}</span>
            <input
              type="checkbox"
              checked={prefs.includeOptionalBracketedVerses}
              onChange={(e) => onUpdatePrefs({ includeOptionalBracketedVerses: e.target.checked })}
            />
          </label>
        </section>

        {/* Five Bible Translations */}
        <section
          className="rounded-2xl p-4"
          style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--rubric)' }}>
            {zh ? '圣经译本（离线只读 SQLite）' : 'Bible Translations (Offline SQLite)'}
          </h2>

          <div className="space-y-3">
            <div>
              <div className="text-xs font-medium mb-1.5" style={{ color: 'var(--muted)' }}>
                {zh ? '英文译本' : 'English Translation'}
              </div>
              <div className="flex flex-wrap gap-2">
                {enTranslations.map((t) => {
                  const active = prefs.enTranslation === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ enTranslation: t.id })}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium"
                      style={{
                        backgroundColor: active ? 'var(--ink)' : 'var(--bg)',
                        color: active ? 'var(--bg)' : 'var(--ink)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {t.short_name ?? t.id.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium mb-1.5" style={{ color: 'var(--muted)' }}>
                {zh ? '中文译本（CUV 命中次经时自动回退）' : 'Chinese Translation (CUV auto-fallbacks Apocrypha)'}
              </div>
              <div className="flex flex-wrap gap-2">
                {zhTranslations.map((t) => {
                  const active = prefs.zhTranslation === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ zhTranslation: t.id })}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium"
                      style={{
                        backgroundColor: active ? 'var(--ink)' : 'var(--bg)',
                        color: active ? 'var(--bg)' : 'var(--ink)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {t.short_name ?? t.name}
                      {!t.includes_apocrypha && t.apocrypha_fallback_label
                        ? ` · ${t.apocrypha_fallback_label}`
                        : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="pt-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer" style={{ borderTop: '1px solid var(--border)' }}>
              <div>
                <div>{zh ? '日课诗篇改用现代圣经译本' : 'Use Bible Translation for Daily Psalms'}</div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                  {zh
                    ? '关闭时严格使用 1662 Coverdale 与黑皮公祷书诗篇（不查圣经库）'
                    : 'Off by default: uses liturgical 1662 Coverdale & HKSKH Psalter JSON'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.useModernPsalter}
                onChange={(e) => onUpdatePrefs({ useModernPsalter: e.target.checked })}
              />
            </label>

            <label className="pt-2.5 flex items-center justify-between text-xs cursor-pointer" style={{ borderTop: '1px solid var(--border)' }}>
              <span>{zh ? '阅读页保持屏幕常亮 (KEEP_SCREEN_ON)' : 'Keep Screen On while reading'}</span>
              <input
                type="checkbox"
                checked={prefs.keepScreenOn}
                onChange={(e) => onUpdatePrefs({ keepScreenOn: e.target.checked })}
              />
            </label>
          </div>
        </section>

        {/* Local Datapack Management */}
        <section
          className="rounded-2xl p-4"
          style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--rubric)' }}>
            {zh ? '本地离线数据包 (Android SAF)' : 'Local Offline Datapack (SAF)'}
          </h2>

          <div className="text-xs space-y-1.5 mb-3.5" style={{ color: 'var(--muted)' }}>
            <div>
              {zh ? '当前版本：' : 'Active Pack: '}
              <strong style={{ color: 'var(--ink)' }}>{manifest.pack_version}</strong>
              {manifest.is_sample ? ' (Sample Fixture)' : ''}
            </div>
            <div>
              {zh ? '规范版本：' : 'Spec Version: '}
              {manifest.spec_version}
              {activePack ? ` · ${activePack.verse_count.toLocaleString()} verses` : ''}
            </div>
            <div>
              {zh ? '英文礼文底本：' : 'EN Liturgy: '}
              {manifest.liturgy_editions.en}
            </div>
            <div>
              {zh ? '中文礼文底本：' : 'ZH Liturgy: '}
              {manifest.liturgy_editions.zh}
            </div>
          </div>

          <button
            id="btn-settings-import-pack"
            type="button"
            disabled={importing}
            onClick={onImportNewPack}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-medium flex items-center justify-center gap-2 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            <FolderUp size={15} />
            <span>{zh ? '导入新的本地数据包 (.zip 原子热替换)' : 'Import Local Datapack (.zip Atomic Swap)'}</span>
          </button>
        </section>

        {/* Manual APK Update via GitHub Releases */}
        <section
          className="rounded-2xl p-4"
          style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--rubric)' }}>
            {zh ? '关于与程序更新' : 'About & App Update'}
          </h2>
          <p className="text-xs mb-3" style={{ color: 'var(--muted)' }}>
            常礼 · Devotions v{appVersion} · 日常诵读零网络请求，仅在手动点击下方按钮时查询 GitHub Releases。
          </p>

          <button
            id="btn-check-apk-update"
            type="button"
            disabled={checkingUpdate}
            onClick={handleCheckUpdate}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-medium flex items-center justify-center gap-2"
            style={{
              backgroundColor: 'var(--bg)',
              color: 'var(--ink)',
              border: '1px solid var(--border)',
            }}
          >
            <RefreshCw size={14} className={checkingUpdate ? 'animate-spin' : ''} />
            <span>{checkingUpdate ? (zh ? '正在查询 GitHub Releases…' : 'Checking…') : zh ? '检查程序更新 (APK)' : 'Check for App Update'}</span>
          </button>

          {updateResult && (
            <div
              className="mt-3 p-3 rounded-xl text-xs flex items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--bg)', border: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 size={15} style={{ color: 'var(--rubric)' }} />
                <span>
                  {updateResult.hasUpdate
                    ? zh
                      ? `发现新版本 v${updateResult.latestVersion}`
                      : `New release v${updateResult.latestVersion} available`
                    : zh
                      ? `已是最新版本 (v${updateResult.currentVersion})`
                      : `Up to date (v${updateResult.currentVersion})`}
                </span>
              </div>
              {updateResult.hasUpdate && (
                <button
                  type="button"
                  onClick={() => openReleaseInSystemBrowser(updateResult.releaseUrl)}
                  className="px-2.5 py-1 rounded-lg font-medium flex items-center gap-1"
                  style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
                >
                  <span>{zh ? '浏览器下载' : 'Download'}</span>
                  <ExternalLink size={12} />
                </button>
              )}
            </div>
          )}

          {updateError && (
            <div className="mt-3 text-xs flex items-center gap-1.5" style={{ color: 'var(--rubric)' }}>
              <AlertCircle size={14} />
              <span>{updateError}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
