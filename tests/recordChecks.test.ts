import { describe, expect, it } from 'vitest';
import { findRecordChecks, weightsInRemark } from '../src/utils/recordChecks';

const none = { growth: [], nursing: [], sleep: [], routine: [] };
const find = (records: object, right: string[] = []) => findRecordChecks({ ...none, ...records } as never, right);

describe('check records', () => {
  it('reads scale and clothes weights only when both are plainly in the remark', () => {
    expect(weightsInRemark('Raw 4.210kg, suit 0.085')).toEqual({ scaleKg: 4.21, clothesKg: 0.085 });
    expect(weightsInRemark('Raw-4.21kg with suit (0.085kg), bathed')).toEqual({ scaleKg: 4.21, clothesKg: 0.085 });
    expect(weightsInRemark('raw 4.210kg, blue suit 90g')).toEqual({ scaleKg: 4.21, clothesKg: 0.09 });
    expect(weightsInRemark('Clothes 0.085kg excluded, raw 4.210')).toEqual({ scaleKg: 4.21, clothesKg: 0.085 });
    expect(weightsInRemark('Raw 4.210kg with suit')).toBeNull();
    expect(weightsInRemark('raw 4.2, suit 0.08, bib 0.02')).toBeNull();
    expect(weightsInRemark('4.2 and 0.08')).toBeNull();
  });

  it('offers the weights of the remark and keeps the old ones for undo', () => {
    const row = { id: 1, date: '2026-02-01', time: '10:00:00', daily_weight: 4.125, raw_weight: 4.125, clothes_weight: 0, remark: 'Raw 4.210kg, suit 0.085' };
    const [c] = find({ growth: [row] });
    expect(c.fixes).toEqual([{ table: 'growth', id: 1, updates: { raw_weight: 4.21, clothes_weight: 0.085 }, before: { raw_weight: 4.125, clothes_weight: 0 } }]);
    expect(find({ growth: [{ ...row, raw_weight: 4.21, clothes_weight: 0.085 }] })).toEqual([]);
    expect(find({ growth: [row] }, [c.key])).toEqual([]);
  });

  it('shows two pumps at one minute, but not a left and a right one', () => {
    const pump = (id: string, side: string) => ({ id, date: '2026-02-01', time: '16:35', sessionType: 'expression', side, durationMin: 10, volumeMl: 2 });
    const [c] = find({ nursing: [pump('a', 'both'), pump('b', 'both')] });
    expect(c.fixes).toEqual([]);
    expect(find({ nursing: [pump('a', 'left'), pump('b', 'right')] })).toEqual([]);
  });

  it('ends a sleep where the next one starts, only for a short overlap', () => {
    const nap = (id: number, time: string, end: string) => ({ id, date: '2026-02-01', time, end_date: '2026-02-01', end_time: end, duration_min: 60 });
    const [c] = find({ sleep: [nap(1, '07:00:00', '08:01:00'), nap(2, '08:00:00', '09:00:00')] });
    expect(c.fixes[0].updates).toEqual({ end_date: '2026-02-01', end_time: '08:00:00', duration_min: 59 });
    expect(find({ sleep: [nap(1, '07:00:00', '08:00:00'), nap(2, '08:00:00', '09:00:00')] })).toEqual([]);
    expect(find({ sleep: [nap(1, '07:00:00', '09:00:00'), nap(2, '08:00:00', '10:00:00')] })[0].fixes).toEqual([]);
  });

  it('marks a breastfeed only when the remark says so', () => {
    const feed = (id: number, remark: string, more = {}) => ({ id, date: '2026-02-01', time: '12:00:00', feed_duration_min: 20, remark, feeding_method: null, ...more });
    const [c] = find({ routine: [feed(1, 'L/R breast'), feed(2, 'sleepy'), feed(3, 'breast milk'), feed(4, 'breast', { formula_mL: 30 }), feed(5, 'breast', { feeding_method: 'latch' })] });
    expect(c.fixes.map((f) => f.id)).toEqual([1]);
  });
});
