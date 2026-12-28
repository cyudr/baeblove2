import { describe, expect, it } from 'vitest';
import type { RoutineRecord } from '../src/types';
import { buildFeedSizeNote, parseBreastfeedsCount, parseFeedSizeNote } from '../src/utils/feedSizeLimits';
import { buildDailyRoutineBucketMap, computeNextFeedRecommendation } from '../src/utils/careInterpreter';
import { loggedFeedTimes } from '../src/utils/milkPlan';

let nextId = 1;
const row = (date: string, time: string, ml: number, latchMin = 0): RoutineRecord => ({
  id: nextId++,
  created_at: `${date}T${time}:00`,
  profile_id: 'p',
  date,
  time,
  emb_mL: ml > 0 ? ml : null,
  formula_mL: null,
  diaper: null,
  'diaper load': null,
  stool: null,
  name: null,
  remark: null,
  feed_duration_min: latchMin > 0 ? latchMin : null,
  feeding_method: latchMin > 0 ? 'latch' : 'bottle',
});

const day = '2026-03-10';
const at = (time: string) => new Date(`${day}T${time}:00`);
const bottles = () => [
  ...['2026-03-07', '2026-03-08', '2026-03-09'].flatMap((d) =>
    ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00'].map((t) => row(d, t, 120))
  ),
  ...['00:00', '03:00', '06:00', '09:00'].map((t) => row(day, t, 120)),
];
const next = (recs: RoutineRecord[], now: string, breastfeedsCount?: boolean) =>
  computeNextFeedRecommendation(recs, 120, 8, at(now), { dailyTargetMl: 960, breastfeedsCount })!;

describe('breastfeeds and the next feed time', () => {
  it('counts a breastfeed when the setting is missing or on', () => {
    const recs = [...bottles(), row(day, '10:30', 0, 20)];
    expect(next(recs, '10:55').lastFeedTime).toBe('10:30');
    expect(next(recs, '10:55', true)).toEqual(next(recs, '10:55'));
    expect(next(recs, '10:55').breastfeedSkipped).toBe(false);
  });

  it('gives the same next feed as without the breastfeed when switched off, and still shows it as logged', () => {
    const recs = [...bottles(), row(day, '10:30', 0, 20)];
    const off = next(recs, '10:55', false);
    const plain = next(bottles(), '10:55');
    expect(off.lastFeedTime).toBe('09:00');
    expect(off.recommendedTimestampMs).toBe(plain.recommendedTimestampMs);
    expect(off.recommendedMl).toBe(plain.recommendedMl);
    expect(off.todayFeedCount).toBe(4);
    expect(off.breastfeedSkipped).toBe(true);
    expect(off.latestLogged.time).toBe('10:30');
  });

  it('times from the bottle when a breastfeed and a bottle are one feed', () => {
    const recs = [...bottles(), row(day, '11:40', 0, 15), row(day, '12:05', 120)];
    expect(next(recs, '12:30').lastFeedTime).toBe('11:40');
    const off = next(recs, '12:30', false);
    expect(off.lastFeedTime).toBe('12:05');
    expect(off.breastfeedSkipped).toBe(false);
    const bucket = buildDailyRoutineBucketMap(recs).get(day)!;
    expect(loggedFeedTimes(bucket, off).slice(-1)).toEqual(['12:05']);
    expect(loggedFeedTimes(bucket, next(recs, '12:30')).slice(-1)).toEqual(['11:40']);
  });

  it('leaves breastfeeds out of the planned feeds too', () => {
    const recs = [...bottles(), row(day, '10:30', 0, 20)];
    const bucket = buildDailyRoutineBucketMap(recs).get(day)!;
    expect(loggedFeedTimes(bucket, next(recs, '10:55', false))).toEqual(['00:00', '03:00', '06:00', '09:00']);
    expect(loggedFeedTimes(bucket, next(recs, '10:55'))).toContain('10:30');
  });

  it('counts breastfeeds again after 24 hours without a bottle', () => {
    const latches = ['09:00', '12:00', '15:00', '18:00', '21:00'].map((t) => row('2026-03-09', t, 0, 20));
    const recs = [row('2026-03-09', '06:00', 120), ...latches, row(day, '08:00', 0, 20)];
    const off = next(recs, '08:30', false);
    expect(off.lastFeedTime).toBe('08:00');
    expect(off.breastfeedsCounted).toBe(true);
    expect(next(latches, '08:30', false).lastFeedTime).toBe('21:00');
  });

  it('is saved beside the feed size limits, only when off', () => {
    expect(buildFeedSizeNote({ breastfeedsCountForNextFeed: true })).toBeNull();
    const note = buildFeedSizeNote({ minFeedMl: 90, breastfeedsCountForNextFeed: false });
    expect(parseBreastfeedsCount(note)).toBe(false);
    expect(parseFeedSizeNote(note)).toEqual({ minFeedMl: 90, maxFeedMl: null });
    for (const n of [null, 'shake well', '{bad', '{"minFeedMl":90}']) expect(parseBreastfeedsCount(n)).toBe(true);
  });
});
