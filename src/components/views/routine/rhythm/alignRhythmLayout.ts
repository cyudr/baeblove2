import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord } from '../../../../types';
import { activitySpan } from '../../../../utils/activitySummary';
import { getRoutineRecordDate } from '../../../../utils/careInterpreter';
import type { DayInputs, SleepSpanRow } from './dayRhythmData';
import { shiftYmd, ymd } from './rhythmShared';

/** Layout of the Rhythms Align chart (AlignRhythm.tsx), with no screen parts. */

/** What the days are lined up by. */
export type AlignAxis = 'date' | 'day' | 'weekday';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** 0 = Monday ... 6 = Sunday. */
export const weekdayIndex = (date: string) => (new Date(`${date}T12:00`).getDay() + 6) % 7;

/**
 * Whole weeks ending on `end`, for the Day of week axis: every weekday column holds the same
 * weekday of each week side by side, the oldest week on the left.
 */
export function weekdayDays(end: string, daysInView: number): { weeks: number; days: Array<{ date: string; column: number; week: number }> } {
  const weeks = Math.max(1, Math.round(daysInView / 7));
  const total = weeks * 7;
  const days = Array.from({ length: total }, (_, i) => {
    const date = shiftYmd(end, i - (total - 1));
    return { date, column: weekdayIndex(date), week: Math.floor(i / 7) };
  });
  return { weeks, days };
}

/** Smallest of `steps` whose labels are at least `minPx` apart, else the largest. */
export const labelStep = (unitPx: number, minPx: number, steps: number[]) =>
  steps.find((s) => s * unitPx >= minPx) ?? steps[steps.length - 1];

const EMPTY: never[] = [];

/** Groups the records by day once, so drawing a day does not read through all of them. */
export function indexByDay(
  routine: RoutineRecord[],
  meals: MealRecord[],
  medicine: HealthRecord[],
  sleepSpans: SleepSpanRow[],
  activities: ActivityRecord[]
): (date: string) => Pick<DayInputs, 'routine' | 'meals' | 'medicine' | 'sleepSpans' | 'activities'> {
  const group = <T,>(list: T[], daysOf: (row: T) => string[]) => {
    const map = new Map<string, T[]>();
    for (const row of list) {
      for (const d of daysOf(row)) {
        const at = map.get(d);
        if (at) at.push(row);
        else map.set(d, [row]);
      }
    }
    return map;
  };
  const one = (d: string | null | undefined) => (d ? [d] : []);
  /** Every day a span touches. */
  const spanDays = (span: { start: number; end: number } | null) => {
    if (!span) return [];
    const last = ymd(new Date(span.end));
    const out: string[] = [];
    for (let d = ymd(new Date(span.start)); d <= last && out.length < 8; d = shiftYmd(d, 1)) out.push(d);
    return out;
  };
  const byRoutine = group(routine, (r) => one(getRoutineRecordDate(r)));
  const byMeal = group(meals, (m) => one(m.date));
  const byMedicine = group(medicine, (h) => one(h.date));
  const bySleep = group(sleepSpans, spanDays);
  const byActivity = group(activities, (a) => spanDays(activitySpan(a)));
  return (date) => ({
    routine: byRoutine.get(date) ?? EMPTY,
    meals: byMeal.get(date) ?? EMPTY,
    medicine: byMedicine.get(date) ?? EMPTY,
    sleepSpans: bySleep.get(date) ?? EMPTY,
    activities: byActivity.get(date) ?? EMPTY,
  });
}
