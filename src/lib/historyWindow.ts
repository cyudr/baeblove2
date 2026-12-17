import { APP_CONFIG } from '../appConfig';

/**
 * Recent-history loading.
 *
 * The busy tables (feeds and diapers, nursing, sleep, meals, activities) grow by a few
 * thousand rows a year. At start the app loads them from `initialHistoryFrom()` onward;
 * anything that looks further back (a long chart range, an old day, Records, a backup,
 * an import) asks for more with `loadOlderHistory` (AppContext) or `useHistoryNeed`.
 * Small tables (growth, notes, medicine, vaccines, alarms, songs, settings) always load whole.
 *
 * A date is YYYY-MM-DD. `null` as "loaded from" means everything is loaded.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * First day loaded at start: the first of the month that holds "today minus N days", so
 * the window is N to N+31 days and the request stays the same for a whole month (the
 * offline copy of the last answer keeps matching).
 */
export function initialHistoryFrom(today: Date = new Date()): string | null {
  const cfg = APP_CONFIG.storage.historyWindow;
  if (!cfg.enabled) return null;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - cfg.days);
  return toYmd(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** N days before a day (or before today). */
export function daysBefore(days: number, endYmd?: string): string {
  const end = endYmd ? new Date(`${endYmd}T00:00:00`) : new Date();
  return toYmd(new Date(end.getFullYear(), end.getMonth(), end.getDate() - days));
}

/** First day a chart with these range pills shows. 'all' when it shows everything. */
export function chartRangeStart(
  granularity: 'daily' | 'weekly' | 'monthly',
  dailySpan: number | 'all',
  weeklySpan: number | 'all',
  monthlySpan: number | 'all',
  endYmd?: string
): string | 'all' {
  const span = granularity === 'daily' ? dailySpan : granularity === 'weekly' ? weeklySpan : monthlySpan;
  if (span === 'all') return 'all';
  // One extra unit, because week and month buckets start before the first shown day.
  const days = granularity === 'daily' ? span + 1 : granularity === 'weekly' ? (span + 1) * 7 : (span + 1) * 31;
  return daysBefore(days, endYmd);
}

/** True when rows from `target` onward are already loaded. */
export function isHistoryCovered(loadedFrom: string | null, target: string | 'all' | null | undefined): boolean {
  if (loadedFrom === null || !target) return true;
  if (target === 'all') return false;
  return target >= loadedFrom;
}
