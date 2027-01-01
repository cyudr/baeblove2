import { useEffect, useRef } from 'react';
import { APP_CONFIG } from '../appConfig';
import { entryScriptOf, isQuietMoment } from '../utils/appUpdate';
import { isReloadUnsafe, isTypingInField } from '../utils/reloadGuard';

const cfg = APP_CONFIG.ui.appUpdate;

/** The main script on the server when it differs from the running one, else null. */
async function findNewerVersion(running: string): Promise<string | null> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), cfg.checkTimeoutMs);
  try {
    // Not a page load, so the service worker leaves it alone and it always comes from the server.
    const res = await fetch('/', { cache: 'no-store', signal: abort.signal });
    const latest = res.ok ? entryScriptOf(await res.text()) : null;
    return latest && latest !== running ? latest : null;
  } catch {
    return null; // No connection: ask again later.
  } finally {
    window.clearTimeout(timer);
  }
}

/** One reload per version for a while: on a weak signal the reload may still open the saved copy. */
function mayTry(version: string): boolean {
  try {
    const last = JSON.parse(window.sessionStorage.getItem(cfg.triedStorageKey) ?? 'null') as { version: string; at: number } | null;
    if (last?.version === version && Date.now() - last.at < cfg.retryAfterMs) return false;
    window.sessionStorage.setItem(cfg.triedStorageKey, JSON.stringify({ version, at: Date.now() }));
    return true;
  } catch {
    return false; // Without this note a reload could repeat endlessly.
  }
}

/**
 * Reloads the app by itself when a new version is out (owner, Dec 26 2026). It asks the server just
 * after the start, when the app is opened again or back online, and now and then while it stays open, and waits while a form is open, a
 * song plays, a feed is timed or someone is using the screen. The open tab is kept (App.tsx).
 */
export function useAppUpdate(isSongPlaying: boolean): void {
  const songRef = useRef(isSongPlaying);
  songRef.current = isSongPlaying;

  useEffect(() => {
    // Development and AI Studio previews have no built script, so nothing is checked there.
    const running = entryScriptOf(
      Array.from(document.querySelectorAll('script[src]'), (s) => `<script src="${s.getAttribute('src')}">`).join('')
    );
    if (!running) return;

    let newer: string | null = null;
    let checking = false;
    let lastCheckAt = Date.now();
    let shownAt = Date.now();
    let lastInputAt = 0; // Nothing touched yet: a reload right after the start goes unnoticed.
    let stopped = false;

    const reloadIfQuiet = () => {
      if (stopped || !newer || document.visibilityState !== 'visible') return;
      if (!isQuietMoment({ now: Date.now(), shownAt, lastInputAt, idleMs: cfg.idleBeforeReloadMs })) return;
      if (isReloadUnsafe(songRef.current) || isTypingInField()) return;
      if (mayTry(newer)) window.location.reload();
    };

    const check = async (minGapMs: number) => {
      if (checking || document.visibilityState !== 'visible' || Date.now() - lastCheckAt < minGapMs) return;
      checking = true;
      lastCheckAt = Date.now();
      newer = (await findNewerVersion(running)) ?? newer;
      checking = false;
      reloadIfQuiet();
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      shownAt = Date.now();
      reloadIfQuiet();
      void check(cfg.minCheckGapMs);
    };
    const onOnline = () => void check(0);
    const onInput = () => {
      lastInputAt = Date.now();
    };
    const firstCheck = window.setTimeout(() => void check(0), cfg.firstCheckAfterMs);
    const id = window.setInterval(() => {
      reloadIfQuiet();
      void check(cfg.checkEveryMs);
    }, cfg.tickMs);

    // Not 'scroll': the charts scroll themselves into place, which is nobody using the screen.
    const inputs = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
    inputs.forEach((name) => window.addEventListener(name, onInput, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      window.clearTimeout(firstCheck);
      window.clearInterval(id);
      window.removeEventListener('online', onOnline);
      inputs.forEach((name) => window.removeEventListener(name, onInput, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
