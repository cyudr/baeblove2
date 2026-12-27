import { describe, expect, it } from 'vitest';
import { clockDayOffset, computeSmoothedZSeries, type ZScoreObservation } from '../src/utils/growthSmoothing';
import { projectWeightZ } from '../src/utils/weightProjection';

/** Daily weigh-ins from day 10, with small up and down scatter. */
const daily = (n: number, z: (i: number) => number): ZScoreObservation[] =>
  Array.from({ length: n }, (_, i) => ({ day: 10 + i, zScore: z(i) + (i % 2 ? 0.03 : -0.03) }));
const settings = { method: 'loess' as const, smoothingDays: 7, trendDays: 30 };

describe('clockDayOffset', () => {
  it('counts from noon, and is 0 without a time', () => {
    expect(clockDayOffset('12:00')).toBe(0);
    expect(clockDayOffset('18:00:00')).toBe(0.25);
    expect(clockDayOffset('03:00')).toBe(-0.375);
    expect(clockDayOffset(null)).toBe(0);
    expect(clockDayOffset('')).toBe(0);
  });
});

describe('LOESS fit', () => {
  it('ignores one weigh-in far off its neighbours', () => {
    const clean = daily(40, () => 0.5);
    const slip = clean.map((o, i) => (i === 20 ? { ...o, zScore: 1.4 } : o));
    expect(computeSmoothedZSeries(slip, 'loess', 7)[20].zScore).toBeCloseTo(0.5, 1);
  });
  it('is not carried away by one odd latest weigh-in, but follows when it is confirmed', () => {
    const step = (days: number) => computeSmoothedZSeries(daily(40, (i) => (i >= 40 - days ? -0.3 : 0.5)), 'loess', 7)[39].zScore;
    expect(step(1)).toBeGreaterThan(0.3);
    expect(step(5)).toBeLessThan(-0.1);
  });
  it('copes with sparse checkups', () => {
    const fit = computeSmoothedZSeries([0, 30, 61, 122].map((day, i) => ({ day, zScore: i * 0.2 })), 'loess', 7);
    fit.forEach((p, i) => expect(p.zScore).toBeCloseTo(i * 0.2, 1));
  });
  it('uses the clock time: a steady gain stays a straight line whatever the hour', () => {
    const obs = Array.from({ length: 30 }, (_, i) => {
      const at = i + (i % 2 ? 0.4 : -0.4);
      return { day: i, at, zScore: at * 0.05 };
    });
    computeSmoothedZSeries(obs, 'loess', 7).slice(5, 25).forEach((p) => expect(p.zScore).toBeCloseTo(p.day * 0.05, 2));
  });
});

describe('projectWeightZ', () => {
  it('needs a weight', () => {
    expect(projectWeightZ([], settings)).toBeNull();
  });
  it('works from a single weigh-in, with the range for babies in general', () => {
    const p = projectWeightZ([{ day: 30, zScore: 0.4 }], settings)!;
    expect(p.zAt(30)).toBeCloseTo(0.4);
    expect(p.checkedAgainst).toBe(0);
    expect(p.seAt(60)).toBeGreaterThan(0.4);
  });
  it('narrows the range for a baby whose earlier weigh-ins were predictable', () => {
    const p = projectWeightZ(daily(60, () => 0.5), settings)!;
    const general = projectWeightZ([{ day: 69, zScore: 0.5 }], settings)!;
    expect(p.checkedAgainst).toBeGreaterThan(100);
    expect(p.seAt(90)).toBeLessThan(general.seAt(90) * 0.6);
    expect(p.seAt(90)).toBeGreaterThan(p.seAt(75));
  });
  it('keeps a wide range for a baby whose weight swings', () => {
    const steady = projectWeightZ(daily(60, () => 0.5), settings)!;
    const swinging = projectWeightZ(daily(60, (i) => 0.6 * Math.sin(i / 6)), settings)!;
    expect(swinging.seAt(83)).toBeGreaterThan(steady.seAt(83) * 2);
  });
  it('carries a recent climb on, then levels off', () => {
    const climb = daily(40, (i) => i * 0.02);
    const on = projectWeightZ(climb, settings)!;
    const off = projectWeightZ(climb, { ...settings, trendDays: 0 })!;
    const gain = (d: number) => on.zAt(49 + d) - off.zAt(49 + d);
    expect(gain(7)).toBeGreaterThan(0.03);
    expect(gain(60) - gain(40)).toBeLessThan(gain(20) - gain(0));
  });
});
