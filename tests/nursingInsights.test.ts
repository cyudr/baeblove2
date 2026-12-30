import { describe, expect, it } from 'vitest';
import type { BreastfeedingSession } from '../src/types';
import { compareWeeks } from '../src/utils/nursingInsights';

const pump = (date: string, volumeMl: number) =>
  ({ id: date, date, time: '12:00', sessionType: 'expression', volumeMl }) as BreastfeedingSession;

describe('compareWeeks', () => {
  it('keeps one decimal, so a small fall is not shown as no change', () => {
    const now = new Date(2026, 0, 20, 12, 0);
    const week = compareWeeks([pump('2026-01-15', 21.7), pump('2026-01-08', 25.9)], now);
    expect(week?.thisAvgMl).toBe(3.1);
    expect(week?.prevAvgMl).toBe(3.7);
  });
});
