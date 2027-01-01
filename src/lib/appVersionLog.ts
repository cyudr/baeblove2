/**
 * Version history in the `app_versions` table (owner, Jan 1 2027): one row per release, with its
 * number, time and title. The build writes the whole list into version-history.json
 * (vite.config.ts); the first device that runs a new version copies the rows the table does not
 * have yet, so a version nobody opened is logged too. Rows are only added, never changed.
 * Without the table (owner has not run the SQL) nothing happens and the next start tries again.
 */
import { APP_CONFIG } from '../appConfig';
import { APP_VERSION } from '../utils/appVersion';
import type { AppRelease } from '../utils/versionNumber';
import { supabase } from './supabase';

const cfg = APP_CONFIG.ui.appUpdate;

async function logAppVersion(): Promise<void> {
  if (!supabase || !APP_VERSION || navigator.onLine === false) return;
  try {
    if (window.localStorage.getItem(cfg.loggedStorageKey) === APP_VERSION) return;
    const res = await fetch(cfg.historyUrl, { cache: 'no-store' });
    if (!res.ok) return;
    const releases = (await res.json()) as AppRelease[];
    const { error } = await supabase
      .from(APP_CONFIG.storage.tables.appVersions)
      .upsert(releases, { onConflict: 'version', ignoreDuplicates: true });
    if (!error) window.localStorage.setItem(cfg.loggedStorageKey, APP_VERSION);
  } catch {
    /* not logged; the next start tries again */
  }
}

/** Logs the version a little after the start. Returns the clean-up for an effect. */
export function logAppVersionSoon(): () => void {
  const timer = window.setTimeout(() => void logAppVersion(), cfg.logAfterMs);
  return () => window.clearTimeout(timer);
}
