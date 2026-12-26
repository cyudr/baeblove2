import { afterEach, describe, expect, it } from 'vitest';
import { sanitizeDayTimes, setActiveDayTimes } from '../src/lib/dayTimes';
import { sleepTypeAt } from '../src/utils/sleepType';

const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m);

describe('sleepTypeAt', () => {
  afterEach(() => setActiveDayTimes(sanitizeDayTimes(null)));

  it('picks night from 9 PM to before 7 AM until the family changes it', () => {
    expect([at(21), at(23, 59), at(0), at(6, 59)].map(sleepTypeAt)).toEqual(['night', 'night', 'night', 'night']);
    expect([at(7), at(13), at(20, 59)].map(sleepTypeAt)).toEqual(['nap', 'nap', 'nap']);
  });
  it('follows the saved night', () => {
    setActiveDayTimes(sanitizeDayTimes({ nightStart: '19:30', dayStart: '06:00' }));
    expect(sleepTypeAt(at(19, 29))).toBe('nap');
    expect(sleepTypeAt(at(19, 30))).toBe('night');
    expect(sleepTypeAt(at(6))).toBe('nap');
  });
});
