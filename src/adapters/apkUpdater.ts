import { isTauriRuntime } from './datapackLoader.ts';

export const GITHUB_REPO_OWNER = 'Or-well';
export const GITHUB_REPO_NAME = 'devotions-1662';

export interface ApkUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  releaseNotes?: string;
  publishedAt?: string;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) {
      return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Section 6.2: Manual APK update check ONLY (never called automatically on boot).
 * Queries GitHub Releases API; when a newer version is found, opens the release page
 * in the system browser via tauri-plugin-opener (no custom Android installer bridge).
 */
export async function checkLatestApkRelease(
  currentVersion: string,
  owner = GITHUB_REPO_OWNER,
  repo = GITHUB_REPO_NAME,
): Promise<ApkUpdateCheckResult> {
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const resp = await fetch(apiUrl, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (!resp.ok) {
    throw new Error(`GitHub Releases API returned HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    tag_name: string;
    html_url: string;
    body?: string;
    published_at?: string;
  };

  const latestVersion = data.tag_name.replace(/^v/i, '');
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

  return {
    hasUpdate,
    currentVersion,
    latestVersion,
    releaseUrl: data.html_url,
    releaseNotes: data.body,
    publishedAt: data.published_at,
  };
}

export async function openReleaseInSystemBrowser(url: string): Promise<void> {
  if (isTauriRuntime()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
