import { describe, expect, it } from 'vitest';
import { measuresDue } from '../src/utils/measuresDue';

describe('measures due', () => {
  const both = { date: '2026-01-01', lengthCm: 50, headCm: 35 };

  it('names both, one or neither', () => {
    expect(measuresDue([both], 60, '2026-01-29')).toEqual({ label: 'Length and head', lastDate: '2026-01-01', weeksAgo: 4 });
    expect(measuresDue([both], 60, '2026-01-28')).toBeNull();
    expect(measuresDue([both, { date: '2026-01-20', lengthCm: 52 }], 60, '2026-02-01')?.label).toBe('Head size');
  });

  it('says never measured instead of a date, and ignores later dates', () => {
    expect(measuresDue([], 40, '2026-02-10')).toEqual({ label: 'Length and head', lastDate: null, weeksAgo: null });
    expect(measuresDue([both, { ...both, date: '2026-03-01' }], 60, '2026-02-10')?.lastDate).toBe('2026-01-01');
  });
});
