import { afterEach, describe, expect, it } from 'vitest';
import {
  formatClock12,
  isNightMinute,
  nightBands,
  nightRangeText,
  sanitizeDayTimes,
  setActiveDayTimes,
  startOfWeek,
} from '../src/lib/dayTimes';
import { weekdayDays, weekdayNames } from '../src/components/views/routine/rhythm/alignRhythmLayout';
import { buildWeeklyRoutineBoxPlots } from '../src/utils/care/routineBuckets';

const times = (raw: Parameters<typeof sanitizeDayTimes>[0]) => sanitizeDayTimes(raw);
const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
afterEach(() => setActiveDayTimes(sanitizeDayTimes(null)));

describe('dayTimes', () => {
  it('falls back to the defaults for anything unreadable', () => {
    const def = times(null);
    expect(def).toEqual({ dayStart: '07:00', nightStart: '21:00', weekStart: 1, quietHoursFollowNight: false });
    expect(times({ dayStart: 'x', nightStart: '25:00', weekStart: 9 })).toEqual(def);
    expect(times({ dayStart: '08:00', nightStart: '08:00' })).toEqual(def);
    expect(times({ nightStart: '19:30:00', weekStart: 0 })).toEqual({ ...def, nightStart: '19:30', weekStart: 0 });
  });

  it('knows a night over midnight and one after midnight', () => {
    const over = times({ nightStart: '20:30', dayStart: '06:15' });
    expect([1230, 1439, 0, 374].every((m) => isNightMinute(m, over))).toBe(true);
    expect([375, 1229].some((m) => isNightMinute(m, over))).toBe(false);
    expect(nightBands(over)).toEqual([[0, 375], [1230, 1440]]);
    const after = times({ nightStart: '00:30', dayStart: '07:00' });
    expect(isNightMinute(0, after)).toBe(false);
    expect(isNightMinute(30, after)).toBe(true);
    expect(nightBands(after)).toEqual([[30, 420]]);
    expect(nightBands(times({ nightStart: '21:00', dayStart: '00:00' }))).toEqual([[1260, 1440]]);
  });

  it('writes times in words', () => {
    expect(['21:00', '06:30', '00:00', '12:00'].map(formatClock12)).toEqual(['9 PM', '6:30 AM', '12 AM', '12 PM']);
    expect(nightRangeText(times(null))).toBe('9 PM to 7 AM');
  });

  it('starts the week on the chosen day', () => {
    const wed = new Date(2026, 11, 23, 1);
    const from = (weekStart: number) => ymd(startOfWeek(wed, times({ weekStart })));
    expect([1, 0, 6, 3, 4].map(from)).toEqual(['2026-12-21', '2026-12-20', '2026-12-19', '2026-12-23', '2026-12-17']);
  });

  it('moves the weekday columns and the weekly buckets', () => {
    expect(weekdayNames()[0]).toBe('Mon');
    setActiveDayTimes(times({ weekStart: 0 }));
    expect(weekdayNames()).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    expect(weekdayDays('2026-12-26', 7).days.map((d) => d.column)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const weeks = buildWeeklyRoutineBoxPlots([], 4, '2026-12-23');
    expect(weeks.map((w) => w.key)).toEqual(['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20']);
  });
});
