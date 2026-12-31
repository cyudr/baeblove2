import { describe, expect, it } from 'vitest';
import { planTimeMs } from '../src/utils/milkPlan';

const day = '2026-12-19';
const at = (hhmm: string) => planTimeMs(day, hhmm) as number;
it('a planned time that is not a clock time is ignored', () => {
  expect(planTimeMs(day, '25:00')).toBeNull();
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
    expect(slots[1].atMs - slots[0].atMs).toBe(210 * 60_000);
    expect(slots.slice(1).every((s) => s.volumeMl === 85)).toBe(true);
  });

  it('today before its first feed keeps at least feeds per day, more when hours are left', () => {
    const plan = planTodayFeeds({
      rec, todayYmd: tomorrow, totalMl: 0, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 120,
      loggedTimes: [], edits: [], feedsPerDay: 6,
    });
    // 01:35 then every 210 min: the sixth is at 19:05, so a seventh fits at 22:35.
    expect(plan.slots).toHaveLength(7);
    expect(plan.slots[0]).toMatchObject({ atMs: atT('01:35'), volumeMl: 80 });
  });

  it('after the first feed, as many feeds as fit at the gap share what is left (Dec 21 2026)', () => {
    const plan = planTodayFeeds({
      rec, todayYmd: tomorrow, totalMl: 90, targetMl: 560, recommendedFeedMl: 90, perFeedMaxMl: 120,
      loggedTimes: ['00:10'], edits: [], feedsPerDay: 6,
    });
    // 01:35 then every 210 min to 22:35: 7 feeds, the other six share 390 mL (65 each).
    expect(plan.slots).toHaveLength(7);
    expect(plan.slots.slice(1).every((s) => s.volumeMl === 65)).toBe(true);
    expect(plan.slots[0]).toMatchObject({ atMs: atT('01:35'), volumeMl: 80, feedNumber: 2 });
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

describe('audit: planned feeds by feed number (Dec 20 2026)', () => {
  const d = '2026-12-20';
  const t = (hhmm: string) => planTimeMs(d, hhmm) as number;
  const rec = {
    recommendedTimestampMs: t('20:53'), recommendedTime: '20:53', recommendedDate: d,
    subsequentIntervalMin: 180, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '17:33',
  } as unknown as NextFeedRecommendation;
  const base = {
    rec, todayYmd: d, totalMl: 635, targetMl: 968, recommendedFeedMl: 160, perFeedMaxMl: 200,
    loggedTimes: ['04:43', '09:35', '14:08', '17:33'], feedsPerDay: 6,
  };

  it('moving the next feed (feed 5) to 23:30 replaces it, no leftover feed before it', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '23:30', ml: 160, seq: 5 }] });
    expect(plan.slots).toEqual([{ atMs: t('23:30'), volumeMl: 160, edited: true, feedNumber: 5 }]);
    expect(applyPlanToNextFeed(rec, plan, t('19:29'))).toMatchObject({ recommendedTime: '23:30', recommendedMl: 160, planned: true });
  });

  it('an older change without a feed number never leaves a tiny feed', () => {
    const plan = planTodayFeeds({ ...base, edits: [{ time: '23:30', ml: 160 }] });
    expect(plan.slots.map((s) => [s.volumeMl, s.edited])).toEqual([[160, false], [160, true]]);
  });

  it('no tiny last feed when little is left after the next feed', () => {
    const plan = planTodayFeeds({ ...base, totalMl: 790, edits: [] });
    expect(plan.slots.map((s) => s.volumeMl)).toEqual([160]);
  });

  it('skipping feed 5 leaves feed 6 at its own time', () => {
    const plan = planTodayFeeds({ ...base, totalMl: 500, edits: [{ time: '20:53', ml: 0, seq: 5 }] });
    // Feed 6 keeps its own time (the full 3 hour gap) and number.
    expect(plan.slots[0]).toMatchObject({ atMs: t('23:53'), edited: false, feedNumber: 6 });
  });

  it('moving feed 5 an hour earlier moves feed 6 an hour earlier too', () => {
    const plan = planTodayFeeds({ ...base, totalMl: 500, edits: [{ time: '19:53', ml: 150, seq: 5 }] });
    expect(plan.slots.map((s) => s.atMs)).toEqual([t('19:53'), t('22:53')]);
    expect(plan.slots[1].volumeMl).toBeGreaterThanOrEqual(80);
  });

  it('a change for tomorrow feed 2 replaces the second planned feed', () => {
    const tm = '2026-12-21';
    const usual = ['02:00', '06:00', '10:00', '14:00', '18:00', '22:00'].map((time) => ({ time, volumeMl: 160 }));
    const slots = planNextDayFeeds(usual, rec, [{ time: '07:00', ml: 120, seq: 2 }], tm, 960, { roundTo: 5 });
    expect(slots).toHaveLength(6);
    expect(slots[1]).toMatchObject({ atMs: planTimeMs(tm, '07:00'), volumeMl: 120, edited: true });
    expect(slots.filter((s) => !s.edited).every((s) => s.volumeMl === 170)).toBe(true);
  });
});

