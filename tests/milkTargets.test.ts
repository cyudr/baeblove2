import { describe, expect, it } from 'vitest';
import { ageDaysOnDate, computeDailyMilkRange } from '../src/utils/milkTargets';
import { APP_CONFIG } from '../src/appConfig';

const base = { ageDays: 120, minRateMlPerKg: 150, maxRateMlPerKg: 200, targetPct: 50 };
const cap = APP_CONFIG.feeding.maxDailyMilkMl;

describe('computeDailyMilkRange', () => {
  it('uses weight × mL/kg under the cap', () => {
    expect(computeDailyMilkRange({ ...base, weightKg: 4 })).toEqual({
      minMl: 600,
      maxMl: 800,
      targetMl: 700,
      source: 'weight',
      capped: false,
    });
  });

  it('keeps the range at weight × mL/kg and holds only the target at the cap', () => {
    const r = computeDailyMilkRange({ ...base, weightKg: 5.5 })!;
    expect([r.minMl, r.maxMl]).toEqual([825, 1100]);
    expect(r.targetMl).toBe(cap);
    expect(r.capped).toBe(true);
  });

  it('never puts the minimum above the capped target', () => {
    const r = computeDailyMilkRange({ ...base, weightKg: 7 })!;
    expect(r.maxMl).toBe(1400);
    expect(r.targetMl).toBe(cap);
    expect(r.minMl).toBe(cap);
  });

  it('accepts the rates in either order', () => {
    const a = computeDailyMilkRange({ ...base, weightKg: 5 })!;
    const b = computeDailyMilkRange({ ...base, weightKg: 5, minRateMlPerKg: 200, maxRateMlPerKg: 150 })!;
    expect(b).toEqual(a);
  });

  it('uses the flat toddler range from 12 months with default rates', () => {
    const r = computeDailyMilkRange({ ...base, weightKg: 10, ageDays: 400 })!;
    expect(r.source).toBe('toddler');
    expect([r.minMl, r.maxMl]).toEqual([
      APP_CONFIG.feeding.ageBands.toddlerDailyMinMl,
      APP_CONFIG.feeding.ageBands.toddlerDailyMaxMl,
    ]);
  });

  it('keeps weight-based targets past 12 months when the rates were changed', () => {
    const r = computeDailyMilkRange({ ...base, weightKg: 10, ageDays: 400, minRateMlPerKg: 40, maxRateMlPerKg: 60 })!;
    expect(r).toMatchObject({ minMl: 400, maxMl: 600, targetMl: 500, source: 'weight' });
  });

  it('returns null without a weight', () => {
    expect(computeDailyMilkRange({ ...base, weightKg: 0 })).toBeNull();
  });
});

describe('ageDaysOnDate', () => {
  it('counts whole days', () => {
    expect(ageDaysOnDate('2026-12-19', '2026-12-01')).toBe(18);
    expect(ageDaysOnDate('2026-12-19', null)).toBeNull();
  });
});
