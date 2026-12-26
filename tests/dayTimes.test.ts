import { afterEach, describe, expect, it } from 'vitest';
import {
  careDayOf,
  careDayOfDateTime,
  careDayStartMs,
  careNightBands,
  careTimeMs,
  clockHourMarks,
  formatClock12,
  isNightMinute,
  nightRangeText,
  sanitizeDayTimes,
  setActiveDayTimes,
  startOfWeek,
} from '../src/lib/dayTimes';
import { weekdayDays, weekdayNames } from '../src/components/views/routine/rhythm/alignRhythmLayout';
import { buildDailyRoutineBucketMap, buildWeeklyRoutineBoxPlots } from '../src/utils/care/routineBuckets';
import { type MilkForecast, planForecastFeeds } from '../src/utils/milkForecast';
import { countLoggedFeeds } from '../src/utils/milkPlan';
import type { RoutineRecord } from '../src/types';

const times = (raw: Parameters<typeof sanitizeDayTimes>[0]) => sanitizeDayTimes(raw);
const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
afterEach(() => setActiveDayTimes(sanitizeDayTimes(null)));

describe('dayTimes', () => {
  it('falls back to the defaults for anything unreadable', () => {
    const def = times(null);
    expect(def).toEqual({ dayStart: '07:00', nightStart: '21:00', dayBreak: '00:00', weekStart: 1, feedGroupMin: 30, quietHoursFollowNight: false, timeZone: 'auto' });
    expect(times({ dayStart: 'x', nightStart: '25:00', weekStart: 9 })).toEqual(def);
    expect(times({ dayStart: '08:00', nightStart: '08:00' })).toEqual(def);
    expect(times({ nightStart: '19:30:00', weekStart: 0 })).toEqual({ ...def, nightStart: '19:30', weekStart: 0 });
  });

  it('knows a night over midnight and one after midnight', () => {
    const over = times({ nightStart: '20:30', dayStart: '06:15' });
    expect([1230, 1439, 0, 374].every((m) => isNightMinute(m, over))).toBe(true);
    expect([375, 1229].some((m) => isNightMinute(m, over))).toBe(false);
    expect(careNightBands(over)).toEqual([[0, 375], [1230, 1440]]);
    const after = times({ nightStart: '00:30', dayStart: '07:00' });
    expect(isNightMinute(0, after)).toBe(false);
    expect(isNightMinute(30, after)).toBe(true);
    expect(careNightBands(after)).toEqual([[30, 420]]);
    expect(careNightBands(times({ nightStart: '21:00', dayStart: '00:00' }))).toEqual([[1260, 1440]]);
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

describe('daily breakpoint', () => {
  const seven = times({ dayBreak: '07:00' });
  it('is the calendar day at midnight, whatever the day start is', () => {
    const def = times({ dayStart: '08:00' });
    expect(careDayOf(new Date(2026, 11, 26, 0, 0), def)).toBe('2026-12-26');
    expect(careDayOf(new Date(2026, 11, 26, 23, 59), def)).toBe('2026-12-26');
    expect(careTimeMs('2026-12-26', '03:00', def)).toBe(new Date(2026, 11, 26, 3).getTime());
  });

  it('counts the hours before it on the day before', () => {
    expect(careDayOfDateTime('2026-12-26', '06:59', seven)).toBe('2026-12-25');
    expect(careDayOfDateTime('2026-12-26', '07:00', seven)).toBe('2026-12-26');
    expect(careDayOfDateTime('2027-01-01', '03:00:00', seven)).toBe('2026-12-31');
    expect(careDayOfDateTime('2026-12-26', null, seven)).toBe('2026-12-26');
    expect(careDayStartMs('2026-12-26', 1, seven)).toBe(new Date(2026, 11, 27, 7).getTime());
    expect(careTimeMs('2026-12-26', '03:00', seven)).toBe(new Date(2026, 11, 27, 3).getTime());
  });

  it('places the night and the clock hours on a day that starts at the breakpoint', () => {
    expect(careNightBands(seven)).toEqual([[840, 1440]]);
    expect(careNightBands(times({ dayBreak: '05:00' }))).toEqual([[0, 120], [960, 1440]]);
    expect(clockHourMarks(6, seven)).toEqual([{ at: 5, hour: 12 }, { at: 11, hour: 18 }, { at: 17, hour: 0 }, { at: 23, hour: 6 }]);
    expect(clockHourMarks(12, times(null)).map((m) => m.hour)).toEqual([0, 12, 24]);
  });

  it('moves the daily milk and diaper totals, and today\'s plan', () => {
    const row = (id: number, date: string, time: string, ml: number | null, diaper: string | null) =>
      ({ id, created_at: `${date}T${time}Z`, profile_id: null, date, time, emb_mL: ml, formula_mL: null, diaper, 'diaper load': null, stool: null, name: null, remark: null, feed_duration_min: null, feeding_method: 'bottle' }) as RoutineRecord;
    const rows = [row(1, '2026-12-25', '20:00:00', 100, null), row(2, '2026-12-26', '03:00:00', 80, 'wet'), row(3, '2026-12-26', '08:00:00', 90, null)];
    expect(buildDailyRoutineBucketMap(rows).get('2026-12-26')?.totalMl).toBe(170);
    setActiveDayTimes(seven);
    const map = buildDailyRoutineBucketMap(rows);
    expect([map.get('2026-12-25')?.totalMl, map.get('2026-12-26')?.totalMl]).toEqual([180, 90]);
    expect(map.get('2026-12-25')?.wetDiapers).toBe(1);
    expect(map.get('2026-12-25')?.feedEntries.map((e) => e.time)).toEqual(['20:00', '03:00']);
    // Both feeds of the 25th count as logged in order: 20:00, then 03:00 the next morning.
    expect(countLoggedFeeds('2026-12-25', ['03:00', '20:00'])).toBe(2);
  });

  it('forecasts late-night feeds at the end of the day', () => {
    setActiveDayTimes(seven);
    const { feeds } = planForecastFeeds(
      { feedCount: 4, perFeedMl: 100, date: '2026-12-27', usualFeedMinutes: [60, 420, 780, 1200] } as unknown as MilkForecast,
      null,
      null
    );
    expect(feeds.map((f) => f.time)).toEqual(['08:00', '14:00', '20:00', '02:20']);
  });
});
