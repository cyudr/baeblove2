import { describe, expect, it } from 'vitest';
import { ageDaysOnDate, computeDailyMilkRange } from '../src/utils/milkTargets';
import { APP_CONFIG } from '../src/appConfig';

const base = { ageDays: 120, minRateMlPerKg: 150, maxRateMlPerKg: 200, targetPct: 50 };

describe('computeDailyMilkRange', () => {
  it('uses plain weight × mL/kg under the cap, with no floor', () => {
    expect(computeDailyMilkRange({ ...base, weightKg: 4 })).toEqual({
      minMl: 600,
      maxMl: 800,
      targetMl: 700,
      source: 'weight',
      capped: false,
    });
    expect(computeDailyMilkRange({ ...base, weightKg: 5.5 })).toMatchObject({ minMl: 825, maxMl: 1100, targetMl: 963, capped: false });
  });

  it('holds values over 1200 mL at 1200', () => {
    const r = computeDailyMilkRange({ ...base, weightKg: 7 })!;
    expect([r.minMl, r.targetMl, r.maxMl]).toEqual([1050, 1200, 1200]);
    expect(r.capped).toBe(true);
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
    const r = computeDailyMilkRange({ ...base, weightKg: 10, ageDays: 400, minRateMlPerKg: 100, maxRateMlPerKg: 120 })!;
    expect(r).toMatchObject({ minMl: 1000, maxMl: 1200, targetMl: 1100, source: 'weight' });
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
