import { describe, expect, it } from 'vitest';
import { getSleepSpans } from '../src/utils/sleepSummary';
import { longestNightStretches, usualAwakeRange } from '../src/utils/sleepPatterns';
import type { SleepRecord } from '../src/types';

let id = 0;
const sleep = (date: string, time: string, end_date: string, end_time: string) =>
  ({ id: (id += 1), date, time, end_date, end_time, sleep_type: 'nap' }) as unknown as SleepRecord;
const now = new Date('2026-12-29T18:00').getTime();
const pad = (n: number) => String(n).padStart(2, '0');

describe('usual awake time', () => {
  const day = (d: number) => {
    const ymd = `2026-12-${pad(d)}`;
    return [
      sleep(ymd, '08:00', ymd, '09:00'),
      sleep(ymd, '10:00', ymd, '11:00'), // awake 60
      sleep(ymd, '11:05', ymd, '12:00'), // a stir of 5 minutes, not an awake stretch
      sleep(ymd, '14:00', ymd, '15:00'), // awake 120
    ];
  };

  it('is the middle half of the daytime stretches, without stirs', () => {
    const spans = getSleepSpans([24, 25, 26, 27, 28].flatMap(day));
    expect(usualAwakeRange(spans, now)).toEqual({ fromMin: 60, toMin: 120, count: 10 });
  });

  it('is not shown from a few days of logs', () => {
    expect(usualAwakeRange(getSleepSpans([27, 28].flatMap(day)), now)).toBeNull();
  });
});

describe('longest night stretch', () => {
  it('takes one sleep a night, across midnight, and leaves naps out', () => {
    const spans = getSleepSpans([
      sleep('2026-12-27', '23:00', '2026-12-28', '02:00'),
      sleep('2026-12-28', '03:00', '2026-12-28', '05:00'),
      sleep('2026-12-28', '22:00', '2026-12-28', '23:00'),
      sleep('2026-12-29', '01:00', '2026-12-29', '05:16'),
      sleep('2026-12-29', '08:00', '2026-12-29', '14:00'),
    ]);
    expect(longestNightStretches(spans, now).map((n) => [n.date, n.minutes])).toEqual([
      ['2026-12-28', 180],
      ['2026-12-29', 256],
    ]);
  });
});
