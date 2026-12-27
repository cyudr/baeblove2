import { describe, expect, it } from 'vitest';
import type { SleepRecord } from '../src/types';
import { getSleepSpans, joinSleeps, summariseSleep } from '../src/utils/sleepSummary';

let id = 1;
const rec = (time: string, end: string, type = 'nap', place = 'Bed') =>
  ({ id: id++, date: '2026-12-26', time, end_date: '2026-12-26', end_time: end, sleep_type: type, place }) as unknown as SleepRecord;

const moved = [rec('17:20', '18:00', 'nap', 'Bouncer'), rec('18:00', '18:23', 'nap', 'Arms'), rec('18:23', '19:36')];

describe('sleeps that carry on in another place', () => {
  it('counts bouncer, arms and bed as one nap and keeps the total', () => {
    const spans = getSleepSpans([rec('13:58', '15:48', 'nap', 'Bouncer'), ...moved]);
    const { today } = summariseSleep(spans, null, new Date('2026-12-26T20:00').getTime());
    expect(today).toEqual({ totalMin: 110 + 136, naps: 2 });
  });

  it('joins across a gap of 2 minutes but not 5, and takes small overlaps', () => {
    const parts = (rs: SleepRecord[]) => joinSleeps(getSleepSpans(rs)).map((g) => g.parts.length);
    expect(parts([rec('11:37', '12:43'), rec('12:45', '12:56')])).toEqual([2]);
    expect(parts([rec('09:45', '10:45'), rec('10:50', '12:23')])).toEqual([1, 1]);
    expect(parts([rec('07:30', '08:01'), rec('08:00', '10:40')])).toEqual([2]);
  });

  it('says no sleep was logged instead of awake after 4 hours', () => {
    const spans = getSleepSpans(moved);
    const at = (t: string) => summariseSleep(spans, null, new Date(t).getTime());
    expect(at('2026-12-26T23:30').noSleepSinceMs).toBeNull();
    expect(at('2026-12-26T23:40').noSleepSinceMs).toBe(new Date('2026-12-26T19:36').getTime());
    const running = { startMs: new Date('2026-12-26T23:35').getTime(), type: 'night' as const };
    expect(summariseSleep(spans, running, new Date('2026-12-26T23:50').getTime()).noSleepSinceMs).toBeNull();
  });

  it('is a night sleep when it started as one', () => {
    const [g] = joinSleeps(getSleepSpans([rec('06:00', '07:10', 'night'), rec('07:10', '08:00')]));
    expect(g.nap).toBe(false);
  });
});
