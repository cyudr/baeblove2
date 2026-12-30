import { describe, expect, it } from 'vitest';
import type { BreastfeedingSession } from '../src/types';
import { compareWeeks, latchWeek, nursingGoals } from '../src/utils/nursingInsights';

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

describe('goals and latching from the last 7 days', () => {
  const now = new Date(2026, 2, 10, 12);
  const log = (date: string, sessionType: 'expression' | 'latch', volumeMl: number, durationMin = 10) =>
    ({ id: `${date}${Math.random()}`, date, time: '09:00', sessionType, volumeMl, durationMin }) as never;
  const first = { dailySessionsTarget: 8, dailyVolumeTargetMl: 600 };

  it('steps up a little from the days with a pump, unless goals were typed', () => {
    const sessions = [log('2026-03-09', 'expression', 2), log('2026-03-09', 'expression', 1), log('2026-03-08', 'expression', 1)];
    expect(nursingGoals(first, sessions, now)).toEqual({ sessions: 2, volumeMl: 5, fromWeek: true });
    expect(nursingGoals({ ...first, dailyVolumeTargetMl: 500 }, sessions, now)).toEqual({ sessions: 8, volumeMl: 500, fromWeek: false });
    expect(nursingGoals({ ...first, goalsFromWeek: false }, sessions, now).volumeMl).toBe(600);
    expect(nursingGoals(first, [], now)).toEqual({ sessions: null, volumeMl: null, fromWeek: true });
  });

  it('adds up latching minutes and compares with the week before', () => {
    const week = latchWeek([log('2026-03-09', 'latch', 0, 30), log('2026-03-09', 'latch', 0, 12), log('2026-03-10', 'latch', 0, 50)], now);
    expect(week?.totalMin).toBe(42);
    expect(week?.prevTotalMin).toBeNull();
    expect(week?.days.at(-1)).toEqual({ date: '2026-03-09', minutes: 42 });
    expect(latchWeek([log('2026-03-01', 'latch', 0, 20)], now)).toBeNull();
  });
});
