import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ReportInputs,
  buildDailyReport,
  buildWeeklyReport,
  dailyReportText,
  formatWeekRange,
  openingWeek,
  weeklyReportText,
} from '../src/lib/careReport';
import { sanitizeDayTimes, setActiveDayTimes } from '../src/lib/dayTimes';
import type { GrowthRecord, HealthRecord, RoutineRecord, SleepRecord } from '../src/types';

let id = 0;
const base = { created_at: '', profile_id: '1', name: 'Dad', remark: null };
const row = (date: string, time: string, extra: Partial<RoutineRecord>): RoutineRecord => ({
  ...base, id: ++id, date, time: `${time}:00`, emb_mL: null, formula_mL: null, diaper: null, 'diaper load': null, stool: null,
  feed_duration_min: null, feeding_method: null, ...extra,
});
const sleep = (date: string, time: string, end_date: string, end_time: string, sleep_type: string): SleepRecord => ({
  ...base, id: ++id, date, time, end_date, end_time, duration_min: null, sleep_type, place: null,
});
const weigh = (date: string, daily_weight: number | null, temperature: number | null = null): GrowthRecord => ({
  ...base, id: ++id, date, time: '10:00:00', daily_weight, raw_weight: null, clothes_weight: null, daily_length: null, temperature,
});
const dose = (date: string, medicine: string): HealthRecord => ({
  ...base, id: ++id, date, time: '09:00:00', kind: 'medicine', medicine, dose: 1, dose_unit: 'mL', symptom: null, interval_hours: null,
});
const inputs = (extra: Partial<ReportInputs>): ReportInputs => ({
  routine: [], sleeps: [], runningSleep: null, meals: [], health: [], activities: [], sessions: [], growth: [], checkups: [],
  vaccines: [], milestones: [], notes: [], birthDate: '2026-11-01', milkRange: () => null,
  nowMs: new Date('2026-12-20T12:00').getTime(), ...extra,
});
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const kg = (n: number) => `${n} kg`;
const cm = (n: number) => `${n} cm`;

afterEach(() => setActiveDayTimes(sanitizeDayTimes(null)));

describe('daily report', () => {
  it('compares a finished day with the middle of the days before it', () => {
    const r = buildDailyReport(day(10), inputs({
      routine: [
        ...[5, 6, 7].map((d) => row(day(d), '08:00', { formula_mL: 600 + d })),
        row(day(10), '08:00', { formula_mL: 300 }), row(day(10), '14:00', { emb_mL: 100.5 }),
      ],
    }), 'Mika');
    expect(r.facts).toMatchObject({ feeds: 2, milkMl: 400.5, longestGapMin: 360, sleepMin: null });
    expect(r.usual.milkMl).toBe(606);
    expect(r.usual.sleepMin).toBeNull();
    expect(r.summary).toEqual(['Mika had 2 feeds with 400.5 mL of milk.', 'Milk was 206 mL less than usual.']);
  });

  it('calls nothing usual with too few days, and compares nothing while the day runs', () => {
    const few = [row(day(9), '08:00', { formula_mL: 600 }), row(day(10), '08:00', { formula_mL: 300 })];
    expect(buildDailyReport(day(10), inputs({ routine: few }), 'Mika').usual.milkMl).toBeNull();
    const routine = [16, 17, 18, 19, 20].map((d) => row(day(d), '08:00', { formula_mL: 600 }));
    const today = buildDailyReport(day(20), inputs({ routine }), 'Mika');
    expect(today.usual.milkMl).toBeNull();
    expect(today.summary).toEqual(['Mika had 1 feed with 600 mL of milk so far.']);
  });

  it('splits a sleep over midnight but gives the longest sleep in full', () => {
    const sleeps = [sleep(day(9), '22:00', day(10), '03:00', 'night'), sleep(day(10), '13:00', day(10), '14:00', 'nap')];
    const { facts } = buildDailyReport(day(10), inputs({ sleeps }), 'Mika');
    expect(facts).toMatchObject({ sleepMin: 240, nightSleepMin: 180, naps: 1 });
    expect(facts.longestSleep?.min).toBe(300);
  });

  it('follows the daily breakpoint', () => {
    setActiveDayTimes(sanitizeDayTimes({ dayBreak: '07:00' }));
    const routine = [row(day(11), '03:00', { formula_mL: 90 }), row(day(11), '08:00', { formula_mL: 50 })];
    expect(buildDailyReport(day(10), inputs({ routine }), 'Mika').facts.milkMl).toBe(90);
  });

  it('puts a fever first, and leaves normal readings and automatic remarks out', () => {
    const r = buildDailyReport(day(10), inputs({
      growth: [weigh(day(10), null, 36.8), weigh(day(10), null, 38.4)],
      routine: [row(day(10), '08:00', { formula_mL: 90, remark: 'Spat up a little' }), row(day(10), '11:00', { feed_duration_min: 10, feeding_method: 'latch', remark: 'Latch (left)' })],
      milestones: [{ date: day(10), title: 'First smile' }],
    }), 'Mika');
    expect(r.events.map((e) => [e.kind, e.warn])).toEqual([['temperature', true], ['milestone', false]]);
    expect(r.notes.map((n) => n.text)).toEqual(['Feed: Spat up a little']);
    expect(dailyReportText(r, 'Mika', kg, cm)).toContain('- 08:00 Feed: Spat up a little (Dad)');
  });

  it('says so when nothing was logged', () => {
    const r = buildDailyReport(day(10), inputs({}), 'Mika');
    expect(r.empty).toBe(true);
    expect(dailyReportText(r, 'Mika', kg, cm)).toContain('Nothing logged.');
  });
});

