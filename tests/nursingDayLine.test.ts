import { describe, expect, it } from 'vitest';
import { linePart, plannedPumpTimes } from '../src/lib/nursingDayLine';

const at = (h: number, m = 0, d = 1) => new Date(2026, 2, d, h, m).getTime();
const night = { nightIntervalHours: 5, nightStart: '21:00', nightEnd: '07:00' };
const clock = (list: number[]) => list.map((ms) => new Date(ms).toTimeString().slice(0, 5));

describe('plannedPumpTimes', () => {
  it('repeats the gap until the day ends', () => {
    expect(clock(plannedPumpTimes(new Date(at(10)), at(9), at(0, 0, 2), 4, {}))).toEqual(['10:00', '14:00', '18:00', '22:00']);
  });
  it('uses the night gap after a night pump', () => {
    expect(clock(plannedPumpTimes(new Date(at(1)), at(0), at(12), 3, night))).toEqual(['01:00', '06:00', '11:00']);
  });
  it('counts on from now when the next pump is overdue', () => {
    expect(clock(plannedPumpTimes(new Date(at(10)), at(11, 30), at(18), 3, {}))).toEqual(['10:00', '14:30', '17:30']);
  });
  it('is empty without a next pump', () => {
    expect(plannedPumpTimes(null, at(9), at(18), 3, {})).toEqual([]);
  });
});

describe('linePart', () => {
  it('cuts a session that began before the day', () => {
    expect(linePart(at(23, 0, 1), at(1, 0, 2), at(0, 0, 2), at(10, 0, 2))).toEqual({ left: 0, width: 10 });
  });
  it('leaves out other days', () => {
    expect(linePart(at(8), at(9), at(0, 0, 2), at(0, 0, 3))).toBeNull();
  });
});
