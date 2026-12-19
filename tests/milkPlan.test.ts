import { describe, expect, it } from 'vitest';
import { applyMilkPlanEdits, planTimeMs } from '../src/utils/milkPlan';

const day = '2026-12-19';
const at = (hhmm: string) => planTimeMs(day, hhmm) as number;
const suggested = [
  { atMs: at('12:00'), volumeMl: 100 },
  { atMs: at('15:00'), volumeMl: 100 },
  { atMs: at('18:00'), volumeMl: 100 },
];
const opts = { replaceWithinMin: 90 };

describe('applyMilkPlanEdits', () => {
  it('keeps the suggestion when nothing was changed', () => {
    const out = applyMilkPlanEdits(suggested, [], day, 300, opts);
    expect(out.map((s) => s.volumeMl)).toEqual([100, 100, 100]);
    expect(out.every((s) => !s.edited)).toBe(true);
  });

  it('replaces the nearby suggested feed and shares the rest', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:30', ml: 140 }], day, 300, opts);
    expect(out.map((s) => [s.atMs, s.volumeMl, s.edited])).toEqual([
      [at('12:00'), 80, false],
      [at('15:30'), 140, true],
      [at('18:00'), 80, false],
    ]);
  });

  it('a skipped feed (0 mL) is hidden and the others take its share', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 0 }], day, 300, opts);
    expect(out.map((s) => s.volumeMl)).toEqual([150, 150]);
  });

  it('never gives a suggested feed more than the per-feed maximum', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 0 }], day, 300, { ...opts, maxPerFeedMl: 120 });
    expect(out.map((s) => s.volumeMl)).toEqual([120, 120]);
  });

  it('rounds suggested amounts to the given step', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 97 }], day, 300, { ...opts, roundTo: 5 });
    expect(out.map((s) => s.volumeMl)).toEqual([100, 97, 100]);
  });

  it('ignores a change with a bad time', () => {
    expect(planTimeMs(day, '25:00')).toBeNull();
    const out = applyMilkPlanEdits(suggested, [{ time: 'xx', ml: 50 }], day, 300, opts);
    expect(out).toHaveLength(3);
  });
});
