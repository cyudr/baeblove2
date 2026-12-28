import { describe, expect, it } from 'vitest';
import type { RoutineRecord } from '../src/types';
import { buildFeedSizeNote, perFeedTargetFor, parseFeedSizeNote, sanitizeFeedSizeLimits } from '../src/utils/feedSizeLimits';
import { blendFeedAmount, computeNextFeedRecommendation, computeOutputSignal, interpretRoutineTable, nightRangeStatus } from '../src/utils/careInterpreter';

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
  it('makes up part of a short yesterday and a short last 24 hours', () => {
    const range = { perFeedMinMl: 90, perFeedMaxMl: 160 };
    const ok = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 120))];
    const shortYesterday = ok.map((x) => (x.date === '2026-03-09' ? { ...x, emb_mL: 90 } : x));
    const a = computeNextFeedRecommendation(ok, 120, 8, at('09:10'), { dailyTargetMl: 960, ...range })!;
    const b = computeNextFeedRecommendation(shortYesterday, 120, 8, at('09:10'), { dailyTargetMl: 960, ...range })!;
    expect(a.yesterdayDiffMl).toBe(0);
    expect(b.yesterdayDiffMl).toBe(-240);
    expect(b.rolling24Ml!).toBeLessThan(a.rolling24Ml!);
    expect(b.recommendedMl!).toBeGreaterThan(a.recommendedMl!);
  });

  it('suggests a bigger next feed when the day is behind or the last feed was small', () => {
    const range = { perFeedMinMl: 90, perFeedMaxMl: 150 };
    const onTrack = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 120))];
    const behind = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 80))];
    const a = computeNextFeedRecommendation(onTrack, 120, 8, at('09:10'), { dailyTargetMl: 960, ...range })!;
    const b = computeNextFeedRecommendation(behind, 120, 8, at('09:10'), { dailyTargetMl: 960, ...range })!;
    expect(a.recommendedMl).toBe(120);
    expect(b.recommendedMl!).toBeGreaterThan(a.recommendedMl!);
    expect(b.recommendedMl!).toBeLessThanOrEqual(150);
  });

  it('keeps the weight-based daily milk range inside 700–1200 mL', () => {
    const r = interpretRoutineTable([], 12, { minMlPerKg: 150, maxMlPerKg: 200, feedsPerDay: 5, targetRangePct: 50 });
    // 12 kg × 150–200 = 1800–2400, so min, target and max are all held at 1200.
    expect(r.targetMaxMl).toBe(1200);
    expect(r.targetMinMl).toBe(1200);
    expect(r.estimatedTargetMl).toBe(1200);
    expect(r.dailyTargetCapped).toBe(true);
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
    // Over the last 24 hours 6 of 8 feeds were bottles: the bottle share of 960 mL is 720 mL, all drunk.
    expect(m.dailyGapMl).toBe(0);
    expect(m.intervalMin).toBeGreaterThanOrEqual(b.intervalMin);
    expect(m.intervalMin).toBe(m.baselineIntervalMin);
  });

  it('ignores the size of a small top-up after a breastfeed', () => {
    const morning = ['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 0, 15));
    const recs = [...steadyHistory(), ...morning, feed(day, '12:00', 0, 15), feed(day, '12:10', 30)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('12:30'), { dailyTargetMl: 960, todayTotalMl: 30 })!;
    expect(r.intervalMin).toBe(r.baselineIntervalMin);
  });

  it('compares the last 24 hours, not the hours since midnight', () => {
    // 00:30 today: only one feed since midnight, but the last 24 hours are on target.
    const recs = [...steadyHistory(), feed(day, '00:30', 120)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('00:40'), { dailyTargetMl: 960 })!;
    expect(r.dailyGapMl).toBeLessThanOrEqual(0);
    expect(r.intervalMin).toBeGreaterThanOrEqual(r.baselineIntervalMin);
  });

  it('brings the next feed a little earlier when the last 24 hours are behind', () => {
    const recs = [...steadyHistory().map((x) => ({ ...x, emb_mL: 60 })), feed(day, '09:00', 60)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('09:10'), { dailyTargetMl: 960 })!;
    expect(r.dailyGapMl).toBeGreaterThan(0);
    expect(r.intervalMin).toBeLessThan(r.baselineIntervalMin);
  });

  it('never suggests more than 4 hours between feeds in the first weeks', () => {
    const recs: RoutineRecord[] = [];
    for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
      for (const t of ['00:00', '05:00', '10:00', '15:00', '20:00']) recs.push(feed(d, t, 120));
    }
    const young = computeNextFeedRecommendation(recs, 120, 5, at('01:00'), { ageDays: 10 })!;
    const older = computeNextFeedRecommendation(recs, 120, 5, at('01:00'), { ageDays: 90 })!;
    expect(young.intervalMin).toBeLessThanOrEqual(240);
    expect(older.intervalMin).toBeGreaterThan(240);
  });

  it('never brings a night feed forward to catch up on the day total', () => {
    const recs = [...steadyHistory(), feed(day, '22:30', 120)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('22:40'), { dailyTargetMl: 960, todayTotalMl: 120 })!;
    expect(r.intervalMin).toBeGreaterThanOrEqual(r.baselineIntervalMin);
  });
});

