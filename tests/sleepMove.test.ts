import { describe, expect, it } from 'vitest';
import { resolveSleepMove } from '../src/utils/sleepMove';

const at = (day: number, h: number, m: number, s = 0) => new Date(2026, 11, day, h, m, s).getTime();

describe('resolveSleepMove', () => {
  it('uses this moment when no time is picked', () => {
    expect(resolveSleepMove(at(29, 13, 5, 40), null, at(29, 13, 35, 10))).toEqual({ atMs: at(29, 13, 35, 10), minutes: 30 });
  });
  it('uses the picked time', () => {
    expect(resolveSleepMove(at(29, 13, 5, 40), '13:20', at(29, 13, 35))).toEqual({ atMs: at(29, 13, 20), minutes: 15 });
  });
  it('reads a time before midnight as the night before', () => {
    expect(resolveSleepMove(at(28, 22, 0), '23:30', at(29, 6, 0))).toEqual({ atMs: at(28, 23, 30), minutes: 90 });
  });
  it('only changes the place in the minute baby fell asleep', () => {
    expect(resolveSleepMove(at(29, 13, 5, 40), '13:05', at(29, 13, 35))).toMatchObject({ minutes: 0 });
  });
  it('refuses times before the sleep, still to come, or empty', () => {
    for (const t of ['13:00', '14:00', '']) expect(resolveSleepMove(at(29, 13, 5), t, at(29, 13, 35)).error).toBeTruthy();
  });
});