describe('weekly report', () => {
  // 7 to 13 December 2026 is a Monday to Sunday week.
  it('averages only the days with records and compares with the week before', () => {
    const routine = [
      ...[1, 2, 3].map((d) => row(day(d), '08:00', { formula_mL: 600 })),
      row(day(7), '08:00', { formula_mL: 800 }), row(day(9), '08:00', { formula_mL: 900 }),
    ];
    const r = buildWeeklyReport(day(7), inputs({ routine, health: [dose(day(8), 'Vitamin D'), dose(day(9), 'vitamin d')] }), 'Mika');
    expect(r.avg.milkMl).toBe(850);
    expect(r.avgBefore.milkMl).toBe(600);
    expect([r.loggedDays, r.finishedDays]).toEqual([3, 7]);
    expect(r.medicines).toEqual([{ name: 'Vitamin D', doses: 2 }]);
    expect(r.summary[1]).toBe('Milk was 250 mL more than the week before.');
    expect(weeklyReportText(r, 'Mika', kg)).toContain('week of 7 to 13 December');
  });

  it('leaves the running day out of the averages', () => {
    const routine = [14, 15].map((d) => row(day(d), '08:00', { formula_mL: 700 })).concat(row(day(20), '08:00', { formula_mL: 100 }));
    const r = buildWeeklyReport(day(14), inputs({ routine }), 'Mika');
    expect(r.running).toBe(true);
    expect(r.avg.milkMl).toBe(700);
  });

  it('never mixes home and clinic weights', () => {
    const checkups = [{ id: 'a', profileId: '1', date: day(12), ageInMonths: 1, weightKg: 5.6 }];
    const r = buildWeeklyReport(day(7), inputs({ growth: [weigh(day(5), 5), weigh(day(12), 5.21)], checkups }), 'Mika');
    expect(r.weight).toMatchObject({ kg: 5.21, checkup: false, change: { grams: 210, days: 7 } });
    const clinicOnly = buildWeeklyReport(day(7), inputs({ growth: [weigh(day(5), 5)], checkups }), 'Mika');
    expect(clinicOnly.weight).toMatchObject({ kg: 5.6, checkup: true, change: null });
  });

  it('opens on the last full week, or the running one on its last day', () => {
    setActiveDayTimes(sanitizeDayTimes({ weekStart: 1 }));
    expect(openingWeek(day(16))).toBe(day(7));
    expect(openingWeek(day(20))).toBe(day(14));
    // The year is named only when it is not the current one.
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00') });
    expect(formatWeekRange('2026-12-28', '2027-01-03')).toMatch(/^28 December to 3 January/);
    vi.setSystemTime(new Date('2027-01-01T12:00:00'));
    expect(formatWeekRange('2026-12-28', '2027-01-03')).toMatch(/^28 December 2026 to 3 January/);
    vi.useRealTimers();
  });
});