describe('night range (nextFeedPrediction.nightRange)', () => {
  // Full feeds at 23:30, then a first morning feed that comes 4.5 to 7 hours later.
  const nights = (mornings: string[]) =>
    mornings.flatMap((m, i) => {
      const d = `2026-03-${String(4 + i).padStart(2, '0')}`;
      return [feed(d, m, 160), ...['10:00', '13:00', '16:00', '20:00', '23:30'].map((t) => feed(d, t, 160))];
    });
  const varied = nights(['06:30', '04:00', '06:15', '04:15', '06:30', '05:00']);
  const run = (recs: RoutineRecord[], now: Date) => computeNextFeedRecommendation(recs, 160, 7, now, { dailyTargetMl: 960, ageDays: 55 })!;

  it('gives a range after a late feed when night gaps vary, and is due only after it ends', () => {
    const r = run(varied, new Date('2026-03-09T23:59:00'));
    expect(r.nightRange).not.toBeNull();
    expect(r.nightRange!.toMs).toBeGreaterThan(r.recommendedTimestampMs);
    expect(['06:00', '06:15', '06:30']).toContain(r.nightRange!.toTime);
    const inside = run(varied, new Date(r.recommendedTimestampMs + 20 * 60_000));
    expect(inside.isDue).toBe(false);
    expect(nightRangeStatus(inside, r.recommendedTimestampMs + 20 * 60_000)).toBe(`any time until ${r.nightRange!.toTime}`);
    expect(run(varied, new Date(r.nightRange!.toMs + 60_000)).isDue).toBe(true);
  });

  it('keeps one time by day, and at night with few nights logged', () => {
    expect(run([...varied, feed('2026-03-10', '05:30', 160), feed('2026-03-10', '10:00', 160)], new Date('2026-03-10T10:30:00')).nightRange).toBeNull();
    expect(run(nights(['06:30', '04:00']), new Date('2026-03-05T23:59:00')).nightRange).toBeNull();
  });
});

const ymdOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const defaults = { minMlPerKg: 150, maxMlPerKg: 200, feedsPerDay: 6, targetRangePct: 50 };

