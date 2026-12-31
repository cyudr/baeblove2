import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord } from '../../../../types';
import { APP_CONFIG } from '../../../../appConfig';
import { careDayOf, getActiveDayTimes, weekdayPosition } from '../../../../lib/dayTimes';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { activitySpan } from '../../../../utils/activitySummary';
import { clusterFeedSessions, getRoutineCareDay } from '../../../../utils/careInterpreter';
import { groupContinuing } from '../../../../utils/sleepSummary';
import type { DayInputs, SleepSpanRow } from './dayRhythmData';
import { type LaneKind, isFeed, recordDay, shiftYmd } from './rhythmShared';

/** Layout of the Rhythms Align chart (AlignRhythm.tsx), with no screen parts. */

/** What the days are lined up by. */
export type AlignAxis = 'date' | 'day' | 'weekday';

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Short day names from the day the week starts on. */
export const weekdayNames = () => WEEKDAY_NAMES.map((_, i) => WEEKDAY_NAMES[(getActiveDayTimes().weekStart + i) % 7]);

/** 0 = the day the week starts on ... 6 = the last day of the week. */
export const weekdayIndex = (date: string) => weekdayPosition(new Date(`${date}T12:00`));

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

/** Kinds with a length, drawn as bars; the others are dots. */
export const BAR_KINDS: LaneKind[] = ['sleep', 'bath', 'activity', 'fussy'];

/**
 * The shown kinds from the bottom layer to the top one. `tapped` is the order they were switched on
 * in, so the latest is on top (owner, Dec 31 2026). Kinds not in it lie underneath, bars below dots.
 */
export function layerOrder(kinds: LaneKind[], tapped: LaneKind[]): LaneKind[] {
  const rest = kinds.filter((k) => !tapped.includes(k));
  return [
    ...rest.filter((k) => BAR_KINDS.includes(k)),
    ...rest.filter((k) => !BAR_KINDS.includes(k)),
    ...tapped.filter((k, i) => kinds.includes(k) && tapped.indexOf(k) === i),
  ];
}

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
    const last = careDayOf(span.end);
    const out: string[] = [];
    for (let d = careDayOf(span.start); d <= last && out.length < 8; d = shiftYmd(d, 1)) out.push(d);
    return out;
  };
  const byRoutine = group(routine, (r) => one(getRoutineCareDay(r)));
  const byMeal = group(meals, (m) => one(recordDay(m)));
  const byMedicine = group(medicine, (h) => one(recordDay(h)));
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
 * the daily breakpoint, in order of time. Milk logs within the merge gap are one feed, as everywhere in the
 * app, so a top-up keeps its feed's number; a sleep moved to another place keeps its number too.
 */
export function sequenceNumbers(
  items: Array<{ key: string; lane: string; x1: number }>,
  dayRoutine: RoutineRecord[],
  daySleeps: Array<{ id: string; start: number; end: number }> = []
): Map<string, number> {
  const sleepOf = new Map<string, number>();
  groupContinuing(daySleeps, (s) => s).forEach((g, i) => g.parts.forEach((s) => sleepOf.set(s.id, i + 1)));
  const feedOf = new Map<string, number>();
  const sessions = clusterFeedSessions(dayRoutine.filter(isFeed));
  [...sessions]
    .sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0))
    .forEach((s, i) => s.recordIds.forEach((id) => feedOf.set(String(id), i + 1)));
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const item of [...items].sort((a, b) => a.x1 - b.x1)) {
    const id = item.key.slice(item.key.indexOf(':') + 1);
    const known = item.lane === 'milk' ? feedOf.get(id) : item.lane === 'sleep' ? sleepOf.get(id) : undefined;
    const n = known ?? (seen.get(item.lane) ?? 0) + 1;
    seen.set(item.lane, n);
    out.set(item.key, n);
  }
  return out;
}

/**
 * Bands joining the marks with the same number from day to day (feed 1 to feed 1, feed 2 to feed 2).
 * `days` run from left to right. A band covers each day's marks of that number from the first to the
 * last, is never thinner than `minHeight`, and stops at a day without that number.
 */
