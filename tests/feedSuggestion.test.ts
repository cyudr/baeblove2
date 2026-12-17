import { describe, expect, it } from 'vitest';
import type { RoutineRecord } from '../src/types';
import { computeNextFeedRecommendation, interpretRoutineTable } from '../src/utils/careInterpreter';

let nextId = 1;
const feed = (date: string, time: string, ml: number, durationMin = 0): RoutineRecord => ({
  id: nextId++,
  created_at: `${date}T${time}:00`,
  profile_id: 'p',
  date,
  time,
  emb_mL: ml > 0 ? ml : null,
  formula_mL: null,
  diaper: null,
  'diaper load': null,
  stool: null,
  name: null,
  remark: null,
  feed_duration_min: durationMin > 0 ? durationMin : null,
  feeding_method: durationMin > 0 && ml <= 0 ? 'latch' : 'bottle',
});

const day = '2026-03-10';
const at = (time: string) => new Date(`${day}T${time}:00`);
const steadyHistory = () => {
  const recs: RoutineRecord[] = [];
  for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
    for (const t of ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']) recs.push(feed(d, t, 120));
  }
  return recs;
};

describe('next feed suggestion (src/utils/careInterpreter.ts)', () => {
  it('caps the weight-based daily milk target', () => {
    const r = interpretRoutineTable([], 12, { minMlPerKg: 150, maxMlPerKg: 200, feedsPerDay: 5, targetRangePct: 50 });
    expect(r.estimatedTargetMl).toBe(950);
    expect(r.targetMaxMl).toBe(950);
  });

  it('does not bring the next feed forward on a day with a breastfeed', () => {
    const base = steadyHistory();
    const morning = ['00:00', '03:00', '06:00'].map((t) => feed(day, t, 120));
    const bottleOnly = [...base, ...morning, feed(day, '09:00', 120), feed(day, '12:00', 120)];
    const mixed = [...base, ...morning, feed(day, '09:00', 0, 15), feed(day, '12:00', 0, 15)];
    const ctxBottle = { dailyTargetMl: 960, todayTotalMl: 600 };
    const ctxMixed = { dailyTargetMl: 960, todayTotalMl: 360 };
    const b = computeNextFeedRecommendation(bottleOnly, 120, 8, at('12:30'), ctxBottle)!;
    const m = computeNextFeedRecommendation(mixed, 120, 8, at('12:30'), ctxMixed)!;
    expect(m.dailyGapMl).toBeNull();
    expect(m.intervalMin).toBeGreaterThanOrEqual(b.intervalMin);
    expect(m.intervalMin).toBe(m.baselineIntervalMin);
  });

  it('ignores the size of a small top-up after a breastfeed', () => {
    const morning = ['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 0, 15));
    const recs = [...steadyHistory(), ...morning, feed(day, '12:00', 0, 15), feed(day, '12:10', 30)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('12:30'), { dailyTargetMl: 960, todayTotalMl: 30 })!;
    expect(r.intervalMin).toBe(r.baselineIntervalMin);
  });

  it('never brings a night feed forward to catch up on the day total', () => {
    const recs = [...steadyHistory(), feed(day, '22:30', 120)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('22:40'), { dailyTargetMl: 960, todayTotalMl: 120 })!;
    expect(r.intervalMin).toBeGreaterThanOrEqual(r.baselineIntervalMin);
  });
});

const ymdOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const defaults = { minMlPerKg: 150, maxMlPerKg: 200, feedsPerDay: 6, targetRangePct: 50 };

describe('feed amount by age and by the baby (src/utils/careInterpreter.ts)', () => {
  it('uses 8 feeds a day in the first month while the setting is at its default', () => {
    const r = interpretRoutineTable([], 3.5, defaults, ymdOffset(-14));
    expect(r.feedsPerDay).toBe(8);
    expect(r.feedsPerDaySource).toBe('age');
  });

  it('keeps a feed count set by hand', () => {
    const r = interpretRoutineTable([], 3.5, { ...defaults, feedsPerDay: 10 }, ymdOffset(-14));
    expect(r.feedsPerDay).toBe(10);
    expect(r.feedsPerDaySource).toBe('setting');
  });

  it('switches to a flat toddler milk range from 12 months', () => {
    const r = interpretRoutineTable([], 10, defaults, ymdOffset(-430));
    expect(r.dailyTargetSource).toBe('toddler');
    expect(r.estimatedTargetMl).toBe(425);
    expect(r.feedsPerDay).toBe(3);
  });

  it("follows the baby's own recent feeds, kept inside the per-feed range", () => {
    const recs: RoutineRecord[] = [];
    for (const off of [-3, -2, -1]) {
      for (const t of ['02:00', '06:00', '10:00', '14:00']) recs.push(feed(ymdOffset(off), t, 115));
    }
    const r = interpretRoutineTable(recs, 5, defaults, ymdOffset(-60));
    expect(r.feedsPerDay).toBe(7);
    expect(r.targetFeedMl).toBe(125);
    expect(r.recommendedFeedSource).toBe('own');
    expect(r.recommendedFeedMl).toBe(115);

    const tiny = recs.map((x) => ({ ...x, emb_mL: 40 }));
    const t = interpretRoutineTable(tiny, 5, defaults, ymdOffset(-60));
    expect(t.recommendedFeedMl).toBe(t.perFeedMinMl);
  });
});
