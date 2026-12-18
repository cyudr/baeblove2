import { describe, expect, it } from 'vitest';
import { formatHour12, sleepTypeAt } from '../src/utils/sleepType';

const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m);

describe('sleepTypeAt', () => {
  it('picks night from 9 PM to before 4 AM', () => {
    expect(sleepTypeAt(at(21))).toBe('night');
    expect(sleepTypeAt(at(23, 59))).toBe('night');
    expect(sleepTypeAt(at(0))).toBe('night');
    expect(sleepTypeAt(at(3, 59))).toBe('night');
  });
  it('picks nap otherwise', () => {
    expect(sleepTypeAt(at(4))).toBe('nap');
    expect(sleepTypeAt(at(13))).toBe('nap');
    expect(sleepTypeAt(at(20, 59))).toBe('nap');
  });
  it('formats hours', () => {
    expect(formatHour12(21)).toBe('9 PM');
    expect(formatHour12(4)).toBe('4 AM');
    expect(formatHour12(0)).toBe('12 AM');
    expect(formatHour12(12)).toBe('12 PM');
  });
});