describe('feed amount by age and by the baby (src/utils/careInterpreter.ts)', () => {
  it('uses the feeds a day you set (even 6), whatever the baby did recently', () => {
    const recs: RoutineRecord[] = [];
    for (const off of [-3, -2, -1]) {
      for (const t of ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']) recs.push(feed(ymdOffset(off), t, 90));
    }
    expect(interpretRoutineTable(recs, 4, defaults, ymdOffset(-14)).feedsPerDay).toBe(6);
    expect(interpretRoutineTable([], 4, { ...defaults, feedsPerDay: 8 }, ymdOffset(-14)).feedsPerDay).toBe(8);
  });

  it('switches to a flat toddler milk range from 12 months', () => {
    const r = interpretRoutineTable([], 10, defaults, ymdOffset(-430));
    expect(r.dailyTargetSource).toBe('toddler');
    expect(r.estimatedTargetMl).toBe(425);
  });

  it("follows the baby's own recent feeds, kept inside the per-feed range", () => {
    const recs: RoutineRecord[] = [];
    for (const off of [-3, -2, -1]) {
      for (const t of ['02:00', '06:00', '10:00', '14:00', '18:00', '22:00']) recs.push(feed(ymdOffset(off), t, 115));
    }
    const r = interpretRoutineTable(recs, 5, { ...defaults, feedsPerDay: 7 }, ymdOffset(-60));
    expect(r.feedsPerDay).toBe(7);
    // 5 kg × 150–200 mL/kg = 750–1000; target 875 mL ÷ 7 feeds.
    expect(r.targetFeedMl).toBe(125);
    expect(r.recommendedFeedSource).toBe('own');
    expect(r.recommendedFeedMl).toBe(115);

    const tiny = recs.map((x) => ({ ...x, emb_mL: 40 }));
    const t = interpretRoutineTable(tiny, 5, { ...defaults, feedsPerDay: 7 }, ymdOffset(-60));
    expect(t.recommendedFeedMl).toBe(t.perFeedMinMl);
  });
});

import { usualFeedTimes } from '../src/utils/milkForecast';

describe('tomorrow forecast feed times (src/utils/milkForecast.ts)', () => {
  it("places feeds at the baby's usual times, keeping the long night gap", () => {
    const day1 = [60, 360, 540, 720, 900, 1080, 1260]; // 01:00, 06:00, 09:00 ... 21:00
    const day2 = day1.map((m) => m + 10);
    const times = usualFeedTimes([...day1, ...day2], 7)!;
    expect(times).toEqual([65, 365, 545, 725, 905, 1085, 1265]);
  });

  it('returns null with too few logged times', () => {
    expect(usualFeedTimes([60, 360], 5)).toBeNull();
  });
});

import { computeMilkForecast, planForecastFeeds } from '../src/utils/milkForecast';
import { buildDailyRoutineBucketMap } from '../src/utils/careInterpreter';

describe('tomorrow forecast amount (src/utils/milkForecast.ts)', () => {
  const recs: RoutineRecord[] = [];
  for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
    for (const t of ['01:00', '04:00', '07:00', '10:00', '13:00', '16:00', '19:00', '22:00']) recs.push(feed(d, t, 75));
  }
  const map = buildDailyRoutineBucketMap(recs);

  it('leans toward the target and plans your feeds a day, inside the per-feed range', () => {
    const f = computeMilkForecast(map, '2026-03-10', { targetMl: 900, feedsPerDay: 6, perFeedMinMl: 125, perFeedMaxMl: 165 })!;
    expect(f.recentAvgMl).toBe(600);
    expect(f.feedCount).toBe(6);
    // 60% of 600 + 40% of 900 = 720 -> 120 a feed -> raised to the 125 minimum, rounded to 5.
    expect(f.totalMl).toBe(750);
    const plan = planForecastFeeds(f, null, null);
    expect(plan.feedCount).toBe(6);
    expect(plan.perFeedMl).toBe(125);
    expect(plan.feeds).toHaveLength(6);
  });

  it('repeats the recent average when there is no target', () => {
    const f = computeMilkForecast(map, '2026-03-10')!;
    expect(f.totalMl).toBe(600);
    expect(f.feedCount).toBe(8);
  });
});

describe('forecast and next feed use one calculation', () => {
  it('gives the same per-feed amount as the next feed suggestion when today is on track', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 120))];
    const range = { perFeedMinMl: 90, perFeedMaxMl: 160 };
    const next = computeNextFeedRecommendation(recs, 110, 8, at('09:10'), { dailyTargetMl: 960, ...range })!;
    const map = buildDailyRoutineBucketMap(recs);
    const f = computeMilkForecast(map, day, {
      targetMl: 960,
      feedsPerDay: 8,
      ...range,
      usualFeedMl: 110,
      rollingPaceMl: next.rollingPaceMl,
      projectedTodayMl: next.projectedDayTotalMl,
    })!;
    expect(f.method).toBe('suggestion');
    expect(f.feedCount).toBe(8);
    // Next feed has a last-feed nudge (+2.5 mL); the forecast has none. Same blend otherwise.
    expect(Math.abs(f.perFeedMl - next.recommendedMl!)).toBeLessThanOrEqual(5);
    expect(f.totalMl).toBe(f.perFeedMl * 8);
  });

  it('plans a bigger tomorrow when today is heading below target', () => {
    const base = [...steadyHistory()];
    const map = buildDailyRoutineBucketMap(base);
    const common = { targetMl: 720, feedsPerDay: 6, perFeedMinMl: 90, perFeedMaxMl: 160, usualFeedMl: 120, rollingPaceMl: 120 };
    const even = computeMilkForecast(map, day, { ...common, projectedTodayMl: 720 })!;
    const short = computeMilkForecast(map, day, { ...common, projectedTodayMl: 500 })!;
    expect(short.perFeedMl).toBeGreaterThan(even.perFeedMl);
  });
});