export function sequenceBands(
  days: Array<Array<{ n: number; cx: number; y1: number; y2: number }>>,
  minHeight: number
): Array<{ key: string; n: number; path: string }> {
  type Stop = { x: number; top: number; bottom: number };
  const open = new Map<number, { from: number; stops: Stop[] }>();
  const out: Array<{ key: string; n: number; path: string }> = [];
  const edge = (stops: Stop[], at: 'top' | 'bottom') =>
    stops
      .slice(1)
      .map((s, i) => {
        const mid = (stops[i].x + s.x) / 2;
        return `C${mid} ${stops[i][at]} ${mid} ${s[at]} ${s.x} ${s[at]}`;
      })
      .join('');
  const close = (n: number) => {
    const band = open.get(n);
    open.delete(n);
    if (!band || band.stops.length < 2) return;
    const back = [...band.stops].reverse();
    const start = band.stops[0];
    out.push({ key: `${n}:${band.from}`, n, path: `M${start.x} ${start.top}${edge(band.stops, 'top')}L${back[0].x} ${back[0].bottom}${edge(back, 'bottom')}Z` });
  };
  days.forEach((marks, i) => {
    const today = new Map<number, Stop>();
    for (const m of marks) {
      const s = today.get(m.n);
      today.set(m.n, { x: m.cx, top: Math.min(m.y1, s?.top ?? m.y1), bottom: Math.max(m.y2, s?.bottom ?? m.y2) });
    }
    for (const n of [...open.keys()]) if (!today.has(n)) close(n);
    for (const [n, s] of today) {
      const more = Math.max(0, minHeight - (s.bottom - s.top)) / 2;
      const stop = { x: s.x, top: s.top - more, bottom: s.bottom + more };
      const band = open.get(n);
      if (band) band.stops.push(stop);
      else open.set(n, { from: i, stops: [stop] });
    }
  });
  for (const n of [...open.keys()]) close(n);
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

/** The colour a kind has on this chart; for milk, that of its lining. */
export const alignColour = (kind: LaneKind): string =>
  kind === 'milk' ? APP_CONFIG.charts.alignRhythm.milk.line : kind === 'meal' ? APP_CONFIG.charts.alignRhythm.mealColour : DATA_KINDS[kind].chart;

/** The kind's own colour for the nth of the day: light for the 1st, darker for each later one. */
export function sequenceColour(kind: LaneKind, n: number): string {
  const { sequenceSteps, sequenceTint, milk } = APP_CONFIG.charts.alignRhythm;
  const tint = kind === 'milk' ? milk.tint : sequenceTint;
  const steps = sequenceSteps[kind];
  const t = Math.min(1, Math.max(0, (n - 1) / (steps - 1)));
  return shade(alignColour(kind), tint.first - t * (tint.first + tint.last));
}

/**
 * Outline of a mark, one shape per kind, so kinds stay apart where their colours are close or
 * unseen (owner, Dec 31 2026). Null = drawn as a rounded rectangle: milk is a dot (a pill when the
 * feed took time), sleep a plain bar and bath a hollow one.
 */
export function markPath(kind: LaneKind, cx: number, halfW: number, y1: number, y2: number): string | null {
  const cy = (y1 + y2) / 2;
  const hh = (y2 - y1) / 2;
  const poly = (pts: Array<[number, number]>) => `M${pts.map(([dx, dy]) => `${cx + dx} ${cy + dy}`).join('L')}Z`;
  if (kind === 'diaper') {
    const r = halfW * 1.3;
    return poly([[0, -r], [r, 0], [0, r], [-r, 0]]);
  }
  if (kind === 'meal') return poly([[-halfW, -halfW], [halfW, -halfW], [halfW, halfW], [-halfW, halfW]]);
  if (kind === 'medicine') {
    const r = halfW * 1.25;
    const a = r * 0.36;
    return poly([[-a, -r], [a, -r], [a, -a], [r, -a], [r, a], [a, a], [a, r], [-a, r], [-a, a], [-r, a], [-r, -a], [-a, -a]]);
  }
  if (kind === 'activity') return poly([[0, -hh], [halfW, hh], [-halfW, hh]]);
  if (kind === 'fussy') return poly([[-halfW, -hh], [halfW, -hh], [halfW * 0.25, 0], [halfW, hh], [-halfW, hh], [-halfW * 0.25, 0]]);
  return null;
}
