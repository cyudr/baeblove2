import { describe, expect, it } from 'vitest';
import { DEFAULT_GROWTH_FORMULA_CONFIG } from '../src/utils/growthSmoothing';
import { buildDailyWeightResolver } from '../src/utils/careInterpreter';
import type { GrowthRecord } from '../src/types';

const row = (id: number, date: string, kg: number) =>
  ({ id, date, time: '08:00:00', daily_weight: kg, created_at: `${date}T00:00:00Z` }) as unknown as GrowthRecord;

describe('the weight behind a past day (owner, Dec 22 2026)', () => {
  const resolve = buildDailyWeightResolver([row(1, '2026-12-10', 5), row(2, '2026-12-20', 5.6)], [], undefined, {
    ...DEFAULT_GROWTH_FORMULA_CONFIG,
    growthSmooth: 'none',
  });

  it('names the last weigh-in on or before the day, and works out the weight in between', () => {
    expect(resolve('2026-12-15')).toMatchObject({ measuredKg: 5, measuredDate: '2026-12-10', weightKg: 5.3 });
    expect(resolve('2026-12-20')).toMatchObject({ measuredKg: 5.6, measuredDate: '2026-12-20', weightKg: 5.6 });
  });

  it('uses the first weigh-in for an earlier day', () => {
    expect(resolve('2026-12-01')).toMatchObject({ measuredKg: 5, measuredDate: '2026-12-10' });
  });
});
