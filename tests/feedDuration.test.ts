import { describe, expect, it } from 'vitest';
import { buildDailyRoutineBucketMap, clusterFeedSessions, detectDefaultFeedingMethod } from '../src/utils/careInterpreter';
import type { RoutineRecord } from '../src/types';

const row = (id: number, time: string, ml: number, durationMin: number, method: string | null): RoutineRecord => ({
  id,
  created_at: `2026-03-10T${time}:00`,
  profile_id: 'p',
  date: '2026-03-10',
  time,
  emb_mL: ml > 0 ? ml : null,
  formula_mL: null,
  diaper: null,
  'diaper load': null,
  stool: null,
  name: null,
  remark: null,
  feed_duration_min: durationMin > 0 ? durationMin : null,
  feeding_method: method,
});

describe('feed duration is how long a feed took, not breastfeeding', () => {
  it('does not pick latch from a duration alone', () => {
    expect(detectDefaultFeedingMethod({ feedDurationMin: 20 })).toBe('');
    expect(detectDefaultFeedingMethod({ ebmMl: 90, feedDurationMin: 20 })).toBe('bottle');
  });

  it('counts only latch feeds as breastfeeds', () => {
    const recs = [row(1, '02:00', 0, 20, null), row(2, '06:00', 0, 15, 'latch'), row(3, '10:00', 120, 25, 'bottle')];
    const sessions = clusterFeedSessions(recs);
    expect(sessions.map((s) => s.hasBreastfeed)).toEqual([false, true, false]);
    expect(sessions.map((s) => s.hasUnmeasuredFeed)).toEqual([true, true, false]);
    const bucket = buildDailyRoutineBucketMap(recs).get('2026-03-10')!;
    expect(bucket.breastfeedCount).toBe(1);
    expect(bucket.breastfeedMin).toBe(15);
    expect(bucket.feedCount).toBe(3);
  });
});
