import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord } from '../../../../types';
import { APP_CONFIG } from '../../../../appConfig';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { activitySpan } from '../../../../utils/activitySummary';
import { clusterFeedSessions, getRoutineRecordDate } from '../../../../utils/careInterpreter';
import type { DayInputs, SleepSpanRow } from './dayRhythmData';
import { type LaneKind, isFeed, shiftYmd, ymd } from './rhythmShared';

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

/**
 * Which one of its day each mark is (1 = first), by item key. Every kind is counted by itself from
 * midnight, in order of time. Milk logs within the merge gap are one feed, as everywhere in the
 * app, so a top-up keeps its feed's number.
 */
export function sequenceNumbers(items: Array<{ key: string; lane: string; x1: number }>, dayRoutine: RoutineRecord[]): Map<string, number> {
  const feedOf = new Map<string, number>();
  const sessions = clusterFeedSessions(dayRoutine.filter(isFeed));
  [...sessions]
    .sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0))
    .forEach((s, i) => s.recordIds.forEach((id) => feedOf.set(String(id), i + 1)));
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const item of [...items].sort((a, b) => a.x1 - b.x1)) {
    const feed = item.lane === 'milk' ? feedOf.get(item.key.slice(item.key.indexOf(':') + 1)) : undefined;
    const n = feed ?? (seen.get(item.lane) ?? 0) + 1;
    seen.set(item.lane, n);
    out.set(item.key, n);
  }
  return out;
}

/** `hex` mixed with white (share above 0) or black (below 0). */
const shade = (hex: string, share: number) => {
  const to = share > 0 ? 255 : 0;
  const part = (at: number) => {
    const v = parseInt(hex.slice(at, at + 2), 16);
    return Math.round(v + (to - v) * Math.abs(share))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(1)}${part(3)}${part(5)}`;
};

/** The kind's own colour for the nth of the day: light for the 1st, darker for each later one. */
export function sequenceColour(kind: LaneKind, n: number): string {
  const { sequenceSteps, sequenceTint } = APP_CONFIG.charts.alignRhythm;
  const steps = sequenceSteps[kind];
  const t = Math.min(1, Math.max(0, (n - 1) / (steps - 1)));
  return shade(DATA_KINDS[kind].chart, sequenceTint.first - t * (sequenceTint.first + sequenceTint.last));
}