describe('a long learned gap after the first feed (Dec 21 2026)', () => {
  const d = '2026-12-21';
  const t = (h: string) => planTimeMs(d, h) as number;
  it('adds a feed, a little closer together, when the milk left does not fit', () => {
    const rec = {
      recommendedTimestampMs: t('09:00'), recommendedTime: '09:00', recommendedDate: d,
      subsequentIntervalMin: 300, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '04:30',
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: d, totalMl: 160, targetMl: 968, recommendedFeedMl: 138, perFeedMaxMl: 184,
      loggedTimes: ['04:30'], edits: [], feedsPerDay: 6,
    });
    // At 300 min two more feeds fit, 324 mL each, and three would still be 216 mL (max 184), short
    // of the target. Four fit 217 min apart (at least 75% of 24 h ÷ 6), and reach it (Dec 22 2026).
    expect(plan.slots.map((s) => s.atMs)).toEqual(['09:00', '12:37', '16:14', '19:51', '23:28'].map(t));
    expect(plan.slots.map((s) => s.feedNumber)).toEqual([2, 3, 4, 5, 6]);
    expect(plan.slots.reduce((sum, s) => sum + s.volumeMl, 0)).toBe(808);
  });

  it('a treat does not use up one of the day\'s feeds (owner, Dec 21 2026)', () => {
    const rec = {
      recommendedTimestampMs: t('09:00'), recommendedTime: '09:00', recommendedDate: d,
      subsequentIntervalMin: 180, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '06:00',
      treatStartMs: [t('07:00')],
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: d, totalMl: 185, targetMl: 968, recommendedFeedMl: 138, perFeedMaxMl: 184,
      loggedTimes: ['06:00', '07:00'], edits: [], feedsPerDay: 6,
    });
    expect(plan.slots).toHaveLength(5);
    expect(plan.slots.map((s) => s.feedNumber)).toEqual([2, 3, 4, 5, 6]);
  });

  it('never squeezes below 75% of the gap (owner screenshot, Dec 21 2026)', () => {
    const rec = {
      recommendedTimestampMs: t('11:28'), recommendedTime: '11:28', recommendedDate: d,
      subsequentIntervalMin: 205, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '07:28',
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: d, totalMl: 230, targetMl: 968, recommendedFeedMl: 138, perFeedMaxMl: 158,
      loggedTimes: ['04:26', '07:28'], edits: [], feedsPerDay: 7,
    });
    const gaps = plan.slots.slice(1).map((s, i) => (s.atMs - plan.slots[i].atMs) / 60_000);
    // Three more at 205 min would be 192 mL each (max 158), so a fourth is added 180 min apart.
    expect(gaps.every((g) => g === 180)).toBe(true);
    expect(plan.slots.map((s) => s.atMs)).toEqual(['11:28', '14:28', '17:28', '20:28', '23:28'].map(t));
    expect(plan.slots.slice(1).every((s) => s.volumeMl <= 158)).toBe(true);
  });

  it('a feed moved earlier by hand makes room for one more before midnight (owner screenshot, Dec 21 2026)', () => {
    const rec = {
      recommendedTimestampMs: t('10:30'), recommendedTime: '10:30', recommendedDate: d,
      subsequentIntervalMin: 184, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '07:28',
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: d, totalMl: 230, targetMl: 968, recommendedFeedMl: 161, perFeedMaxMl: 184,
      loggedTimes: ['04:26', '07:28'], edits: [{ time: '09:30', ml: 120, seq: 3 }], feedsPerDay: 6,
    });
    expect(plan.slots.map((s) => s.atMs)).toEqual(['09:30', '12:34', '15:38', '18:42', '21:46'].map(t));
    // 738 − 120 = 618 mL shared over four feeds, not three capped at 184.
    expect(plan.slots.slice(1).every((s) => s.volumeMl < 184)).toBe(true);
  });

  it('a planned 09:30 feed, then even feeds that carry the rest of the milk (owner screenshot 2, Dec 21 2026)', () => {
    const rec = {
      recommendedTimestampMs: t('11:44'), recommendedTime: '11:44', recommendedDate: d,
      subsequentIntervalMin: 225, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '07:28',
    } as unknown as NextFeedRecommendation;
    const plan = planTodayFeeds({
      rec, todayYmd: d, totalMl: 230, targetMl: 968, recommendedFeedMl: 161, perFeedMaxMl: 184,
      loggedTimes: ['04:26', '07:28'], edits: [{ time: '09:30', ml: 120, seq: 3 }], feedsPerDay: 6,
    });
    // 618 mL left after the 09:30 feed: three feeds at 225 min would be 206 mL each (max 184),
    // so four feeds 210 min apart, about 155 mL each, the last one at 23:30.
    expect(plan.slots.map((s) => s.atMs)).toEqual(['09:30', '13:00', '16:30', '20:00', '23:30'].map(t));
    // Rounded to 5 mL, the last feed takes what is left: 120 + 465 + 153 = 738.
    expect(plan.slots.slice(1).map((s) => s.volumeMl)).toEqual([155, 155, 155, 153]);
  });

  it('moving that planned feed from 09:30 to 10:00 keeps every feed (owner, Dec 21 2026)', () => {
    const rec = {
      recommendedTimestampMs: t('11:44'), recommendedTime: '11:44', recommendedDate: d,
      subsequentIntervalMin: 225, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '07:28',
    } as unknown as NextFeedRecommendation;
    const args = {
      rec, todayYmd: d, totalMl: 230, targetMl: 968, recommendedFeedMl: 161, perFeedMaxMl: 184,
      loggedTimes: ['04:26', '07:28'], feedsPerDay: 6,
    };
    for (const time of ['09:30', '10:00', '10:30', '11:00', '12:00']) {
      const plan = planTodayFeeds({ ...args, edits: [{ time, ml: 120, seq: 3 }] });
      const planned = plan.slots.reduce((sum, s) => sum + s.volumeMl, 0);
      // The whole 738 mL left is planned (within rounding), no feed above the maximum.
      expect(planned).toBe(738);
      expect(plan.slots.every((s) => s.volumeMl <= 184)).toBe(true);
      expect(plan.slots[0].atMs).toBe(t(time));
    }
    const ten = planTodayFeeds({ ...args, edits: [{ time: '10:00', ml: 120, seq: 3 }] });
    expect(ten.slots.map((s) => s.atMs)).toEqual(['10:00', '13:22', '16:44', '20:06', '23:28'].map(t));
  });
});

