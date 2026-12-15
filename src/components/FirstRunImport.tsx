import React from 'react';
import { BookOpen, FolderUp, ShieldCheck, AlertCircle } from 'lucide-react';
import type { ImportProgressEvent } from '../adapters/datapackLoader.ts';

interface FirstRunImportProps {
  importing: boolean;
  progress: ImportProgressEvent | null;
  error: string | null;
  onImportClick: () => void;
}

export const FirstRunImport: React.FC<FirstRunImportProps> = ({
  importing,
  progress,
  error,
  onImportClick,
}) => {
  const pct = progress ? Math.round((progress.step / progress.total_steps) * 100) : 0;

  return (
    <main
      id="first-run-import"
      className="min-h-screen flex flex-col items-center justify-center px-6 py-10"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--ink)' }}
    >
      <div className="w-full max-w-md flex flex-col items-center text-center">
        {/* Matte-black Book of Common Prayer emblem */}
        <div
          className="w-20 h-20 rounded-2xl flex flex-col items-center justify-center mb-6 shadow-md relative"
          style={{
            backgroundColor: '#141312',
            border: '1.5px solid #B8964C',
          }}
        >
          <span
            className="text-[11px] leading-none mb-0.5"
            style={{ color: '#9E2A2B' }}
            aria-hidden="true"
          >
            ✝
          </span>
          <span
            className="text-3xl font-medium leading-none"
            style={{
              color: '#C5A059',
              fontFamily: 'var(--font-zh)',
            }}
          >
            常
          </span>
        </div>

        <h1
          className="text-2xl font-semibold tracking-wide mb-1"
          style={{ fontFamily: 'var(--font-zh)' }}
        >
          常礼 · Devotions
        </h1>
        <p className="text-sm mb-6" style={{ color: 'var(--muted)' }}>
          1662 Book of Common Prayer (International Edition) · 彻底离线双语日课
        </p>

        <section
          className="w-full rounded-2xl p-5 text-left mb-6"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)',
          }}
        >
          <div className="flex items-start gap-3 mb-4">
            <ShieldCheck size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--rubric)' }} />
            <div className="text-sm leading-relaxed">
              <div className="font-medium mb-1">程序与版权数据彻底隔离</div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                本应用仅包含离线阅读器与 1662 排班引擎，不内置任何受版权保护的礼文或圣经文本。请将本地构建并通过校验的{' '}
                <code className="px-1 py-0.5 rounded text-[11px]" style={{ backgroundColor: 'var(--bg)' }}>
                  devotions1662_data.zip
                </code>{' '}
                传输至手机后点击下方按钮导入。
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <BookOpen size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--muted)' }} />
            <div className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              数据包将原子解压至应用私有目录（已排除系统云备份），日常早祷、晚祷、夜祷全程零网络请求。
            </div>
          </div>
        </section>

        {importing && (
          <div
            className="w-full rounded-xl p-4 mb-5 text-left"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border)',
            }}
          >
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium">
                {progress ? progress.message_zh : '正在准备导入本地数据包…'}
              </span>
              <span style={{ color: 'var(--muted)' }}>{pct}%</span>
            </div>
            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--border)' }}
            >
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${Math.max(8, pct)}%`,
                  backgroundColor: 'var(--rubric)',
                }}
              />
            </div>
            {progress && (
              <div className="text-[11px] mt-1.5" style={{ color: 'var(--muted)' }}>
                Step {progress.step}/{progress.total_steps} · {progress.message_en}
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            className="w-full rounded-xl p-3.5 mb-5 text-left flex items-start gap-2.5 text-xs"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--rubric)',
              color: 'var(--rubric)',
            }}
          >
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <div className="break-words">{error}</div>
          </div>
        )}

        <button
          id="btn-first-run-import"
          type="button"
          disabled={importing}
          onClick={onImportClick}
          className="w-full py-3.5 px-5 rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition-opacity active:opacity-80 disabled:opacity-50"
          style={{
            backgroundColor: 'var(--ink)',
            color: 'var(--bg)',
          }}
        >
          <FolderUp size={18} />
          <span>{importing ? '正在校验与导入…' : '选择本地数据包 (devotions1662_data.zip)'}</span>
        </button>

        <p className="text-[11px] mt-5 leading-relaxed" style={{ color: 'var(--muted)' }}>
          制作数据包指南请参阅代码仓库中的 <code>spec/DATAPACK_SPEC.md</code> 与{' '}
          <code>spec/AI_CONVERSION_GUIDE.md</code>。
        </p>
      </div>
    </main>
  );
};
