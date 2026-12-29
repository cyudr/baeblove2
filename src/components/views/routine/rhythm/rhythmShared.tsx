import type { HealthRecord, RoutineRecord } from '../../../../types';
import { careDayOfDateTime, careToday } from '../../../../lib/dayTimes';
import { type DataKind } from '../../../../lib/dataKinds';
import { APP_CONFIG } from '../../../../appConfig';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import { type DayValue } from './rhythmRange';

// Moved out of RhythmViews.tsx with the code unchanged.

export const DAY_MIN = 24 * 60;
export const DAY_MS = DAY_MIN * 60_000;
export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const shiftYmd = (date: string, days: number) => {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return ymd(d);
};
export const dayLabel = (date: string, today: string) =>
  date === today
    ? 'Today'
    : date === shiftYmd(today, -1)
      ? 'Yesterday'
      : new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const clockMin = (time: string | null): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v < DAY_MIN ? v : null;
};
/** The care day (daily breakpoint to daily breakpoint) a meal, dose or other timed record counts on. */
export const recordDay = (r: { date: string | null; time: string | null }): string | null =>
  r.date ? careDayOfDateTime(r.date, r.time) : null;
export const isFeed = (r: RoutineRecord) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
export const isDiaper = (r: RoutineRecord) => Boolean(r.diaper || r.stool);
/** Outline of a diaper dot whose stool colour should go to the doctor (pale, red, black). */
export const STOOL_WARNING_RING = '#dc2626';
export const stoolOrder = (code: string) => APP_CONFIG.diaper.stoolTypeOptions.findIndex((o) => o.code === code);

export const tinyBtn =
  'w-9 h-9 rounded-full border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-default';

// ---------------------------------------------------------------------------
// Day timeline
// ---------------------------------------------------------------------------

export type LaneKind = Extract<DataKind, 'milk' | 'meal' | 'diaper' | 'sleep' | 'bath' | 'activity' | 'fussy' | 'medicine'>;

export const isMedicineDose = (r: HealthRecord) => (r.kind ?? 'medicine') === 'medicine' && Boolean((r.medicine ?? '').trim());

export const lastDays = (n: number, end: string = careToday()): string[] =>
  Array.from({ length: n }, (_, i) => shiftYmd(end, i - (n - 1)));

export const avgOfLogged = (values: DayValue[]): number | null => {
  const totals = values.map((v) => v.parts.reduce((a, b) => a + b, 0)).filter((t) => t > 0);
  return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
};
export const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);
/** Earliest YYYY-MM-DD among these, or null. */
export const firstDate = (list: Array<string | null | undefined>): string | null => {
  let first: string | null = null;
  for (const d of list) if (d && /^\d{4}-\d{2}-\d{2}/.test(d) && (!first || d.slice(0, 10) < first)) first = d.slice(0, 10);
  return first;
};
