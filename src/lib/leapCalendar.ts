import { APP_CONFIG } from '../appConfig';
import type { ActivityRecord, ChildProfile } from '../types';
import { activityKindOf, activityMinutes, activitySpan } from '../utils/activitySummary';
import { ageDaysOnDate } from '../utils/milkTargets';
import { careDayOf } from './dayTimes';

/**
 * Leap calendar (owner, Dec 29 2026: wanted, with its weak evidence shown). Weeks in which some
 * babies are said to be fussier. Something to compare with: it sends no alerts, predicts nothing
 * and lists no skills; those are judged by the CDC and Singapore lists only.
 */
export interface LeapWeek {
  week: number;
  /** True for the weeks a second, larger study (30 mothers) also reported. */
  supported: boolean;
}

export const LEAP_WEEKS: LeapWeek[] = [5, 8, 12, 17, 26, 36, 44, 53, 61, 72].map((week) => ({
  week,
  supported: [12, 17, 26].includes(week),
}));

export const LEAP_STUDIES: Array<{ name: string; size: string; result: string }> = [
  { name: 'Netherlands, 1992', size: '15 mothers, their own reports', result: 'The first study. The calendar and its later weeks rest mostly on this group.' },
  { name: 'United Kingdom', size: '30 mothers', result: 'Support around weeks 12, 17 and 26. At most 40 to 75% of the mothers reported a fussy spell then.' },
  { name: 'Spain', size: '18 mothers and babies', result: 'Some of the weeks matched, others did not.' },
  { name: 'Sweden', size: '17 babies', result: 'Only 55% of the fussy periods fell in the expected weeks.' },
  { name: 'Netherlands, second group', size: '4 babies', result: 'Did not find the pattern. An author of the first study disputes this one.' },
];

export const LEAP_SOURCES = [
  { label: 'Your Parenting Mojo: the studies', url: 'https://yourparentingmojo.com/captivate-podcast/wonderweekspart1/' },
  { label: 'Wikipedia: The Wonder Weeks', url: 'https://en.wikipedia.org/wiki/The_Wonder_Weeks' },
];

const pad = (n: number) => String(n).padStart(2, '0');
function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const at = new Date(y, m - 1, d + days, 12);
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

export interface LeapStart {
  date: string;
  from: 'due' | 'birth';
}

/** Weeks count from the due date when it is known (typed here, or kept from the pregnancy profile). */
export function leapStart(profile: Pick<ChildProfile, 'dateOfEvent' | 'dueDate' | 'prenatalSnapshot'>): LeapStart {
  const birth = profile.dateOfEvent.slice(0, 10);
  const due = [profile.dueDate, profile.prenatalSnapshot?.dueDate].find((d) => d && dueDateProblem(d, birth) === null);
  return due ? { date: due.slice(0, 10), from: 'due' } : { date: birth, from: 'birth' };
}

/** Why a due date cannot be right for this birth date, or null. */
export function dueDateProblem(due: string, birth: string): string | null {
  const { maxEarlyDays, maxLateDays } = APP_CONFIG.stages.leapCalendar;
  const early = ageDaysOnDate(due, birth);
  if (early === null) return 'Enter a date.';
  return early > maxEarlyDays || early < -maxLateDays ? 'That is too far from the birth date. Check the year and month.' : null;
}

export interface LeapBand extends LeapWeek {
  from: string;
  to: string;
}

/** Each week with its dates: from the start of the week before to the end of the week itself. */
export const leapBands = (start: string): LeapBand[] =>
  LEAP_WEEKS.map((w) => ({ ...w, from: addDays(start, (w.week - 1) * 7), to: addDays(start, (w.week + 1) * 7 - 1) }));

export type LeapComparison =
  | { state: 'collecting' }
  | { state: 'ready'; insideMin: number; outsideMin: number; insideDays: number; outsideDays: number; result: 'none' | 'more' | 'less' };

/**
 * The baby's own fussy minutes a day inside and outside the calendar's weeks, from the first
 * fussy log to yesterday. A day without a fussy log counts as none.
 */
export function compareFussy(records: ActivityRecord[], bands: LeapBand[], today: string): LeapComparison {
  const { minDays, minDaysEach, clearMinutes, clearShare } = APP_CONFIG.stages.leapCalendar;
  const perDay = new Map<string, number>();
  for (const r of records) {
    if (activityKindOf(r) !== 'fussy') continue;
    const start = activitySpan(r)?.start;
    const day = start !== undefined ? careDayOf(start) : r.date?.slice(0, 10);
    if (day && day < today) perDay.set(day, (perDay.get(day) ?? 0) + (activityMinutes(r) ?? 0));
  }
  const first = [...perDay.keys()].sort()[0];
  if (!first) return { state: 'collecting' };
  const sum = { inside: 0, outside: 0 };
  const days = { inside: 0, outside: 0 };
  for (let day = first; day < today; day = addDays(day, 1)) {
    const side = bands.some((b) => day >= b.from && day <= b.to) ? 'inside' : 'outside';
    days[side] += 1;
    sum[side] += perDay.get(day) ?? 0;
  }
  if (days.inside + days.outside < minDays || Math.min(days.inside, days.outside) < minDaysEach) return { state: 'collecting' };
  const insideMin = Math.round(sum.inside / days.inside);
  const outsideMin = Math.round(sum.outside / days.outside);
  const gap = insideMin - outsideMin;
  const clear = Math.abs(gap) >= clearMinutes && Math.abs(gap) >= Math.max(insideMin, outsideMin) * clearShare;
  return {
    state: 'ready', insideMin, outsideMin, insideDays: days.inside, outsideDays: days.outside,
    result: !clear ? 'none' : gap > 0 ? 'more' : 'less',
  };
}
