import { APP_CONFIG } from '../appConfig.ts';
import type { DayTimes } from '../types';
import { isValidTimeZone } from './timeZone.ts';

/**
 * When the day, the night and the week start (Settings, Day, units & display; saved as
 * `setting:day_times`). Night runs from `nightStart` to `dayStart`; daily numbers are counted from
 * `dayBreak`, a setting of its own. Every part of the app that
 * needs to know day from night, or where a week begins, asks here. AppContext sets the current
 * choice while it renders, so calculations outside components see it too. Inside a component,
 * read `dayTimes` from useApp() and list it as a dependency where the result is kept.
 */

const minutesOf = (hhmm: unknown): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(typeof hhmm === 'string' ? hhmm : '');
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? min : null;
};

const hhmmOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** A saved value made safe: anything missing or unreadable falls back to the defaults. */
export function sanitizeDayTimes(raw: Partial<DayTimes> | null | undefined): DayTimes {
  const def = APP_CONFIG.dayTimes.defaults;
  let day = minutesOf(raw?.dayStart) ?? minutesOf(def.dayStart)!;
  let night = minutesOf(raw?.nightStart) ?? minutesOf(def.nightStart)!;
  if (day === night) {
    day = minutesOf(def.dayStart)!;
    night = minutesOf(def.nightStart)!;
  }
  const week = raw?.weekStart;
  const group = raw?.feedGroupMin;
  const groups = APP_CONFIG.dayTimes.feedGroupChoicesMin;
  return {
    dayStart: hhmmOf(day),
    nightStart: hhmmOf(night),
    dayBreak: hhmmOf(minutesOf(raw?.dayBreak) ?? minutesOf(def.dayBreak)!),
    weekStart: typeof week === 'number' && Number.isInteger(week) && week >= 0 && week <= 6 ? week : def.weekStart,
    feedGroupMin:
      typeof group === 'number' && group >= Math.min(...groups) && group <= Math.max(...groups) ? Math.round(group) : def.feedGroupMin,
    quietHoursFollowNight:
      typeof raw?.quietHoursFollowNight === 'boolean' ? raw.quietHoursFollowNight : def.quietHoursFollowNight,
    timeZone: isValidTimeZone(raw?.timeZone) ? raw.timeZone : def.timeZone,
  };
}

let active: DayTimes = sanitizeDayTimes(null);

export function setActiveDayTimes(next: DayTimes): void {
  active = next;
}

export const getActiveDayTimes = (): DayTimes => active;

/** Feeds logged within this many minutes of the one before are the same feed (Settings, Day, units & display). */
export const feedMergeGapMin = (): number => active.feedGroupMin;

/** True when the clock time (minutes since midnight) is in the night. */
export function isNightMinute(min: number, times: DayTimes = active): boolean {
  const night = minutesOf(times.nightStart)!;
  const day = minutesOf(times.dayStart)!;
  return night > day ? min >= night || min < day : min >= night && min < day;
}

export const isNightAt = (at: Date, times: DayTimes = active): boolean =>
  isNightMinute(at.getHours() * 60 + at.getMinutes(), times);

/** "21:00" as "9 PM", "06:30" as "6:30 AM". */
export function formatClock12(hhmm: string): string {
  const min = minutesOf(hhmm);
  if (min === null) return hhmm;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Like formatClock12, with 00:00 as "midnight". */
export const timeInWords = (hhmm: string): string => (hhmm === '00:00' ? 'midnight' : formatClock12(hhmm));

/** "9 PM to 7 AM". */
export const nightRangeText = (times: DayTimes = active): string =>
  `${formatClock12(times.nightStart)} to ${formatClock12(times.dayStart)}`;

/** Place of a day in its week: 0 = the day the week starts on, 6 = the last one. */
export const weekdayPosition = (at: Date, times: DayTimes = active): number => (at.getDay() - times.weekStart + 7) % 7;

/** Noon of the first day of the week holding `at`. */
export function startOfWeek(at: Date, times: DayTimes = active): Date {
  const d = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 12, 0, 0, 0);
  d.setDate(d.getDate() - weekdayPosition(d, times));
  return d;
}