describe('diaper output in the feed suggestion', () => {
  const diaper = (date: string, time: string, kind: string, load = 1, stool: string | null = null) =>
    ({
      id: Math.floor(Math.random() * 1e9),
      created_at: '',
      profile_id: null,
      date,
      time,
      emb_mL: null,
      formula_mL: null,
      diaper: kind,
      'diaper load': load,
      stool,
      name: null,
      remark: null,
      feed_duration_min: null,
      feeding_method: null,
    }) as RoutineRecord;
  const nowMs = new Date('2026-03-10T12:00:00').getTime();
  const fullDay = (wet: number) => [
    diaper('2026-03-09', '10:00', 'Wet'),
    ...Array.from({ length: wet }, (_, k) => diaper('2026-03-09', `${String(14 + k).padStart(2, '0')}:00`, 'Wet')),
    diaper('2026-03-10', '09:00', 'Dirty', 1, 'Y'),
  ];

  it('leaves the feed alone with enough wet diapers', () => {
    const s = computeOutputSignal(fullDay(6), nowMs, 60);
    expect(s.wetLoad24h).toBe(6);
    expect(s.boostPct).toBe(0);
    expect(s.note).toBeNull();
  });

  it('nudges the feed up and earlier with few wet diapers, counting load', () => {
    const s = computeOutputSignal(fullDay(3), nowMs, 60);
    expect(s.wetLoad24h).toBe(3);
    expect(s.boostPct).toBeCloseTo(0.1);
    expect(s.earlierMin).toBe(15);
    const loaded = computeOutputSignal([...fullDay(3), diaper('2026-03-10', '11:00', 'Wet', 3)], nowMs, 60);
    expect(loaded.wetLoad24h).toBe(6);
    expect(loaded.boostPct).toBe(0);
  });

  it('does not judge a day with too few diapers logged', () => {
    const s = computeOutputSignal([diaper('2026-03-10', '11:00', 'Wet')], nowMs, 60);
    expect(s.wetLoad24h).toBeNull();
    expect(s.boostPct).toBe(0);
  });

  it('counts a day without stool only in the first weeks', () => {
    const noStool = [diaper('2026-03-09', '10:00', 'Wet'), ...Array.from({ length: 6 }, (_, k) => diaper('2026-03-09', `${String(14 + k).padStart(2, '0')}:00`, 'Wet'))];
    expect(computeOutputSignal(noStool, nowMs, 20).boostPct).toBeCloseTo(0.05);
    expect(computeOutputSignal(noStool, nowMs, 90).boostPct).toBe(0);
  });

  it('raises the blended amount by the boost', () => {
    const base = { usualMl: 100, dayPaceMl: null, rollingPaceMl: null, previousDayDiffMl: null, feedsPerDay: 8, lastFeedMl: null, minMl: 60, maxMl: 160 };
    expect(blendFeedAmount(base)).toBe(100);
    expect(blendFeedAmount({ ...base, outputBoostPct: 0.1 })).toBe(110);
  });
});

describe('recent stool brings the next feed earlier', () => {
  const stoolRec = (date: string, time: string, load: number) =>
    ({
      id: Math.floor(Math.random() * 1e9),
      created_at: '',
      profile_id: null,
      date,
      time,
      emb_mL: null,
      formula_mL: null,
      diaper: 'Dirty',
      'diaper load': load,
      stool: 'Y',
      name: null,
      remark: null,
      feed_duration_min: null,
      feeding_method: null,
    }) as RoutineRecord;
  const lastFeedMs = new Date('2026-03-10T09:00:00').getTime();
  const nowMs = new Date('2026-03-10T09:40:00').getTime();

  it('scales with load and fades with time', () => {
    const big = computeOutputSignal([stoolRec('2026-03-10', '09:30', 3)], nowMs, 90, lastFeedMs);
    expect(big.stoolPullMin).toBe(30);
    expect(big.note).toContain('stool');
    const small = computeOutputSignal([stoolRec('2026-03-10', '09:30', 1)], nowMs, 90, lastFeedMs);
    expect(small.stoolPullMin).toBe(10);
    const old = computeOutputSignal([stoolRec('2026-03-10', '09:30', 3)], new Date('2026-03-10T11:30:00').getTime(), 90, lastFeedMs);
    expect(old.stoolPullMin).toBe(15);
    const before = computeOutputSignal([stoolRec('2026-03-10', '08:30', 3)], nowMs, 90, lastFeedMs);
    expect(before.stoolPullMin).toBe(0);
  });

  it('moves the next feed time earlier in the day', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00'].map((t) => feed(day, t, 120))];
    const base = computeNextFeedRecommendation(recs, 120, 8, at('09:40'), { dailyTargetMl: 960 })!;
    const withStool = computeNextFeedRecommendation([...recs, stoolRec(day, '09:30', 3)], 120, 8, at('09:40'), { dailyTargetMl: 960 })!;
    expect(withStool.recommendedTimestampMs).toBeLessThan(base.recommendedTimestampMs);
  });
});

