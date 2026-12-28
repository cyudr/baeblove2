import { describe, expect, it } from 'vitest';
import { nextPumpAnchor } from '../src/utils/nursingInsights';

const s = (sessionType: 'latch' | 'expression', time: string) => ({ sessionType, time });

describe('what the next pump is timed from', () => {
  const latchLast = [s('latch', '15:30'), s('expression', '12:45'), s('latch', '11:33')];

  it('ignores latches unless the schedule counts them', () => {
    expect(nextPumpAnchor(latchLast, false)?.time).toBe('12:45');
    expect(nextPumpAnchor(latchLast, true)?.time).toBe('15:30');
  });

  it('keeps the pump when it came after the latch', () => {
    expect(nextPumpAnchor(latchLast.slice(1), true)?.time).toBe('12:45');
  });

  it('works with only latches, or nothing', () => {
    expect(nextPumpAnchor([s('latch', '09:00')], true)?.time).toBe('09:00');
    expect(nextPumpAnchor([s('latch', '09:00')], false)).toBeNull();
    expect(nextPumpAnchor([], true)).toBeNull();
  });
});
