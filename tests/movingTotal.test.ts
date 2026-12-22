import { describe, expect, it } from 'vitest';
import type { MealRecord, RoutineRecord } from '../src/types';
import { buildFullness, buildMovingTotal, fitAxis, mealAmounts, milkAmounts } from '../src/utils/movingTotal';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
let id = 1;
const feed = (day: number, time: string, ebm: number | null, formula: number | null, extra: Partial<RoutineRecord> = {}) =>
  ({ id: id++, created_at: '', date: `2026-12-${String(day).padStart(2, '0')}`, time: `${time}:00`, emb_mL: ebm, formula_mL: formula, ...extra }) as RoutineRecord;

const buildMovingMilk = (records: RoutineRecord[], windowMs: number, now: number) => buildMovingTotal(milkAmounts(records), windowMs, now);

describe('buildMovingTotal', () => {
  const records = [
    feed(11, '02:00', null, 70),
    feed(10, '08:00', 100, null),
    feed(10, '20:00', 40.5, 50),
    feed(11, '09:00', null, null, { feed_duration_min: 20 }),
  ];
  const milk = buildMovingMilk(records, DAY, at(12, 12));

  it('adds up the 24 hours before a moment, across midnight', () => {
    expect(milk.at(at(11, 3))).toEqual({ parts: [140.5, 120], total: 260.5 });
  });

  it('counts a feed from its own minute and drops it exactly 24 hours later', () => {
    expect(milk.at(at(10, 8)).total).toBe(100);
    expect(milk.at(at(11, 7, 59)).total).toBe(260.5);
    expect(milk.at(at(11, 8)).total).toBe(160.5);
    expect(milk.at(at(12, 2)).total).toBe(0);
  });

  it('starts once 24 hours of records are behind it', () => {
    expect(milk.startMs).toBe(at(11, 8));
    expect(buildMovingMilk([], DAY, at(12, 12)).startMs).toBeNull();
  });

  it('averages the moving total over a stretch of time', () => {
    // 260.5 mL until 08:00, then 160.5 mL.
    expect(milk.mean(at(11, 6), at(11, 10))).toBe(210.5);
    expect(milk.mean(at(9, 0), at(9, 12))).toBe(0);
  });

  it('leaves out feeds dated later than now', () => {
    expect(buildMovingMilk(records, DAY, at(10, 21)).at(at(10, 21)).total).toBe(190.5);
    expect(buildMovingMilk(records, DAY, at(10, 12)).steps).toEqual([{ at: at(10, 8), total: 100 }]);
  });

  it('counts meals, with or without an amount or a time', () => {
    const meal = (time: string | null, amount: string | null) =>
      ({ date: '2026-12-10', time, amount, created_at: new Date(2026, 11, 10, 18, 5).toISOString() }) as MealRecord;
    const meals = buildMovingTotal(mealAmounts([meal('12:30:00', 'Half portion'), meal(null, null)]), DAY, at(12, 12));
    expect(meals.at(at(10, 13)).total).toBe(1);
    expect(meals.at(at(10, 19)).total).toBe(2);
    expect(meals.at(at(11, 13)).total).toBe(1);
  });
});

describe('fitAxis', () => {
  it('fits round labels around the values instead of starting at zero', () => {
    expect(fitAxis([662, 1010, 1200], 50)).toEqual([600, 800, 1000, 1200]);
    expect(fitAxis([712, 760], 50)).toEqual([700, 750, 800]);
    expect(fitAxis([180, 1200], 50)).toEqual([0, 300, 600, 900, 1200]);
    // A second axis on the same grid lines.
    expect(fitAxis([180, 780], 50, 4)).toEqual([0, 200, 400, 600, 800]);
    expect(fitAxis([420, 450], 50, 3)).toEqual([400, 450, 500, 550]);
    expect(fitAxis([1, 3], 1)).toEqual([1, 2, 3]);
  });

  it('gives a flat line room and never goes below zero', () => {
    expect(fitAxis([2, 2], 1)).toEqual([1, 2, 3]);
    expect(fitAxis([800], 50)).toEqual([750, 800, 850]);
    expect(fitAxis([0.4], 1)).toEqual([0, 1]);
    expect(fitAxis([], 50)).toEqual([0, 50, 100, 150, 200]);
  });
});

describe('buildFullness', () => {
  const milk = milkAmounts([feed(10, '08:00', 100, null), feed(10, '20:00', null, 100)]);
  const stools = [
    { ts: at(10, 12), share: 0.4 },
    { ts: at(10, 22), share: 0.5 },
  ];
  const full = buildFullness(milk, stools, DAY, at(12, 12));

  it('drops at each stool by its share of the milk before it', () => {
    expect(full.at(at(10, 9))).toBe(100);
    expect(full.at(at(10, 12))).toBe(60);
    // The later feed is not touched by the first stool.
    expect(full.at(at(10, 21))).toBe(160);
    expect(full.at(at(10, 22))).toBe(80);
  });

  it('forgets milk older than 24 hours and averages over time', () => {
    expect(full.at(at(11, 9))).toBe(50);
    expect(full.at(at(11, 21))).toBe(0);
    // 100 mL until 12:00, then 60 mL.
    expect(full.mean(at(10, 11), at(10, 13))).toBe(80);
  });

  it('equals the 24-hour total without stool', () => {
    const total = buildMovingTotal(milk, DAY, at(12, 12));
    const noStool = buildFullness(milk, [], DAY, at(12, 12));
    for (const t of [at(10, 9), at(10, 21), at(11, 9)]) expect(noStool.at(t)).toBe(total.at(t).total);
  });
});