describe('review fixes (Dec 18)', () => {
  const ctx = { dailyTargetMl: 800, ageDays: 70, perFeedMinMl: 70, perFeedMaxMl: 140 };
  it('keeps the next feed within 20% of the usual feed on a short day', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00'].map((t) => feed(day, t, 60))];
    const r = computeNextFeedRecommendation(recs, 100, 8, at('18:10'), ctx)!;
    expect(r.recommendedMl).toBeLessThanOrEqual(120);
    expect(r.gapAdjustmentMin).toBeLessThan(0);
  });
  it('keeps the next feed within 20% of the usual feed on a long day', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00'].map((t) => feed(day, t, 140))];
    const r = computeNextFeedRecommendation(recs, 100, 8, at('18:10'), ctx)!;
    expect(r.recommendedMl).toBeGreaterThanOrEqual(80);
  });
  it('ignores a stool logged on the feed record itself', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00'].map((t) => feed(day, t, 100)), { ...feed(day, '09:00', 100), diaper: 'Dirty', 'diaper load': 2, stool: 'Y' }];
    const r = computeNextFeedRecommendation(recs, 100, 8, at('09:10'), ctx)!;
    expect(r.output.stoolPullMin).toBe(0);
  });
  it('ignores a stool logged before the timed feed ended', () => {
    const recs = [...steadyHistory(), ...['00:00', '03:00', '06:00'].map((t) => feed(day, t, 100)), feed(day, '09:00', 100, 25), { ...feed(day, '09:15', 0), emb_mL: null, diaper: 'Dirty', 'diaper load': 2, stool: 'Y' }];
    const r = computeNextFeedRecommendation(recs, 100, 8, at('09:30'), ctx)!;
    expect(r.output.stoolPullMin).toBe(0);
  });
});

describe('learns the shape of the day', () => {
  const times = ['04:00', '07:00', '10:00', '13:00', '16:00', '19:00', '23:00'];
  const hist = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09'].flatMap((d) => times.map((t) => feed(d, t, 100)));
  const ctx = { dailyTargetMl: 700, ageDays: 90, perFeedMinMl: 70, perFeedMaxMl: 140 };
  it('keeps the long gap after the late night feed', () => {
    const recs = [...hist, ...times.map((t) => feed(day, t, 100))];
    const r = computeNextFeedRecommendation(recs, 100, 7, new Date(`${day}T23:10:00`), ctx)!;
    expect(r.intervalMin).toBeGreaterThanOrEqual(270);
  });
  it('keeps daytime gaps short', () => {
    const recs = [...hist, ...['04:00', '07:00', '10:00'].map((t) => feed(day, t, 100))];
    const r = computeNextFeedRecommendation(recs, 100, 7, at('10:10'), ctx)!;
    expect(r.intervalMin).toBeLessThanOrEqual(200);
  });
});