/* ------------------------------------------------------------------------------------------- *
 * The care day: every daily total, chart and list counts from the daily breakpoint (`dayBreak`, its
 * own setting, apart from day start and night start; owner, Dec 26 2026) to the next one. With a
 * breakpoint of 7 AM a feed at 3 AM belongs to the day before. At midnight, the default, a care
 * day is the calendar day. A care day is named by the calendar date it starts on. Saved records keep their real date and time; only the counting and
 * the charts use the care day. Log forms, ages, birthdays and visits stay on the calendar date.
 * ------------------------------------------------------------------------------------------- */

const ymdOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const ymdParts = (ymd: string): [number, number, number] => {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  return [y, m - 1, d];
};

/** The daily breakpoint in minutes after midnight (7 AM = 420). */
export const dayBreakMinute = (times: DayTimes = active): number => minutesOf(times.dayBreak)!;

/** The care day a moment belongs to (YYYY-MM-DD). */
export function careDayOf(at: Date | number, times: DayTimes = active): string {
  const d = new Date(at);
  const before = d.getHours() * 60 + d.getMinutes() < dayBreakMinute(times);
  return ymdOf(before ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12) : d);
}

/** The care day running now. */
export const careToday = (times: DayTimes = active): string => careDayOf(new Date(), times);

/** The care day of a saved date and clock time. A record without a time stays on its date. */
export function careDayOfDateTime(ymd: string, time: string | null | undefined, times: DayTimes = active): string {
  const min = minutesOf(time);
  const day = ymd.slice(0, 10);
  if (min === null || min >= dayBreakMinute(times)) return day;
  const [y, m, d] = ymdParts(day);
  return ymdOf(new Date(y, m, d - 1, 12));
}

/** When a care day starts (local ms). `addDays` = 1 gives its end, the next breakpoint. */
export function careDayStartMs(ymd: string, addDays = 0, times: DayTimes = active): number {
  const [y, m, d] = ymdParts(ymd);
  const min = dayBreakMinute(times);
  return new Date(y, m, d + addDays, Math.floor(min / 60), min % 60, 0, 0).getTime();
}

/** Local ms of a clock time within a care day: a time before the breakpoint is on the next calendar date. */
export function careTimeMs(ymd: string, hhmm: string, times: DayTimes = active): number | null {
  const min = minutesOf(hhmm);
  if (min === null || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymdParts(ymd);
  return new Date(y, m, d + (min < dayBreakMinute(times) ? 1 : 0), Math.floor(min / 60), min % 60, 0, 0).getTime();
}

/** Clock minutes (after midnight) as minutes after the breakpoint, 0 to 1439. */
export const toDayMinute = (clockMin: number, times: DayTimes = active): number =>
  (((clockMin - dayBreakMinute(times)) % 1440) + 1440) % 1440;

/** Minutes after the breakpoint as clock minutes (after midnight), 0 to 1439. */
export const toClockMinute = (dayMin: number, times: DayTimes = active): number =>
  (((dayMin + dayBreakMinute(times)) % 1440) + 1440) % 1440;

/** The night within one care day, as [from, to] in minutes after the breakpoint: two bands when it runs over the breakpoint. */
export function careNightBands(times: DayTimes = active): Array<[number, number]> {
  const from = toDayMinute(minutesOf(times.nightStart)!, times);
  const to = toDayMinute(minutesOf(times.dayStart)!, times) || 1440;
  if (from < to) return [[from, to]];
  return ([[0, to], [from, 1440]] as Array<[number, number]>).filter(([a, b]) => b > a);
}

/**
 * Whole clock hours to mark along one care day, every `step` hours. `at` = hours after the
 * breakpoint (0 to 24), `hour` = the clock hour (0 to 23, and 24 for the end of a calendar day).
 */
export function clockHourMarks(step: number, times: DayTimes = active): Array<{ at: number; hour: number }> {
  const from = dayBreakMinute(times) / 60;
  const out: Array<{ at: number; hour: number }> = [];
  for (let h = Math.ceil(from / step) * step; h <= from + 24; h += step) {
    out.push({ at: h - from, hour: from === 0 ? h : h % 24 });
  }
  return out;
}
