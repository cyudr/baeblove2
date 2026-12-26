import { APP_CONFIG } from '../appConfig';
import type { DayTimes } from '../types';

/**
 * When the day, the night and the week start (Settings, Day, units & display; saved as
 * `setting:day_times`). Night runs from `nightStart` to `dayStart`. Every part of the app that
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
  return {
    dayStart: hhmmOf(day),
    nightStart: hhmmOf(night),
    weekStart: typeof week === 'number' && Number.isInteger(week) && week >= 0 && week <= 6 ? week : def.weekStart,
    quietHoursFollowNight:
      typeof raw?.quietHoursFollowNight === 'boolean' ? raw.quietHoursFollowNight : def.quietHoursFollowNight,
  };
}

let active: DayTimes = sanitizeDayTimes(null);

export function setActiveDayTimes(next: DayTimes): void {
  active = next;
}

export const getActiveDayTimes = (): DayTimes => active;

/** True when the clock time (minutes since midnight) is in the night. */
export function isNightMinute(min: number, times: DayTimes = active): boolean {
  const night = minutesOf(times.nightStart)!;
  const day = minutesOf(times.dayStart)!;
  return night > day ? min >= night || min < day : min >= night && min < day;
}

export const isNightAt = (at: Date, times: DayTimes = active): boolean =>
  isNightMinute(at.getHours() * 60 + at.getMinutes(), times);

/** The night within one calendar day, as [from, to] in minutes: two bands when it runs over midnight. */
export function nightBands(times: DayTimes = active): Array<[number, number]> {
  const night = minutesOf(times.nightStart)!;
  const day = minutesOf(times.dayStart)!;
  if (night < day) return [[night, day]];
  return ([[0, day], [night, 1440]] as Array<[number, number]>).filter(([from, to]) => to > from);
}

/** "21:00" as "9 PM", "06:30" as "6:30 AM". */
export function formatClock12(hhmm: string): string {
  const min = minutesOf(hhmm);
  if (min === null) return hhmm;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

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