describe('treats: small feeds well inside the usual gap (owner, Dec 21 2026)', () => {
  // 3-hourly 120 mL feeds, plus a 30 mL treat 1 hour after some feeds.
  const withTreats = () => {
    const recs: RoutineRecord[] = [];
    for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
      for (const t of ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']) recs.push(feed(d, t, 120));
      for (const t of ['10:00', '16:00', '19:00']) recs.push(feed(d, t, 30));
    }
    return recs;
  };

  it('does not let treat gaps shorten the next feed time', () => {
    const plain = [...steadyHistory(), feed(day, '00:00', 120), feed(day, '03:00', 120), feed(day, '06:00', 120)];
    const treats = [...withTreats(), feed(day, '00:00', 120), feed(day, '03:00', 120), feed(day, '06:00', 120)];
    const a = computeNextFeedRecommendation(plain, 120, 8, at('06:10'))!;
    const b = computeNextFeedRecommendation(treats, 120, 8, at('06:10'))!;
    expect(b.rhythmIntervalMin).toBe(a.rhythmIntervalMin);
    expect(b.recommendedTime).toBe(a.recommendedTime);
    expect(b.treatStartMs.length).toBe(9);
  });

  it('times the next feed from the last full feed, not a treat after it', () => {
    const recs = [...steadyHistory(), feed(day, '06:00', 120), feed(day, '07:00', 25)];
    const plain = computeNextFeedRecommendation([...steadyHistory(), feed(day, '06:00', 120)], 120, 8, at('07:10'))!;
    const r = computeNextFeedRecommendation(recs, 120, 8, at('07:10'))!;
    expect(r.lastFeedTime).toBe('06:00');
    expect(r.todayFeedCount).toBe(1);
    // About 3 hours after 06:00 (the treat's milk may let it wait a little), not 3 hours after 07:00.
    expect(r.recommendedTimestampMs).toBeGreaterThanOrEqual(plain.recommendedTimestampMs);
    expect(r.recommendedTimestampMs).toBeLessThanOrEqual(plain.recommendedTimestampMs + 30 * 60_000);
    expect(r.treatStartMs).toEqual([at('07:00').getTime()]);
  });

  it('still reports the treat as the newest feed for the Last feed display', () => {
    const recs = [...steadyHistory(), feed(day, '06:00', 120), feed(day, '07:00', 5)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('07:10'))!;
    expect(r.latestLogged).toMatchObject({ time: '07:00', date: day, isToday: true, ml: 5, elapsedLabel: '10 min ago' });
    expect(r.lastFeedTime).toBe('06:00');
  });

  it('keeps a small feed at the usual gap as a real feed', () => {
    const recs = [...steadyHistory(), feed(day, '06:00', 120), feed(day, '09:00', 40)];
    const r = computeNextFeedRecommendation(recs, 120, 8, at('09:10'))!;
    expect(r.lastFeedTime).toBe('09:00');
    expect(r.treatStartMs).toEqual([]);
  });
});

describe('a treat still nudges the next feed, with less weight (owner, Dec 21 2026)', () => {
  it('moves the next feed later by its timing and size, less than a full feed would', () => {
    const base = [...steadyHistory(), feed(day, '06:00', 120)];
    const none = computeNextFeedRecommendation(base, 120, 8, at('07:40'))!;
    const small = computeNextFeedRecommendation([...base, feed(day, '07:30', 30)], 120, 8, at('07:40'))!;
    const bigger = computeNextFeedRecommendation([...base, feed(day, '07:30', 55)], 120, 8, at('07:40'))!;
    // 0.5 × (30 ÷ 120) × 90 min ≈ 10 min; 0.5 × (55 ÷ 120) × 90 ≈ 20 min.
    expect(small.treatShiftMin).toBe(10);
    expect(bigger.treatShiftMin).toBe(20);
    expect(small.recommendedTimestampMs).toBeGreaterThan(none.recommendedTimestampMs);
    expect(bigger.recommendedTimestampMs).toBeGreaterThan(small.recommendedTimestampMs);
    // Still sooner than restarting the gap from the treat.
    expect(bigger.recommendedTimestampMs).toBeLessThan(at('07:30').getTime() + none.intervalMin * 60_000);
  });

  it('leans on 24 hours ÷ feeds a day more than the learned rhythm', () => {
    const recs: RoutineRecord[] = [];
    for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
      for (const t of ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00']) recs.push(feed(d, t, 120));
    }
    const r = computeNextFeedRecommendation(recs, 120, 8, at('01:00'))!;
    // Rhythm 240, even gap 180: the blend sits nearer 180.
    expect(r.baselineIntervalMin).toBeLessThan(210);
  });
});