describe('more feeds than feeds per day (owner, Dec 22 2026)', () => {
  const d = '2026-12-22';
  const t = (h: string) => planTimeMs(d, h) as number;
  const recAt = (time: string, over: object = {}) =>
    ({
      recommendedTimestampMs: t(time), recommendedTime: time, recommendedDate: d,
      subsequentIntervalMin: 180, recommendedMl: 150, ...over,
    }) as unknown as NextFeedRecommendation;
  const sum = (slots: Array<{ volumeMl: number }>) => slots.reduce((acc, s) => acc + s.volumeMl, 0);
  const today = { todayYmd: d, totalMl: 0, targetMl: 960, recommendedFeedMl: 160, perFeedMaxMl: 200, loggedTimes: [], edits: [], feedsPerDay: 6 };
  const extra = { targetMl: 960, usualFeedMl: 160 };

  it('today before its first feed: hours left at the end of the day get another feed', () => {
    // 00:20 then every 180 min: the sixth feed is at 15:20, so two more fit, the last at 21:20.
    const plan = planTodayFeeds({ ...today, rec: recAt('00:20') });
    expect(plan.slots).toHaveLength(8);
    expect(plan.slots[7].atMs).toBe(t('21:20'));
    expect(sum(plan.slots)).toBe(960);
  });

  it('today before its first feed: a small maximum feed size adds feeds to reach the target', () => {
    const plan = planTodayFeeds({ ...today, rec: recAt('01:30', { subsequentIntervalMin: 240, recommendedMl: 140 }), perFeedMaxMl: 140 });
    expect(plan.slots.length).toBeGreaterThan(6);
    expect(plan.slots.every((s) => s.volumeMl <= 140)).toBe(true);
    expect(sum(plan.slots)).toBe(960);
  });

  it('no extra feed when it would make the feeds too small', () => {
    const plan = planTodayFeeds({ ...today, rec: recAt('00:20'), minFeedMl: 150 });
    expect(plan.slots).toHaveLength(6);
  });

  it('a big planned feed by hand drops the extra feed again instead of leaving tiny feeds', () => {
    const plan = planTodayFeeds({ ...today, rec: recAt('00:20'), edits: [{ time: '04:00', ml: 420, seq: 2 }] });
    expect(plan.slots).toHaveLength(6);
  });

  it('tomorrow short of the target gets another feed, up to the target', () => {
    const slots = planNextDayFeeds([], recAt('01:00', { subsequentIntervalMin: 240, recommendedMl: 130 }), [], d, 780, {
      roundTo: 5, feedsPerDay: 6, maxPerFeedMl: 200, extra,
    });
    expect(slots).toHaveLength(7);
    expect(sum(slots)).toBe(960);
    expect(slots[6].atMs).toBeLessThanOrEqual(t('23:30'));
  });

  it('tomorrow at usual feed times also gets it, and never passes the target', () => {
    const usual = ['01:00', '05:00', '09:00', '13:00', '17:00', '21:00'].map((time) => ({ time, volumeMl: 140 }));
    const slots = planNextDayFeeds(usual, null, [], d, 840, { roundTo: 5, feedsPerDay: 6, maxPerFeedMl: 200, extra });
    expect(slots).toHaveLength(7);
    expect(sum(slots)).toBe(960);
  });

  it('tomorrow keeps feeds per day when the target is reached and no hours are left', () => {
    const usual = ['02:00', '06:00', '10:00', '14:00', '18:00', '22:00'].map((time) => ({ time, volumeMl: 160 }));
    const slots = planNextDayFeeds(usual, null, [], d, 960, { roundTo: 5, feedsPerDay: 6, maxPerFeedMl: 200, extra });
    expect(slots).toHaveLength(6);
  });
});

