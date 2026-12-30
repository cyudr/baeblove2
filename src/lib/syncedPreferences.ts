import { APP_CONFIG } from '../appConfig';
import { toSettingRow, upsertEntry, type EntryRow, type SettingKey, type SettingPayload } from './entriesStorage';

/**
 * Settings that used to stay on one device, kept in the database too (owner, Dec 26 2026): theme,
 * text sizes, auto-reload, units, the Optimise History jobs, the Align chart choices, the Activity
 * card sub tab and the Apple Shortcut name. Each is one `setting:<key>` row in `entries`. The copy
 * on the device stays, so the app opens with the right look and works offline.
 *
 * The newest change wins: a row older than the last change made here is ignored.
 */

export type PreferenceKey = Extract<
  SettingKey,
  | 'units'
  | 'theme_preference'
  | 'display_zoom'
  | 'auto_refresh'
  | 'optimize_history'
  | 'align_rhythm'
  | 'activity_tab'
  | 'apple_shortcut'
  | 'answered_sleep_gaps'
  | 'answered_record_checks'
  | 'answered_feed_limits'
>;

interface Preference {
  /** The value to save now. */
  read: () => unknown;
  /** Take over a value saved by another device. Must check the shape itself. */
  apply: (value: unknown) => void;
  /** False while the value is only the default: nothing to send then. */
  isSet: () => boolean;
}

const cfg = APP_CONFIG.storage.syncedPreferences;
const preferences = new Map<PreferenceKey, Preference>();
/** What the database holds, as far as this page knows (JSON). */
const saved = new Map<PreferenceKey, string>();
const timers = new Map<PreferenceKey, number>();

function readChanged(): Record<string, number> {
  try {
    const json = JSON.parse(window.localStorage.getItem(cfg.changedStorageKey) ?? '{}');
    return json && typeof json === 'object' ? json : {};
  } catch {
    return {};
  }
}

export function registerPreference(key: PreferenceKey, preference: Preference): void {
  preferences.set(key, preference);
}

/** Call after a preference changed on this device. Does nothing when the database already has the value. */
export function preferenceChanged(key: PreferenceKey): void {
  const preference = preferences.get(key);
  if (!preference || JSON.stringify(preference.read()) === saved.get(key)) return;
  try {
    window.localStorage.setItem(cfg.changedStorageKey, JSON.stringify({ ...readChanged(), [key]: Date.now() }));
  } catch {
    /* storage blocked: the change is still sent below */
  }
  window.clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => {
      timers.delete(key);
      const value = preference.read();
      const text = JSON.stringify(value);
      saved.set(key, text);
      void upsertEntry(toSettingRow(key, value as SettingPayload['value'])).then(({ error }) => {
        // Not saved: forget it, so the next change or load sends it again.
        if (error && saved.get(key) === text) saved.delete(key);
      });
    }, cfg.saveDelayMs)
  );
}

/** A settings row that arrived from the database. */
export function receivePreference(row: EntryRow): void {
  const setting = row.payload as SettingPayload | undefined;
  const preference = setting && preferences.get(setting.key as PreferenceKey);
  if (!preference) return;
  const key = setting.key as PreferenceKey;
  const at = Date.parse(row.updated_at ?? '');
  if (timers.has(key) || (Number.isFinite(at) && at < (readChanged()[key] ?? 0))) return;
  const text = JSON.stringify(setting.value);
  saved.set(key, text);
  if (JSON.stringify(preference.read()) !== text) preference.apply(setting.value);
}

/** After a full load: choices made on this device that the database does not have yet are sent once. */
export function receivePreferences(rows: EntryRow[]): void {
  const settings = rows.filter((r) => r.entry_type === 'setting');
  settings.forEach(receivePreference);
  const present = new Set(settings.map((r) => (r.payload as SettingPayload | undefined)?.key));
  const changed = readChanged();
  preferences.forEach((preference, key) => {
    if (preference.isSet() && (!present.has(key) || (changed[key] && !saved.has(key)))) preferenceChanged(key);
  });
}

/** A preference that lives in one browser storage key, read by its card each time it opens. */
function storedPreference(key: PreferenceKey, storageKey: string, isValid: (value: unknown) => boolean): void {
  const read = (): unknown => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return raw; // saved as plain text
      }
    } catch {
      return null;
    }
  };
  registerPreference(key, {
    read,
    isSet: () => read() !== null,
    apply: (value) => {
      if (!isValid(value)) return;
      try {
        window.localStorage.setItem(storageKey, typeof value === 'string' ? value : JSON.stringify(value));
      } catch {
        /* storage blocked */
      }
    },
  });
}

const isObject = (value: unknown): boolean => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

storedPreference('optimize_history', APP_CONFIG.ai.optimizeHistory.storageKey, isObject);
storedPreference('align_rhythm', APP_CONFIG.charts.alignRhythm.storageKey, isObject);
storedPreference('apple_shortcut', APP_CONFIG.alarms.appleShortcutStorageKey, isObject);
storedPreference('activity_tab', APP_CONFIG.activities.tabStorageKey, (v) => typeof v === 'string' && v !== '');
storedPreference('answered_sleep_gaps', APP_CONFIG.storage.answeredChecks.storageKeys.answered_sleep_gaps, Array.isArray);
storedPreference('answered_record_checks', APP_CONFIG.storage.answeredChecks.storageKeys.answered_record_checks, Array.isArray);
storedPreference('answered_feed_limits', APP_CONFIG.storage.answeredChecks.storageKeys.answered_feed_limits, Array.isArray);
