import { describe, expect, it } from 'vitest';
import { fussyCheckLines, fussyPattern } from '../src/lib/fussy';
import type { ActivityRecord, BreastfeedingSession, HealthRecord, RoutineRecord } from '../src/types';
import { activityKindOf, activityTitle } from '../src/utils/activitySummary';

const now = new Date(2026, 11, 29, 20, 0).getTime();
const row = (id: number, time: string, more: Partial<RoutineRecord>) => ({ id, date: '2026-12-29', time, ...more }) as RoutineRecord;
const base = { routine: [], nursing: [], health: [], sleep: { awakeMs: null, noSleepSinceMs: null }, asleepSinceMs: null, now };
const values = (input: Partial<Parameters<typeof fussyCheckLines>[0]>) =>
  Object.fromEntries(fussyCheckLines({ ...base, ...input }).map((l) => [l.key, l.value]));

describe('fussyCheckLines', () => {
  it('reads the last feed, diaper and stool, and leaves out records still to come', () => {
    const v = values({
      routine: [
        row(1, '17:50', { formula_mL: 90 }),
        row(2, '19:00', { diaper: 'Wet' }),
        row(3, '15:00', { diaper: 'Dirty', stool: 'yellow' }),
        row(4, '21:00', { formula_mL: 120 }),
      ],
      sleep: { awakeMs: 80 * 60_000, noSleepSinceMs: null },
    });
    expect(v.feed).toMatch(/^2 h 10 min ago, 90 mL$/);
    expect(v.awake).toBe('for 1 h 20 min');
    expect(v.diaper).toMatch(/^1 h.* ago, wet$/);
    expect(v.stool).toMatch(/^5 h.* ago/);
  });
  it('uses a later latch that was not logged as a feed', () => {
    const nursing = [{ sessionType: 'latch', date: '2026-12-29', time: '19:30' } as BreastfeedingSession];
    expect(values({ routine: [row(1, '17:50', { formula_mL: 90 })], nursing }).feed).toBe('30 min ago, breastfeed');
  });
  it('says when nothing is logged and when the next dose is allowed', () => {
    const health = [{ id: 1, kind: 'medicine', medicine: 'Paracetamol', date: '2026-12-29', time: '18:00', interval_hours: 6 } as unknown as HealthRecord];
    const v = values({ health });
    expect(v.feed).toBe('none logged');
    expect(v['medicine-paracetamol']).toBe('next allowed tomorrow at 00:00');
  });
});

const spell = (daysAgo: number, hour: number, id = daysAgo): ActivityRecord => {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { id, kind: 'fussy', activity: null, date, time: `${String(hour).padStart(2, '0')}:10`, duration_min: 20 } as ActivityRecord;
};

describe('fussyPattern', () => {
  it('waits for two weeks of logs', () => {
    expect(fussyPattern([1, 2, 3, 4, 5, 6, 7].map((d) => spell(d, 18)), now).state).toBe('collecting');
  });
  it('names the hours most spells started in, also over midnight', () => {
    const list = [spell(16, 23), spell(14, 0), spell(10, 23), spell(8, 1), spell(6, 0), spell(3, 23), spell(2, 10)];
    expect(fussyPattern(list, now)).toEqual({ state: 'usual', fromHour: 23, toHour: 2, count: 6, total: 7 });
  });
  it('says so when there is no usual time', () => {
    const list = [2, 6, 10, 14, 18, 22].map((h, i) => spell(16 - i, h));
    expect(fussyPattern(list, now)).toEqual({ state: 'none', total: 6 });
  });
});

describe('fussy records', () => {
  it('have their own kind and title', () => {
    expect(activityKindOf({ kind: 'fussy' })).toBe('fussy');
    expect(activityTitle({ kind: 'fussy', activity: 'Burping' })).toBe('Fussy, helped by burping');
    expect(activityTitle({ kind: 'fussy', activity: null })).toBe('Fussy');
    expect(activityKindOf({ kind: null })).toBe('activity');
  });
});
