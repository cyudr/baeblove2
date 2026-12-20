import { describe, expect, it } from 'vitest';
import { applyMilkPlanEdits, planTimeMs } from '../src/utils/milkPlan';

const day = '2026-12-19';
const at = (hhmm: string) => planTimeMs(day, hhmm) as number;
const suggested = [
  { atMs: at('12:00'), volumeMl: 100 },
  { atMs: at('15:00'), volumeMl: 100 },
  { atMs: at('18:00'), volumeMl: 100 },
];
const opts = { replaceWithinMin: 90 };

describe('applyMilkPlanEdits', () => {
  it('keeps the suggestion when nothing was changed', () => {
    const out = applyMilkPlanEdits(suggested, [], day, 300, opts);
    expect(out.map((s) => s.volumeMl)).toEqual([100, 100, 100]);
    expect(out.every((s) => !s.edited)).toBe(true);
  });

  it('replaces the nearby suggested feed and shares the rest', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:30', ml: 140 }], day, 300, opts);
    expect(out.map((s) => [s.atMs, s.volumeMl, s.edited])).toEqual([
      [at('12:00'), 80, false],
      [at('15:30'), 140, true],
      [at('18:00'), 80, false],
    ]);
  });

  it('a skipped feed (0 mL) is hidden and the others take its share', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 0 }], day, 300, opts);
    expect(out.map((s) => s.volumeMl)).toEqual([150, 150]);
  });

  it('never gives a suggested feed more than the per-feed maximum', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 0 }], day, 300, { ...opts, maxPerFeedMl: 120 });
    expect(out.map((s) => s.volumeMl)).toEqual([120, 120]);
  });

  it('rounds suggested amounts to the given step', () => {
    const out = applyMilkPlanEdits(suggested, [{ time: '15:00', ml: 97 }], day, 300, { ...opts, roundTo: 5 });
    expect(out.map((s) => s.volumeMl)).toEqual([100, 97, 100]);
  });

  it('ignores a change with a bad time', () => {
    expect(planTimeMs(day, '25:00')).toBeNull();
    const out = applyMilkPlanEdits(suggested, [{ time: 'xx', ml: 50 }], day, 300, opts);
    expect(out).toHaveLength(3);
  });
});

import { applyPlanToNextFeed, planTodayFeeds } from '../src/utils/milkPlan';
import type { NextFeedRecommendation } from '../src/utils/careInterpreter';

describe('the Next feed card and the Milk intake bar use one plan', () => {
  const rec = {
    recommendedTimestampMs: at('12:00'),
    recommendedTime: '12:00',
    recommendedDate: day,
    isToday: true,
    isTomorrow: false,
    isDue: false,
    subsequentIntervalMin: 180,
    recommendedMl: 110,
  } as unknown as NextFeedRecommendation;
  const base = {
    rec,
    todayYmd: day,
    totalMl: 300,
    targetMl: 600,
    recommendedFeedMl: 100,
    perFeedMaxMl: 150,
    loggedTimes: ['06:00', '09:00'],
  };

  it('first planned feed is the suggestion when nothing was changed', () => {
    const plan = planTodayFeeds({ ...base, edits: [] });
    expect(plan.slots[0]).toMatchObject({ atMs: at('12:00'), volumeMl: 110, edited: false });
    expect(applyPlanToNextFeed(rec, plan, at('10:00'))).toBe(rec);
  });

  it('a changed next feed overrides the suggestion on the card', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '12:30', ml: 140 }] });
    expect(plan.slots[0]).toMatchObject({ atMs: at('12:30'), volumeMl: 140, edited: true });
    const next = applyPlanToNextFeed(rec, plan, at('10:00'));
    expect(next).toMatchObject({ recommendedTime: '12:30', recommendedMl: 140, planned: true, isDue: false });
  });

  it('skipping the next feed moves the card to the following planned feed', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '12:00', ml: 0 }] });
    const next = applyPlanToNextFeed(rec, plan, at('10:00'));
    expect(next?.recommendedTime).toBe('15:00');
  });

  it('a change within an hour of a feed logged since is taken as that feed', () => {
    const plan = planTodayFeeds({ ...base, loggedTimes: ['06:00', '12:10'], edits: [{ time: '12:30', ml: 140 }] });
    expect(plan.activeEdits).toHaveLength(0);
  });
});

