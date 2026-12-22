import type { MealRecord, RoutineRecord } from '../types';
import { parseRoutineRecordLocalTimestamp } from './care/routineBuckets';
import { roundMl } from './mlAmount';

/** Something logged at a moment, with its amounts (for milk: EBM and formula). */
export interface TimedAmount {
  ts: number;
  parts: number[];
}

/**
 * Moving total (owner, Dec 22 2026): at any moment, what was logged in the window before it
 * (24 hours), whatever the calendar date. It rises when something is logged and falls when that
 * becomes older than the window.
 */
export interface MovingTotal {
  /** First moment with a whole window of records behind it (null: nothing logged). */
  startMs: number | null;
  /** Moments the total changes, oldest first, with the total from then on. */
  steps: { at: number; total: number }[];
  /** The amounts and their total in the window ending at `t`. */
  at: (t: number) => { parts: number[]; total: number };
  /** Average of the moving total between two moments. */
  mean: (from: number, to: number) => number;
}

/** Milk feeds with an amount: EBM and formula in mL. */
export const milkAmounts = (records: RoutineRecord[]): TimedAmount[] =>
  records.flatMap((r) => {
    const parts = [Math.max(0, r.emb_mL ?? 0), Math.max(0, r.formula_mL ?? 0)];
    const ts = parts[0] + parts[1] > 0 ? parseRoutineRecordLocalTimestamp(r) : null;
    return ts === null ? [] : [{ ts, parts }];
  });

/** When a meal was eaten; a meal without a time uses the clock time it was logged at. */
export function mealMs(m: MealRecord): number | null {
  if (!m.date) return null;
  const logged = m.created_at ? new Date(m.created_at) : null;
  const time = m.time
    ? m.time.slice(0, 5)
    : logged && Number.isFinite(logged.getTime())
      ? `${String(logged.getHours()).padStart(2, '0')}:${String(logged.getMinutes()).padStart(2, '0')}`
      : null;
  const ms = time ? new Date(`${m.date}T${time}`).getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/** Meals, one each: their amounts are words ("Half portion"), which cannot be added up. */
export const mealAmounts = (meals: MealRecord[]): TimedAmount[] =>
  meals.flatMap((m) => {
    const ts = mealMs(m);
    return ts === null ? [] : [{ ts, parts: [1] }];
  });

export function buildMovingTotal(amounts: TimedAmount[], windowMs: number, nowMs: number): MovingTotal {
  const items = amounts.filter((a) => a.ts <= nowMs).sort((a, b) => a.ts - b.ts);

  // Running sums, so any window is one subtraction.
  const sums = [(items[0]?.parts ?? []).map(() => 0)];
  for (const item of items) sums.push(sums[sums.length - 1].map((sum, i) => sum + item.parts[i]));
  const at = (t: number) => {
    const to = sums[countUpTo(items, (f) => f.ts, t)];
    const from = sums[countUpTo(items, (f) => f.ts, t - windowMs)];
    const parts = to.map((sum, i) => roundMl(sum - from[i]));
    return { parts, total: roundMl(parts.reduce((a, b) => a + b, 0)) };
  };

  const moments = new Set<number>();
  for (const f of items) {
    moments.add(f.ts);
    if (f.ts + windowMs <= nowMs) moments.add(f.ts + windowMs);
  }
  const steps = Array.from(moments)
    .sort((a, b) => a - b)
    .map((m) => ({ at: m, total: at(m).total }));

  const mean = stepMean(steps);
  return {
    startMs: items.length > 0 ? items[0].ts + windowMs : null,
    steps,
    at,
    mean: (from, to) => (to > from ? mean(from, to) : at(to).total),
  };
}

/** Averages of a value that only changes at its steps (from the running area under them). */
function stepMean(steps: MovingTotal['steps']): (from: number, to: number) => number {
  const area = [0];
  for (let i = 1; i < steps.length; i++) {
    area.push(area[i - 1] + steps[i - 1].total * (steps[i].at - steps[i - 1].at));
  }
  const areaTo = (t: number) => {
    const i = countUpTo(steps, (s) => s.at, t) - 1;
    return i < 0 ? 0 : area[i] + steps[i].total * (t - steps[i].at);
  };
  return (from, to) => roundMl((areaTo(to) - areaTo(from)) / (to - from));
}

/** A stool that empties part of what was taken in before it (0 to 1). */
export interface Emptying {
  ts: number;
  share: number;
}

/**
 * Estimated fullness (owner, Dec 22 2026): the intake of the last 24 hours that has not been passed
 * yet. Every stool takes its share off all intake before it, so the value equals the moving total
 * after a whole window without stool and drops at each stool, more for a bigger load. A guess from
 * the logs, in the unit of the intake; it is not a measurement.
 */
export function buildFullness(
  amounts: TimedAmount[],
  emptyings: Emptying[],
  windowMs: number,
  nowMs: number
): Pick<MovingTotal, 'mean'> & { at: (t: number) => number } {
  const items = amounts
    .filter((a) => a.ts <= nowMs)
    .map((a) => ({ ts: a.ts, total: a.parts.reduce((sum, part) => sum + part, 0) }))
    .sort((a, b) => a.ts - b.ts);
  const stools = emptyings.filter((e) => e.ts <= nowMs).sort((a, b) => a.ts - b.ts);
  const at = (t: number) => {
    // Newest first, so the stools after each feed build up along the way.
    let left = 1;
    let stool = countUpTo(stools, (s) => s.ts, t) - 1;
    let sum = 0;
    for (let i = countUpTo(items, (f) => f.ts, t) - 1; i >= 0 && items[i].ts > t - windowMs; i--) {
      while (stool >= 0 && stools[stool].ts >= items[i].ts) left *= 1 - stools[stool--].share;
      sum += items[i].total * left;
    }
    return roundMl(sum);
  };
  const moments = new Set<number>(stools.map((s) => s.ts));
  for (const f of items) {
    moments.add(f.ts);
    if (f.ts + windowMs <= nowMs) moments.add(f.ts + windowMs);
  }
  const steps = Array.from(moments)
    .sort((a, b) => a - b)
    .map((m) => ({ at: m, total: at(m) }));
  const mean = stepMean(steps);
  return { at, mean: (from, to) => (to > from ? mean(from, to) : at(to)) };
}

/**
 * Axis labels that fit these values closely: at most five round numbers, evenly spaced, at least
 * `minStep` apart. Never below zero; one value alone gets a step above and below it. With
 * `intervals` the axis has exactly that many steps, to share the grid lines of another axis.
 */
export function fitAxis(values: number[], minStep: number, intervals?: number): number[] {
  const lowest = values.length > 0 ? Math.min(...values) : 0;
  const highest = values.length > 0 ? Math.max(...values) : minStep * 4;
  for (let scale = 1; ; scale *= 10) {
    for (const step of [minStep * scale, minStep * scale * 2, minStep * scale * 4, minStep * scale * 6]) {
      let from = Math.floor(lowest / step) * step;
      if (intervals !== undefined) {
        if (from + intervals * step < highest) continue;
        return Array.from({ length: intervals + 1 }, (_, i) => from + i * step);
      }
      let to = Math.ceil(highest / step) * step;
      if (from === to) {
        from = Math.max(0, from - step);
        to += step;
      }
      const count = Math.round((to - from) / step);
      if (count <= 4) return Array.from({ length: count + 1 }, (_, i) => from + i * step);
    }
  }
}

/** How many items of a list sorted by `key` are at or before `t`. */
function countUpTo<T>(list: T[], key: (item: T) => number, t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(list[mid]) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