describe('one more feed after the next one to reach the target (owner screenshot, Dec 22 2026)', () => {
  const d = '2026-12-22';
  const t = (h: string) => planTimeMs(d, h) as number;
  const args = (gap: number, over: object = {}) => ({
    rec: {
      recommendedTimestampMs: t('20:13'), recommendedTime: '20:13', recommendedDate: d,
      subsequentIntervalMin: gap, recommendedMl: 165, lastFeedDate: d, lastFeedTime: '16:28',
      treatStartMs: [t('01:30'), t('17:51')],
    } as unknown as NextFeedRecommendation,
    todayYmd: d, totalMl: 720, targetMl: 985, recommendedFeedMl: 160, perFeedMaxMl: 165,
    loggedTimes: ['00:28', '01:30', '08:10', '12:32', '16:28', '17:51'], edits: [], feedsPerDay: 6, ...over,
  });

  it('plans 20:13 and a last feed at 23:30 with the 100 mL left', () => {
    for (const gap of [230, 245, 270, 300]) {
      const { slots } = planTodayFeeds(args(gap));
      expect(slots.map((s) => [s.atMs, s.volumeMl])).toEqual([[t('20:13'), 165], [t('23:30'), 100]]);
    }
  });

  it('uses the minimum feed size when a bit less than that is left', () => {
    expect(planTodayFeeds(args(245, { minFeedMl: 120 })).slots.map((s) => s.volumeMl)).toEqual([165, 120]);
  });

  it('a later next feed still gets a last one, 3 hours after it', () => {
    const later = args(245);
    later.rec = { ...later.rec, recommendedTimestampMs: t('20:40'), recommendedTime: '20:40' };
    expect(planTodayFeeds(later).slots.map((s) => s.atMs)).toEqual([t('20:40'), t('23:39')]);
  });

  it('may end slightly over the target to close a small gap', () => {
    // 40 mL left: a smallest feed (80 mL) ends the day at 1025 of 985 mL.
    expect(planTodayFeeds(args(245, { totalMl: 780 })).slots.map((s) => s.volumeMl)).toEqual([165, 80]);
  });

  it('adds nothing for a tiny gap, or when there is not enough time', () => {
    expect(planTodayFeeds(args(245, { totalMl: 800 })).slots).toHaveLength(1);
    const late = args(245);
    late.rec = { ...late.rec, recommendedTimestampMs: t('21:30'), recommendedTime: '21:30' };
    expect(planTodayFeeds(late).slots).toHaveLength(1);
  });
});

