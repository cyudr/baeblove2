import { describe, expect, it } from 'vitest';
import type { SleepRecord } from '../src/types';
import { findSleepGaps, type AwakeEvent } from '../src/utils/sleepGaps';
import { getSleepSpans } from '../src/utils/sleepSummary';

const ms = (s: string) => new Date(s).getTime();
const sleep = (id: number, start: string, end: string) =>
  ({ id, date: start.slice(0, 10), time: start.slice(11), end_date: end.slice(0, 10), end_time: end.slice(11) }) as SleepRecord;
const feed = (at: string, min = 0): AwakeEvent => ({ what: 'feed', start: ms(at), end: ms(at) + min * 60_000 });

const spans = getSleepSpans([sleep(1, '2026-01-10T14:00', '2026-01-10T16:00'), sleep(2, '2026-01-11T05:00', '2026-01-11T07:00')]);
const events = [feed('2026-01-10T16:30'), feed('2026-01-10T20:10'), feed('2026-01-10T23:40', 30), feed('2026-01-11T04:00')];
const now = ms('2026-01-12T12:00');
const show = (g: ReturnType<typeof findSleepGaps>) =>
  g.map((x) => x.quiet.map((q) => [q.start, q.end].map((t) => new Date(t).toTimeString().slice(0, 5)).join('-')));

describe('findSleepGaps', () => {
  it('offers the quiet times between feeds in a long gap', () => {
    expect(show(findSleepGaps(spans, events, [], now))).toEqual([['16:45-20:10', '20:20-23:40', '00:10-04:00']]);
  });

  it('leaves out times that were answered, and gaps that are short or old', () => {
    const answered: Array<[number, number]> = [[ms('2026-01-10T20:20'), ms('2026-01-10T23:40')]];
    expect(show(findSleepGaps(spans, events, answered, now))).toEqual([['16:45-20:10', '00:10-04:00']]);
    expect(findSleepGaps(spans, events, [], ms('2026-02-12T12:00'))).toEqual([]);
    const close = getSleepSpans([sleep(1, '2026-01-10T14:00', '2026-01-10T16:00'), sleep(2, '2026-01-10T19:00', '2026-01-10T21:00')]);
    expect(findSleepGaps(close, [], [], now)).toEqual([]);
  });
});