describe('later feeds use the whole-day gap (owner, Dec 21 2026)', () => {
  it('a long early-morning stretch does not push every later feed far apart', () => {
    const recs: RoutineRecord[] = [];
    for (const d of ['2026-03-07', '2026-03-08', '2026-03-09']) {
      for (const t of ['04:30', '09:30', '12:30', '15:30', '18:30', '21:00', '23:30']) recs.push(feed(d, t, 140));
    }
    recs.push(feed(day, '04:30', 140));
    const r = computeNextFeedRecommendation(recs, 140, 6, at('04:40'))!;
    // The next feed keeps part of the long morning stretch; the feeds after it do not.
    expect(r.intervalMin).toBeGreaterThan(r.subsequentIntervalMin);
    // 0.35 × 180 (whole-day middle gap) + 0.65 × 240 = 219 → 220.
    expect(r.subsequentIntervalMin).toBe(220);
  });
});

describe('min and max feed size from the formula settings (owner, Dec 21 2026)', () => {
  const base = { minMlPerKg: 150, maxMlPerKg: 200, feedsPerDay: 6, targetRangePct: 50 };
  it('clamps the per-feed range as an additional clamp', () => {
    // 5.53 kg: 830–1106 mL a day, 138–184 mL a feed.
    const plain = interpretRoutineTable([], 5.53, base);
    expect([plain.perFeedMinMl, plain.perFeedMaxMl]).toEqual([138, 184]);
    const limited = interpretRoutineTable([], 5.53, { ...base, minFeedMl: 150, maxFeedMl: 170 });
    expect([limited.perFeedMinMl, limited.perFeedMaxMl]).toEqual([150, 170]);
    // Limits wider than the range change nothing.
    const wide = interpretRoutineTable([], 5.53, { ...base, minFeedMl: 100, maxFeedMl: 250 });
    expect([wide.perFeedMinMl, wide.perFeedMaxMl]).toEqual([138, 184]);
  });

  it('a limit outside the worked-out range wins', () => {
    const low = interpretRoutineTable([], 5.53, { ...base, maxFeedMl: 120 });
    expect([low.perFeedMinMl, low.perFeedMaxMl]).toEqual([120, 120]);
    const high = interpretRoutineTable([], 5.53, { ...base, minFeedMl: 200 });
    expect([high.perFeedMinMl, high.perFeedMaxMl]).toEqual([200, 200]);
  });

  it('round-trips through the database note', () => {
    expect(parseFeedSizeNote(buildFeedSizeNote({ minFeedMl: 90, maxFeedMl: 170 }))).toEqual({ minFeedMl: 90, maxFeedMl: 170 });
    expect(buildFeedSizeNote({ minFeedMl: null, maxFeedMl: null })).toBeNull();
    expect(parseFeedSizeNote('shake well')).toEqual({ minFeedMl: null, maxFeedMl: null });
    // A maximum below the minimum is ignored.
    expect(sanitizeFeedSizeLimits({ minFeedMl: 150, maxFeedMl: 100 })).toEqual({ minFeedMl: 150, maxFeedMl: null });
  });
});

describe('per-feed target inside the feed size limits', () => {
  const day = { targetMl: 1016, minMl: 871, maxMl: 1161 };
  it('stops at the maximum feed size when the day still comes close to its target', () => {
    expect(perFeedTargetFor(day, 6, { minFeedMl: 65, maxFeedMl: 165 })).toEqual({ ml: 165, feeds: 6, minMl: 145, maxMl: 165 });
  });
  it('shares the day over more feeds when it would fall well short', () => {
    expect(perFeedTargetFor(day, 6, { minFeedMl: 65, maxFeedMl: 150 })).toEqual({ ml: 145, feeds: 7, minMl: 124, maxMl: 150 });
  });
  it('keeps the feeds a day without limits, or inside them', () => {
    expect(perFeedTargetFor(day, 6, null)).toEqual({ ml: 169, feeds: 6, minMl: 145, maxMl: 194 });
    expect(perFeedTargetFor(day, 7, { minFeedMl: 65, maxFeedMl: 165 })?.feeds).toBe(7);
  });
  it('is never outside its own range', () => {
    for (let feeds = 1; feeds <= 20; feeds++) {
      const t = perFeedTargetFor(day, feeds, { minFeedMl: 65, maxFeedMl: 165 })!;
      expect(t.ml).toBeGreaterThanOrEqual(t.minMl);
      expect(t.ml).toBeLessThanOrEqual(t.maxMl);
      expect(t.ml).toBeLessThanOrEqual(165);
    }
  });
  it('gives nothing without a daily target', () => {
    expect(perFeedTargetFor({ targetMl: null, minMl: null, maxMl: null }, 6, null)).toBeNull();
  });
});