describe("tomorrow keeps a gap from today's last planned feed (owner, Dec 22 2026)", () => {
  const tm = '2026-12-23';
  const t = (h: string) => planTimeMs(tm, h) as number;
  const rec = { recommendedDate: '2026-12-22', subsequentIntervalMin: 230, recommendedMl: 165 } as unknown as NextFeedRecommendation;
  const usual = ['00:30', '04:25', '08:55', '13:25', '17:20', '21:15'].map((time) => ({ time, volumeMl: 165 }));
  const plan = (previousFeedMs: number | null, edits: Parameters<typeof planNextDayFeeds>[2] = []) =>
    planNextDayFeeds(usual, rec, edits, tm, 990, { roundTo: 5, feedsPerDay: 6, maxPerFeedMl: 188, previousFeedMs });
  const last = planTimeMs('2026-12-22', '23:33') as number;

  it('the first feed waits a full gap, and all six still fit before midnight', () => {
    const slots = plan(last);
    // The usual gap, 230 min, after 23:33.
    expect(slots[0].atMs).toBe(t('03:23'));
    expect(slots).toHaveLength(6);
    expect(slots.reduce((sum, s) => sum + s.volumeMl, 0)).toBe(990);
    expect(slots[5].atMs).toBeLessThan(t('23:59'));
  });

  it('follows an early last feed at the usual gap too; the usual times are for a day without one', () => {
    expect(plan(planTimeMs('2026-12-22', '20:30'))[0].atMs).toBe(t('00:20'));
    expect(plan(null).map((s) => s.atMs)).toEqual(usual.map((u) => t(u.time)));
  });

  it('a change by hand still wins', () => {
    expect(plan(last, [{ time: '01:00', ml: 120, seq: 1 }])[0]).toMatchObject({ atMs: t('01:00'), volumeMl: 120, edited: true });
  });
});

import { defaultAddedFeedMs, plannedFeedNear, withAddedFeed, withoutAddedFeed } from '../src/utils/milkPlan';