describe('planned next feed keeps the gap from the last feed', () => {
  it('shows the gap to the planned time', () => {
    const rec = {
      recommendedTimestampMs: at('12:00'),
      recommendedTime: '12:00',
      recommendedDate: day,
      subsequentIntervalMin: 180,
      recommendedMl: 110,
      lastFeedDate: day,
      lastFeedTime: '09:00',
      gapFromLastLabel: '3 h gap',
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: day, totalMl: 300, targetMl: 600, recommendedFeedMl: 100, perFeedMaxMl: 150,
      loggedTimes: ['09:00'], edits: [{ time: '12:30', ml: 140 }],
    });
    const next = applyPlanToNextFeed(rec, plan, at('10:00'));
    expect(next?.gapFromLastLabel).toMatch(/^3 h 30 min gap$/);
  });
});

import { countLoggedFeeds, planForNextFeed, planNextDayFeeds } from '../src/utils/milkPlan';

describe('the projection starts with the Next feed card', () => {
  const tomorrow = '2026-12-20';
  const atT = (hhmm: string) => planTimeMs(tomorrow, hhmm) as number;
  const rec = {
    recommendedTimestampMs: atT('01:35'),
    recommendedTime: '01:35',
    recommendedDate: tomorrow,
    subsequentIntervalMin: 210,
    recommendedMl: 80,
    lastFeedDate: day,
    lastFeedTime: '22:00',
  } as unknown as NextFeedRecommendation;
  const usual = ['02:00', '05:30', '09:00', '12:30', '16:00', '19:30'].map((time) => ({ time, volumeMl: 85 }));

  it('tomorrow starts with the next feed after midnight', () => {
    const slots = planNextDayFeeds(usual, rec, [], tomorrow, 510, { roundTo: 5 });
    expect(slots[0]).toMatchObject({ atMs: atT('01:35'), volumeMl: 80, edited: false });
    expect(slots.some((s) => s.atMs === atT('02:00'))).toBe(false);
  });

  it('a change by hand near the next feed still wins', () => {
    const slots = planNextDayFeeds(usual, rec, [{ time: '01:50', ml: 100 }], tomorrow, 510, { roundTo: 5 });
    expect(slots[0]).toMatchObject({ atMs: atT('01:50'), volumeMl: 100, edited: true });
  });

  it('the card follows a change on tomorrow when the next feed is after midnight', () => {
    const plan = planForNextFeed({
      rec, todayYmd: day, totalMl: 600, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 110,
      loggedTimes: ['22:00'], edits: [], nextDayEdits: [{ time: '01:50', ml: 100 }],
    });
    expect(applyPlanToNextFeed(rec, plan, at('23:00'))).toMatchObject({ recommendedTime: '01:50', recommendedMl: 100 });
  });

  it('today keeps the next feed on the bar even when the day total is reached', () => {
    const todayRec = { ...rec, recommendedTimestampMs: at('22:30'), recommendedTime: '22:30', recommendedDate: day } as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec: todayRec, todayYmd: day, totalMl: 600, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 110,
      loggedTimes: ['19:30'], edits: [],
    });
    expect(plan.slots).toEqual([{ atMs: at('22:30'), volumeMl: 80, edited: false, feedNumber: 2 }]);
  });
});

