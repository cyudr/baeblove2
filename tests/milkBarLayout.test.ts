import { describe, expect, it } from 'vitest';
import { buildDailyRoutineBucketMap } from '../src/utils/careInterpreter';
import { layoutRowLabelPositions } from '../src/components/charts/routine/routineChartShared';
import { breastfeedSlots, milkBarItems, milkBarScale, milkFills, milkSlices } from '../src/utils/milkBarLayout';
import type { RoutineRecord } from '../src/types';

const DAY = '2026-12-20';
const feed = (id: number, time: string, extra: Partial<RoutineRecord>) =>
  ({ id, date: DAY, time, created_at: `${DAY}T00:00:00Z`, name: 'Mum', ...extra }) as RoutineRecord;
const itemsOf = (rows: RoutineRecord[]) => milkBarItems(buildDailyRoutineBucketMap(rows).get(DAY)!);
const slotsOf = (rows: RoutineRecord[]) => breastfeedSlots(itemsOf(rows));

describe('breastfeeds on the milk intake bar', () => {
  const day = [
    feed(1, '08:00', { formula_mL: 100 }),
    feed(2, '11:00', { feeding_method: 'latch', feed_duration_min: 12 }),
    feed(3, '14:00', { emb_mL: 80, feed_duration_min: 20 }),
    feed(4, '17:00', { feeding_method: 'latch', feed_duration_min: 9 }),
    feed(5, '17:15', { formula_mL: 40 }),
  ];

  it('places each breastfeed after the milk fed before it, alone or with a bottle', () => {
    expect(slotsOf(day)).toMatchObject([
      { atMl: 100, time: '11:00', durationMin: 12, recordIds: [2], loggedBy: ['Mum'] },
      { atMl: 180, time: '17:00', durationMin: 9, recordIds: [4] },
    ]);
  });

  it('gives a bottle and a breastfeed of the same feed each their own time and place', () => {
    const items = itemsOf([
      feed(1, '09:06', { formula_mL: 150 }),
      feed(2, '11:10', { emb_mL: 3 }),
      feed(3, '11:33', { feeding_method: 'latch', feed_duration_min: 30 }),
      feed(4, '17:25', { feeding_method: 'latch', feed_duration_min: 18 }),
      feed(5, '17:52', { formula_mL: 165 }),
    ]).map((i) => (i.kind === 'milk' ? [i.slice.time, i.slice.startMl, i.slice.endMl] : [i.slot.time, `${i.slot.durationMin} min`]));
    expect(items).toEqual([
      ['09:06', 0, 150],
      ['11:10', 150, 153],
      ['11:33', '30 min'],
      ['17:25', '18 min'],
      ['17:52', 153, 318],
    ]);
  });

  it('colours each bottle by its own milk, in time order', () => {
    const slices = milkSlices(
      itemsOf([
        feed(1, '08:00', { formula_mL: 100 }),
        feed(2, '11:10', { emb_mL: 50 }),
        feed(3, '11:33', { feeding_method: 'latch', feed_duration_min: 30 }),
        feed(4, '15:00', { emb_mL: 20, formula_mL: 30 }),
      ])
    );
    const fills = milkFills(slices, milkBarScale([], 200));
    expect(fills.map((f) => [f.milk, f.time, f.ml, Math.round(f.leftPct), Math.round(f.widthPct)])).toEqual([
      ['formula', '08:00', 100, 0, 50],
      ['ebm', '11:10', 50, 50, 25],
      ['ebm', '15:00', 20, 75, 10],
      ['formula', '15:00', 30, 85, 15],
    ]);
  });

  it('keeps labels in order, apart, and as near their slices as they can be', () => {
    const at = (anchors: number[]) =>
      [...layoutRowLabelPositions(anchors.map((anchorPct, i) => ({ id: String(i), anchorPct })), 13).values()];
    expect(at([20, 50, 80])).toEqual([20, 50, 80]);
    expect(at([40, 44])).toEqual([35.5, 48.5]);
    expect(at([1, 3])).toEqual([5, 18]);
    expect(at([97, 99])).toEqual([82, 95]);
  });

  it('never makes a breastfeed out of a duration', () => {
    expect(slotsOf([feed(1, '08:00', { feed_duration_min: 25 })])).toEqual([]);
  });

  it('keeps room for the slots without overlapping the milk', () => {
    const slots = [{ atMl: 0, durationMin: 10 }, { atMl: 100, durationMin: 20 }, { atMl: 100, durationMin: 30 }];
    const scale = milkBarScale(slots, 200);
    expect(scale.slotLeftPct(0)).toBe(0);
    expect(scale.startPct(0)).toBeCloseTo(scale.slotPct(0));
    expect(scale.slotLeftPct(1)).toBeCloseTo(scale.endPct(100));
    expect(scale.slotLeftPct(2)).toBeCloseTo(scale.endPct(100) + scale.slotPct(1));
    expect(scale.startPct(100)).toBeCloseTo(scale.endPct(100) + scale.slotPct(1) + scale.slotPct(2));
    expect(scale.endPct(200)).toBeCloseTo(100);
  });

  it('draws a longer breastfeed wider, also on a crowded day', () => {
    const quiet = milkBarScale([10, 20].map((durationMin) => ({ atMl: 0, durationMin })), 500);
    expect(quiet.slotPct(1)).toBeGreaterThan(quiet.slotPct(0));
    const busy = milkBarScale(Array.from({ length: 14 }, (_, i) => ({ atMl: 0, durationMin: i % 2 ? 20 : 10 })), 500);
    expect(busy.slotPct(1)).toBeGreaterThan(busy.slotPct(0));
  });

  it('is the plain millilitre scale on a day without breastfeeds', () => {
    const scale = milkBarScale([], 200);
    expect([scale.startPct(50), scale.endPct(50), scale.endPct(300)]).toEqual([25, 25, 100]);
  });

  it('leaves most of the bar to milk on a day with many breastfeeds', () => {
    const scale = milkBarScale(Array.from({ length: 12 }, () => ({ atMl: 0, durationMin: 25 })), 500);
    expect(scale.startPct(0)).toBeCloseTo(60);
  });
});
