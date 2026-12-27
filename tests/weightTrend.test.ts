import { describe, expect, it } from 'vitest';
import { computeWeightTrend, sanitizeTrendDays, trendOptions, trendWindowLabel, trendZShift } from '../src/utils/weightTrend';

/** Daily fitted points from day 40 to day 100, moving by `perDay` z-scores a day. */
const line = (perDay: number) =>
  Array.from({ length: 61 }, (_, i) => ({ day: 40 + i, zScore: -1 + perDay * i }));

describe('sanitizeTrendDays', () => {
  it('uses one month when nothing is saved, and keeps 0 as off', () => {
    expect(sanitizeTrendDays(undefined)).toBe(30);
    expect(sanitizeTrendDays('abc')).toBe(30);
    expect(sanitizeTrendDays(0)).toBe(0);
    expect(sanitizeTrendDays(2)).toBe(7);
    expect(sanitizeTrendDays(9999)).toBe(365);
  });
});

describe('computeWeightTrend', () => {
  it('is flat for a baby who follows their own percentile line', () => {
    expect(computeWeightTrend(line(0), 100, 30)!.zPerDay).toBeCloseTo(0);
  });
  it('finds the slope, held back slightly for the number of weigh-ins', () => {
    const t = computeWeightTrend(line(0.02), 100, 30)!;
    expect(t.sampleCount).toBe(31);
    expect(t.zPerDay).toBeCloseTo(0.02 * (31 / 33));
  });
  it('looks only at the chosen window', () => {
    const points = line(0).map((p) => (p.day < 70 ? { ...p, zScore: 3 } : p));
    expect(computeWeightTrend(points, 100, 30)!.zPerDay).toBeCloseTo(0);
    expect(computeWeightTrend(points, 100, 61)!.zPerDay).toBeLessThan(-0.01);
  });
  it('is not used when off, or with too few or too close weigh-ins', () => {
    expect(computeWeightTrend(line(0.02), 100, 0)).toBeNull();
    expect(computeWeightTrend(line(0.02).slice(-2), 100, 30)).toBeNull();
    expect(computeWeightTrend(line(0.02).slice(-5), 100, 30)).toBeNull();
  });
});

describe('trendZShift', () => {
  it('starts at nothing, grows, and levels off', () => {
    const t = { zPerDay: 0.01, sampleCount: 30, spanDays: 30 };
    expect(trendZShift(t, 0, 30)).toBe(0);
    expect(trendZShift(t, 1, 30)).toBeCloseTo(0.0098, 3);
    expect(trendZShift(t, 1000, 30)).toBeCloseTo(0.3);
    expect(trendZShift(null, 10, 30)).toBe(0);
  });
  it('is capped both ways', () => {
    expect(trendZShift({ zPerDay: 0.5, sampleCount: 30, spanDays: 30 }, 90, 30)).toBe(1);
    expect(trendZShift({ zPerDay: -0.5, sampleCount: 30, spanDays: 30 }, 90, 30)).toBe(-1);
  });
});

it('names the window', () => {
  expect(trendWindowLabel(30)).toBe('Last month');
  expect(trendWindowLabel(45)).toBe('Last 45 days');
  expect(trendOptions(45).map((o) => o.days)).toEqual([0, 14, 30, 45, 61, 91, 183]);
});
