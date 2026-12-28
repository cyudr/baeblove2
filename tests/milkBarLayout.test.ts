import { describe, expect, it } from 'vitest';
import { buildDailyRoutineBucketMap } from '../src/utils/careInterpreter';
import { breastfeedSlots, milkBarScale } from '../src/utils/milkBarLayout';
import type { RoutineRecord } from '../src/types';

const DAY = '2026-12-20';
const feed = (id: number, time: string, extra: Partial<RoutineRecord>) =>
  ({ id, date: DAY, time, created_at: `${DAY}T00:00:00Z`, name: 'Mum', ...extra }) as RoutineRecord;
const slotsOf = (rows: RoutineRecord[]) => breastfeedSlots(buildDailyRoutineBucketMap(rows).get(DAY)!);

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
      { atMl: 100, time: '11:00', durationMin: 12, withMl: 0, recordIds: [2], loggedBy: ['Mum'] },
      { atMl: 180, time: '17:00', durationMin: 9, withMl: 40, recordIds: [4, 5] },
    ]);
  });

  it('never makes a breastfeed out of a duration', () => {
    expect(slotsOf([feed(1, '08:00', { feed_duration_min: 25 })])).toEqual([]);
  });

  it('keeps room for the slots without overlapping the milk', () => {
    const scale = milkBarScale([{ atMl: 0 }, { atMl: 100 }, { atMl: 100 }], 200);
    const w = scale.slotPct;
    expect(scale.slotLeftPct(0)).toBe(0);
    expect(scale.startPct(0)).toBeCloseTo(w);
    expect(scale.slotLeftPct(1)).toBeCloseTo(scale.endPct(100));
    expect(scale.slotLeftPct(2)).toBeCloseTo(scale.endPct(100) + w);
    expect(scale.startPct(100)).toBeCloseTo(scale.endPct(100) + 2 * w);
    expect(scale.endPct(200)).toBeCloseTo(100);
  });

  it('is the plain millilitre scale on a day without breastfeeds', () => {
    const scale = milkBarScale([], 200);
    expect([scale.startPct(50), scale.endPct(50), scale.endPct(300)]).toEqual([25, 25, 100]);
  });

  it('leaves most of the bar to milk on a day with many breastfeeds', () => {
    const scale = milkBarScale(Array.from({ length: 12 }, () => ({ atMl: 0 })), 500);
    expect(scale.startPct(0)).toBeCloseTo(60);
  });
});
