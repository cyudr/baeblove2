import type { RoutineRecord } from '../types';
import { parseRoutineRecordLocalTimestamp } from './care/routineBuckets';
import { roundMl } from './mlAmount';

/**
 * Moving milk total (owner, Dec 22 2026): at any moment, the millilitres of the feeds in the
 * window before it (24 hours), whatever the calendar date. It rises when a feed is logged and
 * falls when that feed becomes older than the window. Feeds without an amount add nothing.
 */
export interface MovingMilk {
  /** First moment with a whole window of records behind it (null: no feeds with an amount). */
  startMs: number | null;
  /** Moments the total changes, oldest first, with the total from then on. */
  steps: { at: number; ml: number }[];
  /** EBM and formula given in the window ending at `t`. */
  at: (t: number) => { ebmMl: number; formulaMl: number; totalMl: number };
  /** Average of the moving total between two moments. */
  mean: (from: number, to: number) => number;
}

export function buildMovingMilk(records: RoutineRecord[], windowMs: number, nowMs: number): MovingMilk {
  const feeds: { ts: number; ebm: number; formula: number }[] = [];
  for (const r of records) {
    const ebm = Math.max(0, r.emb_mL ?? 0);
    const formula = Math.max(0, r.formula_mL ?? 0);
    if (ebm + formula <= 0) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts !== null && ts <= nowMs) feeds.push({ ts, ebm, formula });
  }
  feeds.sort((a, b) => a.ts - b.ts);

  // Running sums, so any window is one subtraction.
  const ebmSum = [0];
  const formulaSum = [0];
  for (const f of feeds) {
    ebmSum.push(ebmSum[ebmSum.length - 1] + f.ebm);
    formulaSum.push(formulaSum[formulaSum.length - 1] + f.formula);
  }
  const at = (t: number) => {
    const to = countUpTo(feeds, (f) => f.ts, t);
    const from = countUpTo(feeds, (f) => f.ts, t - windowMs);
    const ebmMl = roundMl(ebmSum[to] - ebmSum[from]);
    const formulaMl = roundMl(formulaSum[to] - formulaSum[from]);
    return { ebmMl, formulaMl, totalMl: roundMl(ebmMl + formulaMl) };
  };

  const moments = new Set<number>();
  for (const f of feeds) {
    moments.add(f.ts);
    if (f.ts + windowMs <= nowMs) moments.add(f.ts + windowMs);
  }
  const steps = Array.from(moments)
    .sort((a, b) => a - b)
    .map((m) => ({ at: m, ml: at(m).totalMl }));

  // Area under the steps up to each step, for averages.
  const area = [0];
  for (let i = 1; i < steps.length; i++) {
    area.push(area[i - 1] + steps[i - 1].ml * (steps[i].at - steps[i - 1].at));
  }
  const areaTo = (t: number) => {
    const i = countUpTo(steps, (s) => s.at, t) - 1;
    return i < 0 ? 0 : area[i] + steps[i].ml * (t - steps[i].at);
  };

  return {
    startMs: feeds.length > 0 ? feeds[0].ts + windowMs : null,
    steps,
    at,
    mean: (from, to) => (to > from ? roundMl((areaTo(to) - areaTo(from)) / (to - from)) : at(to).totalMl),
  };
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