describe('planned feeds added by hand', () => {
  const rec = {
    recommendedTimestampMs: at('12:00'),
    recommendedTime: '12:00',
    recommendedDate: day,
    subsequentIntervalMin: 180,
    recommendedMl: 110,
  } as unknown as NextFeedRecommendation;
  const base = {
    rec, todayYmd: day, totalMl: 200, targetMl: 700, recommendedFeedMl: 100, perFeedMaxMl: 150,
    loggedTimes: ['06:00', '09:00'], feedsPerDay: 7,
  };
  const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
  const before = planTodayFeeds({ ...base, edits: [] }).slots;

  it('adds a feed on top of the suggested ones, and the day still adds up', () => {
    const edits = withAddedFeed([], { time: '13:30', ml: 60 }, day, before, 3);
    expect(edits).toEqual([{ time: '13:30', ml: 60, seq: 4, added: true }]);
    const { slots } = planTodayFeeds({ ...base, edits });
    expect(slots).toHaveLength(before.length + 1);
    expect(slots.map((s) => hhmm(s.atMs)).slice(0, 3)).toEqual(['11:15', '13:30', '16:30']);
    expect(slots.map((s) => s.feedNumber)).toEqual(slots.map((_, i) => i + 3));
    expect(slots[0].volumeMl).toBe(110);
    expect(slots.reduce((n, s) => n + s.volumeMl, 0)).toBe(500);
  });

  it('keeps earlier changes with their own feed, also after removing the added one', () => {
    const changed = [{ time: '15:30', ml: 120, seq: 4 }];
    const slots0 = planTodayFeeds({ ...base, edits: changed }).slots;
    const edits = withAddedFeed(changed, { time: '13:30', ml: 60 }, day, slots0, 3);
    expect(edits.find((e) => !e.added)?.seq).toBe(5);
    const { slots } = planTodayFeeds({ ...base, edits });
    expect(slots.slice(0, 3).map((s) => [hhmm(s.atMs), s.edited])).toEqual([['11:15', false], ['13:30', true], ['15:30', true]]);
    expect(withoutAddedFeed(edits, '13:30')).toEqual(changed);
  });

  it('an added feed before the suggestion becomes the next feed; used up once logged', () => {
    const edits = withAddedFeed([], { time: '10:30', ml: 60 }, day, before, 3);
    expect(planTodayFeeds({ ...base, edits }).slots[0]).toMatchObject({ atMs: at('10:30'), volumeMl: 60, added: true });
    expect(planTodayFeeds({ ...base, loggedTimes: ['06:00', '09:00', '10:35'], edits }).activeEdits).toHaveLength(0);
  });

  it('a moved added feed gets the number of its new place', () => {
    const one = withAddedFeed([], { time: '13:30', ml: 60 }, day, before, 3);
    const slots = planTodayFeeds({ ...base, edits: one }).slots;
    const moved = withAddedFeed(one, { time: '16:30', ml: 60 }, day, slots, 3, '13:30');
    expect(moved).toEqual([{ time: '16:30', ml: 60, seq: 4, added: true }]);
  });

  it('a suggested feed that would count as the same feed gives way', () => {
    const edits = [{ time: '12:20', ml: 60, seq: 4, added: true }];
    expect(planTodayFeeds({ ...base, edits }).slots.map((s) => hhmm(s.atMs))).not.toContain('12:00');
    expect(plannedFeedNear(at('12:20'), before)).toBeNull();
    const slots = [{ atMs: at('12:00'), feedNumber: 3, edited: true }];
    expect(plannedFeedNear(at('12:20'), slots)?.feedNumber).toBe(3);
    expect(plannedFeedNear(at('13:30'), slots)).toBeNull();
  });

  it('works on the next day and on a day with nothing planned', () => {
    const usual = ['06:00', '10:00', '14:00', '18:00', '22:00'].map((time) => ({ time, volumeMl: 100 }));
    const slots = planNextDayFeeds(usual, null, [], day, 500, { feedsPerDay: 6 });
    const edits = withAddedFeed([], { time: '09:00', ml: 40 }, day, slots, 1);
    const planned = planNextDayFeeds(usual, null, edits, day, 500, { feedsPerDay: 6 });
    expect(planned.map((s) => hhmm(s.atMs))).toEqual(['06:00', '09:00', '12:37', '16:14', '19:51', '23:28']);
    expect(planned.map((s) => s.volumeMl)).toEqual([92, 40, 92, 92, 92, 92]);
    expect(withAddedFeed([], { time: '22:00', ml: 40 }, day, [], 5)[0].seq).toBe(5);
  });

  it('starts at a usual gap after the last feed, else in the longest gap ahead', () => {
    expect(hhmm(defaultAddedFeedMs(day, at('10:00'), [{ atMs: at('12:00') }], 180))).toBe('15:00');
    expect(hhmm(defaultAddedFeedMs(day, at('10:00'), [{ atMs: at('12:00') }, { atMs: at('18:00') }, { atMs: at('22:00') }], 180))).toBe('15:00');
  });

  describe('every projected time adjusts around an added feed (owner, Dec 27 2026)', () => {
    const times = (slots: Array<{ atMs: number }>) => slots.map((s) => hhmm(s.atMs));
    const next = '2026-12-31';
    const plan = (feed: { time: string; ml: number }, extra = {}) =>
      planTodayFeeds({ ...base, edits: withAddedFeed([], feed, day, before, 3), ...extra }).slots;

    it('starts from 12:00, 15:00, 18:00, 21:00', () => expect(times(before)).toEqual(['12:00', '15:00', '18:00', '21:00']));

    it('first of the day: the rest follow it at the usual gap', () => {
      const slots = plan({ time: '10:30', ml: 60 });
      expect(times(slots)).toEqual(['10:30', '13:30', '16:30', '19:30', '22:30']);
      expect(slots.reduce((n, s) => n + s.volumeMl, 0)).toBe(500);
    });

    it('last of the day: the feeds before it spread evenly up to it, the next feed stays', () => {
      const slots = plan({ time: '23:00', ml: 60 });
      expect(times(slots)).toEqual(['12:00', '14:45', '17:30', '20:15', '23:00']);
      expect(slots.map((s) => s.feedNumber)).toEqual([3, 4, 5, 6, 7]);
      expect(slots.reduce((n, s) => n + s.volumeMl, 0)).toBe(500);
    });

    it('close to a suggested feed: that one makes room, before or after it', () => {
      expect(times(plan({ time: '20:50', ml: 60 }))).toEqual(['12:00', '14:56', '17:53', '20:50', '23:50']);
      expect(times(plan({ time: '21:20', ml: 60 }))).toEqual(['12:00', '15:06', '18:13', '21:20']);
      expect(times(plan({ time: '12:20', ml: 60 }))).toEqual(['12:20', '15:20', '18:20', '21:20']);
    });

    it('moving an added feed gives sensible times both ways', () => {
      const last = withAddedFeed([], { time: '23:00', ml: 60 }, day, before, 3);
      const earlier = withAddedFeed(last, { time: '20:30', ml: 60 }, day, planTodayFeeds({ ...base, edits: last }).slots, 3, '23:00');
      expect(times(planTodayFeeds({ ...base, edits: earlier }).slots).slice(0, 4)).toEqual(['12:00', '14:50', '17:40', '20:30']);
      const first = withAddedFeed([], { time: '10:30', ml: 60 }, day, before, 3);
      const later = withAddedFeed(first, { time: '23:00', ml: 60 }, day, planTodayFeeds({ ...base, edits: first }).slots, 3, '10:30');
      expect(times(planTodayFeeds({ ...base, edits: later }).slots)).toEqual(['12:00', '14:45', '17:30', '20:15', '23:00']);
    });

    it('leaves no hole when the milk left needs fewer feeds', () => {
      const slots = plan({ time: '23:00', ml: 280 });
      expect(times(slots)).toEqual(['12:00', '15:40', '19:20', '23:00']);
    });

    it('two added feeds: the times between them are even', () => {
      const one = withAddedFeed([], { time: '10:30', ml: 60 }, day, before, 3);
      const slots = planTodayFeeds({ ...base, edits: one }).slots;
      const two = withAddedFeed(one, { time: '23:30', ml: 60 }, day, slots, 3);
      expect(times(planTodayFeeds({ ...base, edits: two }).slots)).toEqual(['10:30', '13:06', '15:42', '18:18', '20:54', '23:30']);
    });

    it('taking the added feed out brings the old times back', () => {
      const edits = withAddedFeed([], { time: '23:00', ml: 60 }, day, before, 3);
      expect(planTodayFeeds({ ...base, edits: withoutAddedFeed(edits, '23:00') }).slots).toEqual(before);
    });

    it('keeps feeds below the maximum by using a shorter gap', () => {
      const slots = plan({ time: '10:30', ml: 60 }, { targetMl: 860, perFeedMaxMl: 150 });
      expect(Math.max(...slots.map((s) => s.volumeMl))).toBeLessThanOrEqual(150);
      expect(slots.reduce((n, s) => n + s.volumeMl, 0)).toBe(660);
    });

    it('a feed added just after midnight moves the last feeds of today', () => {
      const nextDayEdits = [{ time: '00:30', ml: 60, seq: 1, added: true }];
      expect(times(planTodayFeeds({ ...base, edits: [], nextDayEdits }).slots)).toEqual(['12:00', '15:07', '18:15', '21:22']);
    });

    it('a new day: first and last added feeds move the other feeds', () => {
      const usual = ['06:00', '10:00', '14:00', '18:00', '22:00'].map((time) => ({ time, volumeMl: 100 }));
      const opts = { feedsPerDay: 6 };
      const slots = planNextDayFeeds(usual, null, [], next, 600, opts);
      const first = withAddedFeed([], { time: '03:00', ml: 100 }, next, slots, 1);
      expect(times(planNextDayFeeds(usual, null, first, next, 600, opts))).toEqual(['03:00', '07:00', '11:00', '15:00', '19:00', '23:00']);
      const last = withAddedFeed([], { time: '23:30', ml: 100 }, next, slots, 1);
      expect(times(planNextDayFeeds(usual, null, last, next, 600, opts))).toEqual(['06:00', '09:30', '13:00', '16:30', '20:00', '23:30']);
    });

    it('a feed added late today moves a next feed that falls after midnight', () => {
      const rec2 = { ...rec, recommendedTimestampMs: new Date(`${next}T00:30`).getTime(), recommendedTime: '00:30', recommendedDate: next } as NextFeedRecommendation;
      const opts = { feedsPerDay: 6, previousFeedMs: at('23:00') };
      const slots = planNextDayFeeds([], rec2, [], next, 600, opts);
      expect(slots[0].atMs - at('23:00')).toBeGreaterThanOrEqual(180 * 60_000);
    });
  });
});

