import { describe, expect, it } from 'vitest';
import { buildDailyRoutineBucketMap } from '../src/utils/careInterpreter';
import type { RoutineRecord } from '../src/types';

const row = (id: number, diaper: string | null, stool: string | null): RoutineRecord => ({
  id,
  created_at: '2026-12-18T00:00:00Z',
  profile_id: 'p1',
  date: '2026-12-18',
  time: '08:00:00',
  emb_mL: null,
  formula_mL: null,
  diaper,
  'diaper load': 1,
  stool,
  name: null,
  remark: null,
  feed_duration_min: null,
  feeding_method: null,
});

describe('stool colour counts for the Diapers trend', () => {
  it('counts every logged stool colour and leaves wet-only diapers out', () => {
    const bucket = buildDailyRoutineBucketMap([
      row(1, 'Wet', null),
      row(2, 'Dirty', 'Y'),
      row(3, 'Wet', 'yellow'),
      row(4, 'Mixed', 'BR'),
      row(5, 'Dirty', null),
      row(6, null, 'P'),
    ]).get('2026-12-18')!;
    expect(bucket.wetDiapers).toBe(1);
    expect(bucket.stoolByColour).toEqual({ Y: 2, BR: 1, '': 1, P: 1 });
    expect(bucket.totalDiapers).toBe(6);
  });
});
