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

  it('keeps a breastfeed apart from a bottle in the same feed', () => {
    const recs = [row(1, '11:10', 3, 5, 'bottle'), row(2, '11:33', 0, 30, 'latch')];
    const bucket = buildDailyRoutineBucketMap(recs).get('2026-03-10')!;
    expect(bucket.feedCount).toBe(1);
    expect(bucket.ebmMl).toBe(3);
    expect(bucket.breastfeedCount).toBe(1);
    expect(bucket.breastfeedMin).toBe(30);
    expect(bucket.feedEntries[0]).toMatchObject({
      milkTime: '11:10', durationMin: 35, breastfeeds: [{ time: '11:33', durationMin: 30 }],
    });
  });

  it('starts the milk of a feed after its breastfeed when that came first', () => {
    const recs = [row(1, '11:00', 0, 10, 'latch'), row(2, '11:15', 60, 12, 'bottle')];
    expect(buildDailyRoutineBucketMap(recs).get('2026-03-10')!.feedEntries[0]).toMatchObject({ time: '11:00', milkTime: '11:15' });
  });
});