describe('each planned feed waits the usual gap of its time of day (Dec 27 2026)', () => {
  const d = '2026-12-26';
  const tm = '2026-12-27';
  const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
  const times = (slots: Array<{ atMs: number }>) => slots.map((s) => hhmm(s.atMs));
  // 3.5 hours by day, 5.5 hours after a feed from 21:00 to 03:00.
  const gapByHour = Array.from({ length: 24 }, (_, h) => (h >= 21 || h < 3 ? 330 : 210));
  const rec = {
    recommendedTimestampMs: planTimeMs(d, '10:00'), recommendedTime: '10:00', recommendedDate: d,
    subsequentIntervalMin: 240, gapByHour, recommendedMl: 160, lastFeedDate: d, lastFeedTime: '06:30',
  } as unknown as NextFeedRecommendation;
  const base = {
    rec, todayYmd: d, totalMl: 160, targetMl: 800, recommendedFeedMl: 160, perFeedMaxMl: 165,
    loggedTimes: ['06:30'], feedsPerDay: 6,
  };
  const tomorrow = (previousFeedMs: number, edits: Parameters<typeof planNextDayFeeds>[2] = []) =>
    planNextDayFeeds([], rec, edits, tm, 960, { feedsPerDay: 6, maxPerFeedMl: 165, previousFeedMs });

  it('keeps day gaps by day and the long gap at night', () => {
    const today = planTodayFeeds({ ...base, edits: [] }).slots;
    expect(times(today)).toEqual(['10:00', '13:30', '17:00', '20:30']);
    expect(times(tomorrow(planTimeMs(d, '23:00') as number)).slice(0, 2)).toEqual(['04:30', '08:00']);
  });

  it('a last feed moved to 23:30 re-times the feeds before it and the first one after it', () => {
    const { slots } = planTodayFeeds({ ...base, edits: [{ time: '23:30', ml: 165, seq: 6 }] });
    expect(times(slots)).toEqual(['10:00', '13:09', '16:18', '19:27', '23:30']);
    expect(times(tomorrow(slots[4].atMs))[0]).toBe('05:00');
  });

  it('a next feed too close to a feed set by hand comes forward, or gives way to it', () => {
    const late = { ...rec, recommendedTimestampMs: planTimeMs(d, '21:00') as number, recommendedTime: '21:00', lastFeedTime: '17:20' } as NextFeedRecommendation;
    const args = { ...base, rec: late, totalMl: 470, loggedTimes: ['00:25', '06:20', '10:41', '14:10', '17:20'] };
    const forward = planTodayFeeds({ ...args, edits: [{ time: '23:30', ml: 165, seq: 7 }] }).slots;
    expect(times(forward)).toEqual(['19:48', '23:30']);
    expect(times(planTodayFeeds({ ...args, edits: [{ time: '21:30', ml: 165, seq: 7 }] }).slots)).toEqual(['21:30']);
  });

  it('an added feed stays when more feeds were logged, while it is a good gap after the last one', () => {
    const added = { time: '23:30', ml: 100, seq: 3, added: true };
    const at2 = (last: string) => planTodayFeeds({ ...base, loggedTimes: ['06:30', '10:00', last], edits: [added] }).activeEdits;
    expect(at2('14:00')).toHaveLength(1);
    expect(at2('22:00')).toHaveLength(0);
  });

  it('may end slightly short of the target instead of squeezing in another feed', () => {
    const slots = planTodayFeeds({ ...base, targetMl: 840, edits: [] }).slots;
    expect(times(slots)).toEqual(['10:00', '13:30', '17:00', '20:30']);
    expect(planTodayFeeds({ ...base, targetMl: 1000, edits: [] }).slots.length).toBeGreaterThan(4);
  });
});

