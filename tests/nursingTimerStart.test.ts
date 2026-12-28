import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({ supabase: null }));
import * as t from '../src/lib/nursingTimerStore';

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 28, h, m, s).getTime();
const start = { date: '2026-12-28', time: '09:00' };
const min = (n: number) => n * 60;
const latchSec = () => { const s = t.getNursingTimerState(); return [t.clockSec(s.latchLeft), t.clockSec(s.latchRight)]; };
const pumpSec = () => { const s = t.getNursingTimerState(); return (['left', 'right', 'total'] as const).map((w) => t.exprClockSec(s, w)); };

describe('nursing timer: start time, pause and resume', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(at(9, 0));
    t.resetLatchTimer();
    t.resetExprTimer();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('adds the missed minutes to the side the latch began on and keeps running', () => {
    t.toggleLatchSide('left', start);
    vi.setSystemTime(at(9, 5));
    t.toggleLatchSide('right', start);
    vi.setSystemTime(at(9, 20));
    expect(t.moveNursingStart('latch', '08:50')).toBeNull();
    expect(latchSec()).toEqual([min(15), min(15)]);
    expect(t.getNursingTimerState().latchStartedAt?.time).toBe('08:50');
    vi.setSystemTime(at(9, 21));
    expect(latchSec()).toEqual([min(15), min(16)]);
    // Back again: nothing is lost.
    expect(t.moveNursingStart('latch', '09:00')).toBeNull();
    expect(latchSec()).toEqual([min(5), min(16)]);
    // Later than the first side lasted: the rest comes off the other side.
    expect(t.moveNursingStart('latch', '09:08')).toBeNull();
    expect(latchSec()).toEqual([0, min(13)]);
  });

  it('works while paused and refuses times that cannot be right', () => {
    t.toggleLatchSide('left', start);
    vi.setSystemTime(at(9, 5));
    t.pauseNursingTimer('latch');
    vi.setSystemTime(at(9, 40));
    expect(t.moveNursingStart('latch', '08:55')).toBeNull();
    expect(latchSec()).toEqual([min(10), 0]);
    expect(t.isNursingDraftRunning('latch')).toBe(false);
    expect(t.moveNursingStart('latch', '09:20')).toMatch(/Only 10 min/);
    expect(t.moveNursingStart('latch', '09:50')).toMatch(/later than now/);
    expect(t.moveNursingStart('latch', '')).toBeTruthy();
    expect(latchSec()).toEqual([min(10), 0]);
  });

  it('counts the seconds of a timer started part-way through a minute', () => {
    vi.setSystemTime(at(9, 0, 50));
    t.toggleLatchSide('left', start);
    vi.setSystemTime(at(9, 1));
    expect(t.moveNursingStart('latch', '08:51')).toBeNull();
    expect(latchSec()).toEqual([min(10), 0]);
  });

  it('crosses midnight to the day before', () => {
    expect(t.nearestStart({ date: '2026-12-28', time: '00:10' }, '23:55', at(0, 20))).toMatchObject({ date: '2026-12-27', time: '23:55' });
  });

  it('resumes the side that ran last, and both pump sides', () => {
    t.toggleLatchSide('left', start);
    vi.setSystemTime(at(9, 5));
    t.toggleLatchSide('right', start);
    vi.setSystemTime(at(9, 6));
    t.pauseNursingTimer('latch');
    vi.setSystemTime(at(9, 30));
    t.resumeNursingTimer('latch');
    vi.setSystemTime(at(9, 32));
    expect(latchSec()).toEqual([min(5), min(3)]);

    t.setExprBoth(true, start);
    vi.setSystemTime(at(9, 42));
    t.pauseNursingTimer('pump');
    vi.setSystemTime(at(9, 50));
    t.resumeNursingTimer('pump');
    vi.setSystemTime(at(9, 52));
    expect(pumpSec()).toEqual([min(12), min(12), min(12)]);
  });

  it('moves the pump start on the sides that began', () => {
    t.toggleExprSide('left', start);
    vi.setSystemTime(at(9, 0, 5));
    t.toggleExprSide('right', start);
    vi.setSystemTime(at(9, 10));
    expect(t.moveNursingStart('pump', '08:55')).toBeNull();
    expect(pumpSec()).toEqual([min(15), min(15) - 5, min(15)]);
    t.resetExprTimer();
    t.toggleExprSide('left', { date: '2026-12-28', time: '09:10' });
    vi.setSystemTime(at(9, 15));
    t.toggleExprSide('left', start);
    t.toggleExprSide('right', start);
    vi.setSystemTime(at(9, 20));
    expect(t.moveNursingStart('pump', '09:05')).toBeNull();
    expect(pumpSec()).toEqual([min(10), min(5), min(15)]);
  });

  it('leaves the steps of a running power pump alone', () => {
    t.startPowerPump({ stepsMin: [20, 10, 10] }, start);
    vi.setSystemTime(at(9, 5));
    expect(t.moveNursingStart('pump', '08:50')).toBeNull();
    expect(pumpSec()[2]).toBe(min(5));
    expect(t.getNursingTimerState().exprStartedAt?.time).toBe('08:50');
  });
});
