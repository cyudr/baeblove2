import { describe, expect, it } from 'vitest';
import { computeSmoothedWeightTimeline, computeWeightGain, DEFAULT_GROWTH_FORMULA_CONFIG, weightGainText } from '../src/utils/growthSmoothing';
import { weightChangeWords } from '../src/lib/careReport';
import type { BabyMeasurement, ChildProfile, GrowthFormulaConfig, GrowthRecord } from '../src/types';

const day = (n: number) => new Date(Date.UTC(2026, 9, 1 + n)).toISOString().slice(0, 10);
/** A month old on the first weigh-in: the fitted line works by age, as for a real baby. */
const baby = { id: '1', name: 'Test', type: 'baby', gender: 'boy', dateOfEvent: '2026-09-01' } as ChildProfile;
const row = (n: number, kg: number) =>
  ({ id: n, date: day(n), time: '12:00:00', daily_weight: kg, created_at: `${day(n)}T12:00:00Z` }) as unknown as GrowthRecord;
const gain = (rows: GrowthRecord[], days = 7, cfg: Partial<GrowthFormulaConfig> = {}, visits: BabyMeasurement[] = []) =>
  computeWeightGain(computeSmoothedWeightTimeline(rows, visits, baby, { ...DEFAULT_GROWTH_FORMULA_CONFIG, ...cfg }), days);
/** Daily weigh-ins, 30 g a day, `off` grams added to single days. */
const daily = (count: number, off: Record<number, number> = {}) =>
  Array.from({ length: count }, (_, n) => row(n, 5 + 0.03 * n + (off[n] ?? 0) / 1000));

describe('weight gain in grams a day', () => {
  it('gives the pace of a baby growing evenly, with the days it covers', () => {
    const g = gain(daily(21))!;
    expect(g).toMatchObject({ days: 7, fromDate: day(13), toDate: day(20) });
    expect(Math.abs(g.gPerDay - 30)).toBeLessThanOrEqual(1);
  });
  it('hardly moves for one odd weigh-in, where the difference of two weights would', () => {
    const odd = daily(21, { 20: 80 });
    expect(gain(odd, 7, { growthSmooth: 'none' })!.gPerDay).toBe(41);
    expect(Math.abs(gain(odd)!.gPerDay - 30)).toBeLessThanOrEqual(6);
  });
  it('starts at the nearest earlier weigh-in when none is inside the days asked for', () => {
    expect(gain([row(0, 5), row(20, 5.6)])).toMatchObject({ gPerDay: 30, days: 20 });
  });
  it('is not given for weigh-ins only a day or two apart, whatever the setting', () => {
    expect(gain([row(0, 5), row(2, 5.2)])).toBeNull();
    expect(gain(daily(21), 1)).toMatchObject({ days: 3 });
    expect(gain([])).toBeNull();
  });
  it('leaves clinic weights out', () => {
    const visit = { id: 'v', profileId: '1', date: day(20), ageInMonths: 1, weightKg: 6.2, pediatricianVisit: true } as BabyMeasurement;
    expect(gain(daily(21), 7, {}, [visit])).toEqual(gain(daily(21)));
  });
  it('is written with its sign', () => {
    expect([31, 0, -12].map(weightGainText)).toEqual(['+31 g/day', '0 g/day', '-12 g/day']);
  });
  it('weekly report: no grams a day over one or two days', () => {
    expect(weightChangeWords({ grams: 210, days: 7, sinceDate: day(3) })).toContain('about 30 g a day');
    expect(weightChangeWords({ grams: 90, days: 1, sinceDate: day(3) })).not.toContain('a day');
  });
});
