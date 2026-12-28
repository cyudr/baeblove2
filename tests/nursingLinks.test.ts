import { describe, expect, it } from 'vitest';
import { followSessionEdit, linkedRoutineRow, removeFeedFromRow, routineFeedFor, sessionsInRoutine } from '../src/lib/nursingLinks';
import type { BreastfeedingSession, RoutineRecord } from '../src/types';

const latch = (over: Partial<BreastfeedingSession> = {}): BreastfeedingSession => ({
  id: 'nursing-7', dbId: 7, profileId: 'p1', date: '2026-12-27', time: '09:00', sessionType: 'latch', side: 'left', durationMin: 12, loggedBy: 'Mum', ...over,
});
const fresh = (over: Partial<BreastfeedingSession> = {}) =>
  latch({ sessionType: 'expression', method: 'pump', storageLocation: 'fed-fresh', volumeMl: 60, ...over });
const row = (over: Partial<RoutineRecord> = {}): RoutineRecord => ({
  id: 1, created_at: '2026-12-27T01:00:00Z', profile_id: '101', date: '2026-12-27', time: '09:00:00', emb_mL: null, formula_mL: null,
  diaper: null, 'diaper load': null, stool: null, name: 'Mum', remark: 'Latch (Left)', feed_duration_min: 12, feeding_method: 'latch', ...over,
});

describe('nursing sessions and their feed in Routine', () => {
  it('builds a linked feed for a latch and for milk fed fresh only', () => {
    expect(routineFeedFor(latch(), 7, 'p1')).toMatchObject({ feed_duration_min: 12, feeding_method: 'latch', linked_table: 'nursing', linked_id: 7, remark: 'Latch (Left)' });
    expect(routineFeedFor(fresh(), 7, 'p1')).toMatchObject({ emb_mL: 60, feeding_method: 'bottle', remark: 'Fresh EBM' });
    expect(routineFeedFor(fresh({ storageLocation: 'fridge' }), 7, 'p1')).toBeNull();
    expect(routineFeedFor(latch(), undefined, 'p1')).not.toHaveProperty('linked_id');
  });

  it('finds the feed by its link, else by time and kind', () => {
    const linked = row({ id: 2, time: '11:30', linked_table: 'nursing', linked_id: 7 });
    expect(linkedRoutineRow(latch(), [row(), linked])?.id).toBe(2);
    expect(linkedRoutineRow(latch(), [row()])?.id).toBe(1);
    expect(linkedRoutineRow(latch(), [row({ time: '09:01' })])).toBeNull();
    expect(linkedRoutineRow(latch(), [row({ feeding_method: 'bottle', feed_duration_min: null, emb_mL: 60 })])).toBeNull();
    // Linked to another session at the same time.
    expect(linkedRoutineRow(latch(), [row({ linked_table: 'nursing', linked_id: 8 })])).toBeNull();
    expect(linkedRoutineRow(fresh(), [row({ feeding_method: 'bottle', emb_mL: 60, remark: 'Fresh EBM · x' })])?.id).toBe(1);
    expect(linkedRoutineRow(fresh(), [row({ feeding_method: 'bottle', emb_mL: 60, remark: 'Fridge' })])).toBeNull();
    expect([...sessionsInRoutine([latch(), latch({ id: 'nursing-9', dbId: 9, time: '15:00' })], [row()])]).toEqual(['nursing-7']);
  });

  it('follows an edit, but not over a value changed in Routine', () => {
    const after = latch({ time: '08:45', durationMin: 20 });
    expect(followSessionEdit(latch(), after, row())).toEqual({ date: '2026-12-27', time: '08:45', feed_duration_min: 20, linked_table: 'nursing', linked_id: 7 });
    expect(followSessionEdit(latch(), after, row({ feed_duration_min: 15, linked_table: 'nursing', linked_id: 7 }))).toEqual({ date: '2026-12-27', time: '08:45' });
    expect(followSessionEdit(latch(), latch({ side: 'both' }), row())).toMatchObject({ remark: 'Latch (Both)' });
    expect(followSessionEdit(latch(), latch(), row())).toBeNull();
  });

  it('deletes a plain feed and keeps what else is on the row', () => {
    expect(removeFeedFromRow(latch(), row())).toBe('delete');
    expect(removeFeedFromRow(latch(), row({ diaper: 'Wet', remark: 'Latch (Left) · sleepy' }))).toEqual({
      feed_duration_min: null, feeding_method: null, remark: 'sleepy', linked_table: null, linked_id: null,
    });
    const mixed = removeFeedFromRow(fresh(), row({ emb_mL: 60, formula_mL: 30, feeding_method: 'bottle', remark: 'Fresh EBM' }));
    expect(mixed).toEqual({ emb_mL: null, remark: null, linked_table: null, linked_id: null });
  });
});
