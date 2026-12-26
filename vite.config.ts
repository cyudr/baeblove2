import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { releaseFromCommitTitles, versionFromRelease } from './src/utils/versionNumber';

/** Version #.##.###x from the newest merged pull request ('' when it cannot be told, as in AI Studio). */
function appVersion(): string {
  // A Vercel preview knows its own pull request.
  const preview = Number(process.env.VERCEL_GIT_PULL_REQUEST_ID);
  if (preview) return versionFromRelease({ number: preview, commitsAfter: 0 });
  let titles: string[];
  try {
    const log = execSync('git log --first-parent -50 --format=%s', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    titles = log.trim().split('\n');
  } catch {
    // No git history here: the commit being built is all there is.
    titles = [(process.env.VERCEL_GIT_COMMIT_MESSAGE ?? '').split('\n')[0]];
  }
  const release = releaseFromCommitTitles(titles);
  return release ? versionFromRelease(release) : '';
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

  return {
    // Never add 'bae_' here: it would let the site password into the public bundle.
    envPrefix: ['VITE_', 'baepass_'],
    define: {
      __BAEPASS_KEY__: JSON.stringify(baepassKey),
      __BAE_HAS_KEYS__: JSON.stringify(hasBaeKey),
      // Shown in Settings so a phone can be checked against the latest deploy. Not secrets.
      __APP_VERSION__: JSON.stringify(appVersion()),
      __APP_COMMIT__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)),
      __APP_BUILT_ON__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    },
    plugins: [react(), tailwindcss()],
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