describe('feeds per day from the milk formula settings', () => {
  const tomorrow = '2026-12-20';
  const atT = (hhmm: string) => planTimeMs(tomorrow, hhmm) as number;
  const rec = {
    recommendedTimestampMs: atT('01:35'),
    recommendedTime: '01:35',
    recommendedDate: tomorrow,
    subsequentIntervalMin: 210,
    recommendedMl: 80,
    lastFeedDate: day,
    lastFeedTime: '22:00',
  } as unknown as NextFeedRecommendation;
  const usual = ['02:00', '05:30', '09:00', '12:30', '16:00'].map((time) => ({ time, volumeMl: 85 }));

  it('tomorrow plans exactly feeds per day, the next feed first', () => {
    const slots = planNextDayFeeds(usual, rec, [], tomorrow, 580, { roundTo: 5, feedsPerDay: 7 });
    expect(slots).toHaveLength(7);
    expect(slots[0]).toMatchObject({ atMs: atT('01:35'), volumeMl: 80, edited: false });
    expect(slots[1].atMs - slots[0].atMs).toBe(192 * 60_000);
    expect(slots.slice(1).every((s) => s.volumeMl === 85)).toBe(true);
  });

  it('today before its first feed keeps feeds per day', () => {
    const plan = planTodayFeeds({
      rec, todayYmd: tomorrow, totalMl: 0, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 120,
      loggedTimes: [], edits: [], feedsPerDay: 6,
    });
    expect(plan.slots).toHaveLength(6);
    expect(plan.slots[0]).toMatchObject({ atMs: atT('01:35'), volumeMl: 80 });
  });

  it('after the first feed of the day the plan adjusts as before', () => {
    const plan = planTodayFeeds({
      rec, todayYmd: tomorrow, totalMl: 90, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 120,
      loggedTimes: ['00:10'], edits: [], feedsPerDay: 6,
    });
    const fallback = planTodayFeeds({
      rec, todayYmd: tomorrow, totalMl: 90, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 120,
      loggedTimes: ['00:10'], edits: [],
    });
    expect(plan.slots).toEqual(fallback.slots);
  });
});

describe('a logged feed uses up the planned feed', () => {
  const rec = {
    recommendedTimestampMs: at('21:40'), recommendedTime: '21:40', recommendedDate: day,
    subsequentIntervalMin: 210, recommendedMl: 90, lastFeedDate: day, lastFeedTime: '18:40',
  } as unknown as NextFeedRecommendation;
  const base = { rec, todayYmd: day, totalMl: 450, targetMl: 600, recommendedFeedMl: 90, perFeedMaxMl: 120, loggedTimes: ['16:00', '18:40'] };

  it('a feed logged before the planned time, after it was saved, replaces it', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '19:30', ml: 120, savedAt: at('15:00') }] });
    expect(plan.activeEdits).toEqual([]);
    expect(plan.slots[0]).toMatchObject({ atMs: at('21:40'), volumeMl: 90, edited: false });
  });

  it('a plan saved after the feed was logged stays', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '20:20', ml: 60, savedAt: at('19:30') }] });
    expect(plan.slots[0]).toMatchObject({ atMs: at('20:20'), volumeMl: 60, edited: true });
  });

  it('a plan far after the logged feed stays', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '22:30', ml: 100, savedAt: at('15:00') }] });
    expect(plan.slots.some((s) => s.edited && s.atMs === at('22:30'))).toBe(true);
  });
});

describe('planned changes follow the feed number', () => {
  const rec = {
    recommendedTimestampMs: at('21:40'), recommendedTime: '21:40', recommendedDate: day,
    subsequentIntervalMin: 210, recommendedMl: 90, lastFeedDate: day, lastFeedTime: '18:40',
  } as unknown as NextFeedRecommendation;
  const base = { rec, todayYmd: day, totalMl: 450, targetMl: 600, recommendedFeedMl: 90, perFeedMaxMl: 120 };
  const five = ['02:00', '05:30', '09:00', '12:30', '16:00'];

  it('feed 6 planned for 21:00 is used up once a sixth feed is logged, even much earlier', () => {
    const plan = planTodayFeeds({ ...base, loggedTimes: [...five, '17:00'], edits: [{ time: '21:00', ml: 120, seq: 6 }] });
    expect(plan.activeEdits).toEqual([]);
    expect(plan.slots[0]).toMatchObject({ atMs: at('21:40'), edited: false, feedNumber: 7 });
  });

  it('feed 7 stays planned when only six feeds are logged', () => {
    const plan = planTodayFeeds({ ...base, loggedTimes: [...five, '17:00'], edits: [{ time: '21:00', ml: 120, seq: 7 }] });
    expect(plan.slots[0]).toMatchObject({ atMs: at('21:00'), volumeMl: 120, edited: true, feedNumber: 7 });
  });

  it('a top-up within the merge gap does not count as another feed', () => {
    expect(countLoggedFeeds(day, ['16:00', '16:20', '19:00'])).toBe(2);
  });
});
