import { describe, expect, it } from 'vitest';
import type { RoutineRecord } from '../src/types';
import { restOfFeedMl } from '../src/utils/restOfFeed';

let id = 1;
const feed = (time: string, ml: number) =>
  ({ id: id++, created_at: '', date: '2026-12-21', time, emb_mL: null, formula_mL: ml, feeding_method: 'bottle' }) as unknown as RoutineRecord;
const at = (t: string) => new Date(`2026-12-21T${t}:00`).getTime();

describe('restOfFeedMl', () => {
  it('offers what is left of the usual feed after a small first bottle', () => {
    const recs = [feed('04:26', 165), feed('10:04', 65)];
    expect(restOfFeedMl(recs, 165, at('10:31'))).toBe(100);
    expect(restOfFeedMl(recs, 165, at('10:45'))).toBeNull();
  });
  it('is off after a full feed, a top-up, both bottles, or without a usual feed', () => {
    expect(restOfFeedMl([feed('10:04', 165)], 165, at('10:31'))).toBeNull();
    expect(restOfFeedMl([feed('17:51', 160), feed('19:00', 20)], 165, at('19:10'))).toBeNull();
    expect(restOfFeedMl([feed('10:04', 65), feed('10:31', 100)], 165, at('10:50'))).toBeNull();
    expect(restOfFeedMl([feed('10:04', 65)], null, at('10:31'))).toBeNull();
  });
  it('ignores feeds logged after the time in the form', () => {
    expect(restOfFeedMl([feed('10:04', 65), feed('14:00', 165)], 165, at('10:31'))).toBe(100);
  });
});
