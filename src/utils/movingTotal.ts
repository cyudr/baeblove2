import type { MealRecord, RoutineRecord } from '../types';
import { parseRoutineRecordLocalTimestamp } from './care/routineBuckets';
import { roundMl } from './mlAmount';

/** Something logged at a moment, with its amounts (for milk: EBM and formula). */
export interface TimedAmount {
  ts: number;
  /** When it ended: the amounts are spread evenly from `ts` to here. Without it they count at `ts`. */
  endTs?: number;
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
  /**
   * Moments the total jumps or starts to change at another pace, oldest first, with the total just
   * before and from then on. Between two of them it moves in a straight line.
   */
  steps: { at: number; before: number; total: number }[];
  /** The amounts and their total in the window ending at `t`. */
  at: (t: number) => { parts: number[]; total: number };
  /** Average of the moving total between two moments. */
  mean: (from: number, to: number) => number;
}

/**
 * Milk feeds with an amount: EBM and formula in mL, spread over the feed's duration when it has
 * one (owner, Dec 29 2026). The duration never adds milk by itself.
 */
export const milkAmounts = (records: RoutineRecord[]): TimedAmount[] =>
  records.flatMap((r) => {
    const parts = [Math.max(0, r.emb_mL ?? 0), Math.max(0, r.formula_mL ?? 0)];
    const ts = parts[0] + parts[1] > 0 ? parseRoutineRecordLocalTimestamp(r) : null;
    return ts === null ? [] : [{ ts, endTs: ts + feedMinutes(r) * MINUTE_MS, parts }];
  });

const MINUTE_MS = 60_000;
const feedMinutes = (r: RoutineRecord) => Math.max(0, r.feed_duration_min ?? 0);

/** Time spent feeding, in minutes, for every feed with a duration. Feeds that overlap count once. */
export function feedingTimes(records: RoutineRecord[]): TimedAmount[] {
  const spans = records
    .flatMap((r) => {
      const ts = feedMinutes(r) > 0 ? parseRoutineRecordLocalTimestamp(r) : null;
      return ts === null ? [] : [{ ts, endTs: ts + feedMinutes(r) * MINUTE_MS }];
    })
    .sort((a, b) => a.ts - b.ts);
  const merged: { ts: number; endTs: number }[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span.ts <= last.endTs) last.endTs = Math.max(last.endTs, span.endTs);
    else merged.push(span);
  }
  return merged.map((span) => ({ ...span, parts: [(span.endTs - span.ts) / MINUTE_MS] }));
}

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
  const width = items[0]?.parts.length ?? 0;
  const zeros = (): number[] => new Array(width).fill(0);

  // Everything logged so far, as a line per part: it jumps at `jump` and climbs by `pace` per ms.
  // Any window is then one subtraction.
  const changes = new Map<number, { jump: number[]; pace: number[] }>();
  const changeAt = (t: number) => {
    const change = changes.get(t) ?? { jump: zeros(), pace: zeros() };
    changes.set(t, change);
    return change;
  };
  for (const item of items) {
    // A feed saved with an end later than now still counts in full.
    const end = Math.min(item.endTs ?? item.ts, nowMs);
    item.parts.forEach((part, i) => {
      if (end <= item.ts) {
        changeAt(item.ts).jump[i] += part;
      } else {
        const pace = part / (end - item.ts);
        changeAt(item.ts).pace[i] += pace;
        changeAt(end).pace[i] -= pace;
      }
    });
  }
  const knots: { at: number; before: number[]; sum: number[]; pace: number[] }[] = [];
  for (const [t, { jump, pace }] of Array.from(changes).sort((a, b) => a[0] - b[0])) {
    const last = knots[knots.length - 1];
    const before = last ? last.sum.map((sum, i) => sum + last.pace[i] * (t - last.at)) : zeros();
    knots.push({
      at: t,
      before,
      sum: before.map((sum, i) => sum + jump[i]),
      pace: pace.map((p, i) => p + (last?.pace[i] ?? 0)),
    });
  }
  /** Logged up to `t`; `justBefore` leaves out what was logged at `t` itself. */
  const loggedBy = (t: number, justBefore = false) => {
    const knot = knots[countUpTo(knots, (k) => k.at, t) - 1];
    if (!knot) return zeros();
    if (justBefore && knot.at === t) return knot.before;
    return knot.sum.map((sum, i) => sum + knot.pace[i] * (t - knot.at));
  };
  const windowEnding = (t: number, justBefore = false) => {
    const from = loggedBy(t - windowMs, justBefore);
    const parts = loggedBy(t, justBefore).map((sum, i) => Math.max(0, roundMl(sum - from[i])));
    return { parts, total: roundMl(parts.reduce((a, b) => a + b, 0)) };
  };
  const at = (t: number) => windowEnding(t);

  const moments = new Set<number>();
  for (const { at: t } of knots) {
    moments.add(t);
    if (t + windowMs <= nowMs) moments.add(t + windowMs);
  }
  const steps = Array.from(moments)
    .sort((a, b) => a - b)
    .map((m) => ({ at: m, before: windowEnding(m, true).total, total: at(m).total }));

  // Area under the line up to each step, for averages.
  const area = [0];
  for (let i = 1; i < steps.length; i++) {
    area.push(area[i - 1] + ((steps[i - 1].total + steps[i].before) / 2) * (steps[i].at - steps[i - 1].at));
  }
  const areaTo = (t: number) => {
    const i = countUpTo(steps, (s) => s.at, t) - 1;
    return i < 0 ? 0 : area[i] + ((steps[i].total + at(t).total) / 2) * (t - steps[i].at);
  };

  return {
    startMs: items.length > 0 ? items[0].ts + windowMs : null,
    steps,
    at,
    mean: (from, to) => (to > from ? roundMl((areaTo(to) - areaTo(from)) / (to - from)) : at(to).total),
  };
}

/**
 * Axis labels that fit these values closely: at most five round numbers, evenly spaced, at least
 * `minStep` apart. Never below zero; one value alone gets a step above and below it.
 */
export function fitAxis(values: number[], minStep: number): number[] {
  const lowest = values.length > 0 ? Math.min(...values) : 0;
  const highest = values.length > 0 ? Math.max(...values) : minStep * 4;
  for (let scale = 1; ; scale *= 10) {
    for (const step of [minStep * scale, minStep * scale * 2, minStep * scale * 4, minStep * scale * 6]) {
      let from = Math.floor(lowest / step) * step;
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
