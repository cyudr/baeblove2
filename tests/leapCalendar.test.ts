import { describe, expect, it } from 'vitest';
import { compareFussy, dueDateProblem, leapBands, leapStart } from '../src/lib/leapCalendar';
import type { ActivityRecord } from '../src/types';

const bands = leapBands('2026-11-14');
let id = 0;
const fussy = (date: string, minutes: number) =>
  ({ id: (id += 1), kind: 'fussy', date, time: '18:00', end_date: date, end_time: `18:${String(minutes).padStart(2, '0')}`, duration_min: minutes }) as unknown as ActivityRecord;
const range = (from: number, to: number, minutes: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => fussy(`2027-01-${String(from + i).padStart(2, '0')}`, minutes));

describe('leap calendar', () => {
  it('counts from the due date, else from birth', () => {
    expect(leapStart({ dateOfEvent: '2026-11-02', dueDate: '2026-11-14' })).toEqual({ date: '2026-11-14', from: 'due' });
    expect(leapStart({ dateOfEvent: '2026-11-02' })).toEqual({ date: '2026-11-02', from: 'birth' });
    expect(leapStart({ dateOfEvent: '2026-11-02', dueDate: '2025-11-14' }).from).toBe('birth');
    expect(dueDateProblem('2027-11-14', '2026-11-02')).not.toBeNull();
  });

  it('gives each week its dates and its support', () => {
    expect(bands.find((b) => b.week === 8)).toMatchObject({ from: '2027-01-02', to: '2027-01-15', supported: false });
    expect(bands.find((b) => b.week === 12)).toMatchObject({ from: '2027-01-30', to: '2027-02-12', supported: true });
  });

  it('compares only with enough days on both sides', () => {
    expect(compareFussy([], bands, '2027-01-26')).toEqual({ state: 'collecting' });
    expect(compareFussy(range(2, 15, 30), bands, '2027-01-16')).toEqual({ state: 'collecting' });
    expect(compareFussy([...range(2, 15, 32), ...range(16, 25, 34)], bands, '2027-01-26')).toMatchObject({ insideMin: 32, outsideMin: 34, insideDays: 14, outsideDays: 10, result: 'none' });
    expect(compareFussy([...range(2, 15, 50), ...range(16, 25, 10)], bands, '2027-01-26')).toMatchObject({ result: 'more' });
  });
});
