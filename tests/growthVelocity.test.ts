import { describe, expect, it } from 'vitest';
import { computeSmoothedWeightTimeline, computeWeightGain, DEFAULT_GROWTH_FORMULA_CONFIG } from '../src/utils/growthSmoothing';
import { computeSizeVelocity, computeWeightVelocity, medianVelocityPerDay } from '../src/utils/growthVelocity';
import type { BabyMeasurement, ChildProfile, GrowthRecord } from '../src/types';

const cfg = { ...DEFAULT_GROWTH_FORMULA_CONFIG, velocityDays: 7 };
const date = (n: number) => new Date(Date.UTC(2026, 8, 1 + n)).toISOString().slice(0, 10);
const baby = { id: '1', name: 'Test', type: 'baby', gender: 'boy', dateOfEvent: date(0) } as ChildProfile;
/** Weigh-ins from day 30, 30 g a day, with a swing of 40 g up and down. */
const rows = Array.from({ length: 30 }, (_, n) => ({
  id: n, date: date(30 + n), time: '12:00:00', daily_weight: 4.5 + 0.03 * n + (n % 2 ? 0.04 : -0.04), created_at: '',
})) as unknown as GrowthRecord[];
const length = (n: number, cm: number) =>
  ({ id: `${n}`, profileId: '1', date: date(n), ageInMonths: 0, lengthCm: cm, exactDays: n, pediatricianVisit: true }) as BabyMeasurement & { exactDays: number };

describe('growth velocity', () => {
  it('ends on the g/day shown on the tiles', () => {
    const { points } = computeWeightVelocity(rows, [], baby, cfg);
    const gain = computeWeightGain(computeSmoothedWeightTimeline(rows, [], baby, cfg), 7)!;
    const last = points[points.length - 1];
    expect(last).toMatchObject({ days: gain.days, date: gain.toDate });
    expect(Math.round(last.fitted! * 1000)).toBe(gain.gPerDay);
  });
  it('starts three days in, and the fitted trend swings less than the raw one', () => {
    const { points } = computeWeightVelocity(rows, [], baby, cfg);
    expect(points[0]).toMatchObject({ day: 33, days: 3 });
    const swing = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
    const late = points.slice(7);
    expect(swing(late.map((p) => p.fitted!))).toBeLessThan(swing(late.map((p) => p.raw)) / 2);
  });
  it('leaves the first days after birth to the raw values: the fitted line misses the newborn weight loss', () => {
    const newborn = { ...baby, birthWeightKg: 3.8 } as ChildProfile;
    const first = Array.from({ length: 12 }, (_, n) => ({
      id: n, date: date(4 + n), time: '12:00:00', daily_weight: 3.6 + 0.03 * n, created_at: '',
    })) as unknown as GrowthRecord[];
    const { points } = computeWeightVelocity(first, [], newborn, cfg);
    expect(points[0]).toMatchObject({ day: 4, days: 4, fitted: null });
    expect(points[0].raw).toBeLessThan(0);
    expect(points.filter((p) => p.day >= 8).every((p) => p.fitted !== null)).toBe(true);
  });
  it('has no fitted trend when smoothing is off', () => {
    const { points } = computeWeightVelocity(rows, [], baby, { ...cfg, growthSmooth: 'none' });
    expect(points.every((p) => p.fitted === null)).toBe(true);
  });
  it('length: counts checkups, skips stretches that are too short, fits from four readings on', () => {
    const two = computeSizeVelocity([length(0, 50), length(5, 51), length(30, 54.5)], 'length', baby, cfg);
    expect(two.points).toHaveLength(1);
    expect(two.points[0]).toMatchObject({ day: 30, days: 30, fitted: null });
    expect(two.points[0].raw * 30).toBeCloseTo(4.5);
    const four = [length(0, 50), length(30, 54.5), length(60, 58), length(90, 61)];
    expect(computeSizeVelocity(four, 'length', baby, cfg).points.every((p) => p.fitted !== null)).toBe(true);
  });
  it('the median slows down with age', () => {
    expect(medianVelocityPerDay('weight', 'boy', 45)).toBeGreaterThan(medianVelocityPerDay('weight', 'boy', 200));
    expect(medianVelocityPerDay('weight', 'boy', 200)).toBeGreaterThan(0);
  });
});
