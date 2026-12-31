import { describe, expect, it } from 'vitest';
import { isBeforeTimer, timerMinutes } from '../src/components/views/routine/FeedTimer';

const MIN = 60_000;
const start = Date.UTC(2026, 2, 1, 3, 0);
const timer = { startedAt: start, baseMs: 0, firstStartMs: start };

describe('feed timer minutes', () => {
  it('stay empty in the first minute, then count whole minutes', () => {
    expect(timerMinutes(0)).toBe('');
    expect(timerMinutes(59_000)).toBe('');
    expect(timerMinutes(MIN)).toBe('1');
    expect(timerMinutes(12 * MIN + 10_000)).toBe('12');
  });
});

describe('isBeforeTimer', () => {
  it('is a past feed when the start is set well before the timer', () => {
    expect(isBeforeTimer(timer, start - 60 * MIN, 2 * MIN)).toBe(true);
  });
  it('keeps the timed minutes for a small correction or a long timed feed', () => {
    expect(isBeforeTimer(timer, start, 2 * MIN)).toBe(false);
    expect(isBeforeTimer(timer, start - 3 * MIN, MIN)).toBe(false);
    expect(isBeforeTimer(timer, start - 10 * MIN, 15 * MIN)).toBe(false);
  });
  it('keeps minutes set by hand, and does nothing without a timer or a time', () => {
    expect(isBeforeTimer({ ...timer, baseMs: 20 * MIN }, start - 60 * MIN, 20 * MIN)).toBe(false);
    expect(isBeforeTimer(null, start - 60 * MIN, 0)).toBe(false);
    expect(isBeforeTimer(timer, null, 0)).toBe(false);
  });
});