describe('a feed that was due just before midnight and is not logged yet', () => {
  const today = '2026-12-20';
  const todayAt = (hhmm: string) => planTimeMs(today, hhmm) as number;
  const rec = {
    recommendedTimestampMs: at('23:50'),
    recommendedTime: '23:50',
    recommendedDate: day,
    isToday: false,
    isTomorrow: false,
    isDue: true,
    subsequentIntervalMin: 240,
    recommendedMl: 150,
    lastFeedDate: day,
    lastFeedTime: '20:00',
  } as unknown as NextFeedRecommendation;
  const base = {
    rec, todayYmd: today, totalMl: 0, targetMl: 900, recommendedFeedMl: 150, perFeedMaxMl: 165,
    loggedTimes: [] as string[], feedsPerDay: 6, edits: [],
  };

  it('is the first of a full day of projected feeds', () => {
    const plan = planTodayFeeds(base);
    expect(plan.slots).toHaveLength(6);
    expect(plan.slots[0]).toMatchObject({ atMs: todayAt('00:00'), feedNumber: 1, overdueFromDayBefore: true });
    expect(plan.slots.reduce((sum, s) => sum + s.volumeMl, 0)).toBe(900);
  });

  it('keeps its own due time on the Next feed card', () => {
    const plan = planForNextFeed({ ...base, nextDayEdits: [] });
    expect(applyPlanToNextFeed(rec, plan, todayAt('01:54'))).toBe(rec);
  });

  it('a change by hand still overrides it on the card', () => {
    const plan = planForNextFeed({ ...base, edits: [{ time: '02:30', ml: 120, seq: 1 }], nextDayEdits: [] });
    expect(applyPlanToNextFeed(rec, plan, todayAt('01:54'))).toMatchObject({ recommendedTime: '02:30', recommendedMl: 120 });
  });

  it('a feed due days ago does not start today', () => {
    const old = { ...rec, recommendedTimestampMs: planTimeMs('2026-12-17', '23:50') as number };
    expect(planTodayFeeds({ ...base, rec: old }).slots).toHaveLength(0);
  });
});
