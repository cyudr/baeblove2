import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'child_process';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { type AppRelease, FIRST_VERSION_COMMIT, releasesFromCommits } from './src/utils/versionNumber';

function git(...args: string[]): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 30_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

/** Every release since 1.0.0 from the history of main, oldest first ([] when it cannot be told, as in AI Studio). */
function appReleases(): AppRelease[] {
  const { VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG } = process.env;
  try {
    // Vercel copies only the last few commits. Get the rest of the history (no files), or the count is short.
    if (git('rev-parse', '--is-shallow-repository') === 'true') {
      if (!VERCEL_GIT_REPO_OWNER || !VERCEL_GIT_REPO_SLUG) return [];
      const url = `https://github.com/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}`;
      git('fetch', '--quiet', '--unshallow', '--filter=blob:none', url, 'main');
    }
    const log = git('log', '--first-parent', '--reverse', '--format=%H%x1f%cI%x1f%s%x1f%b%x1e', `${FIRST_VERSION_COMMIT}..HEAD`);
    const commits = log.split('\x1e').filter((entry) => entry.trim());
    return releasesFromCommits(
      commits.map((entry) => {
        const [id, at, subject, body = ''] = entry.trim().split('\x1f');
        return { id, at, subject, body };
      })
    );
  } catch {
    // No git or no history: Settings shows the commit instead of a wrong number.
    return [];
  }
}

/** Version such as 1.4.2 ('' when it cannot be told). */
function appVersion(releases: AppRelease[]): string {
  const { VERCEL_ENV, VERCEL_GIT_PULL_REQUEST_ID } = process.env;
  // A Vercel preview is not released yet, so it has no version of its own.
  if (VERCEL_ENV === 'preview') return VERCEL_GIT_PULL_REQUEST_ID ? `preview ${VERCEL_GIT_PULL_REQUEST_ID}` : '';
  return releases.at(-1)?.version ?? '';
}

/**
 * Puts the list of releases beside the app as version-history.json. The app copies it into the
 * `app_versions` table (src/lib/appVersionLog.ts). Only for the real site: a preview or a local
 * build is not a release and must not be logged.
 */
function versionHistoryFile(releases: AppRelease[]): Plugin {
  return {
    name: 'bae-version-history',
    apply: 'build',
    generateBundle() {
      if (process.env.VERCEL_ENV !== 'production' || releases.length === 0) return;
      this.emitFile({ type: 'asset', fileName: 'version-history.json', source: JSON.stringify(releases) });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load environment variables with custom prefixes
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'baepass_', 'bae_']);

  // Toggle for site password protection (1 = enabled, 0 = disabled)
  const baepassKey = process.env.baepass_Key ?? env.baepass_Key ?? '0';

  // Site passwords (variables starting with bae_Key or VITE_bae_Key) are SECRETS: they are
  // checked on the server only (api/login.ts). The app is told just whether one exists.
  const isBaeKey = (key: string) => key.startsWith('bae_Key') || key.startsWith('VITE_bae_Key');
  const hasBaeKey = [...Object.entries(process.env), ...Object.entries(env)].some(
    ([key, val]) => isBaeKey(key) && Boolean(val && val.trim())
  );

  const releases = process.env.VERCEL_ENV === 'preview' ? [] : appReleases();

  return {
    // Never add 'bae_' here: it would let the site password into the public bundle.
    envPrefix: ['VITE_', 'baepass_'],
    define: {
      __BAEPASS_KEY__: JSON.stringify(baepassKey),
      __BAE_HAS_KEYS__: JSON.stringify(hasBaeKey),
      // Shown in Settings so a phone can be checked against the latest deploy. Not secrets.
      __APP_VERSION__: JSON.stringify(appVersion(releases)),
      __APP_COMMIT__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)),
      __APP_BUILT_ON__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    },
    plugins: [react(), tailwindcss(), versionHistoryFile(releases)],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.', '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? false : undefined,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
    },
  };
});
