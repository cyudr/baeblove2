import { describe, expect, it } from 'vitest';
import type { ActivityRecord, BreastfeedingSession, MilkStashItem, RoutineRecord, SleepRecord } from '../src/types';
import { isWateryStool, splitTextureRemark, stoolTextureOf, stoolWords, withTextureRemark } from '../src/utils/stoolTexture';
import { clashingSleep, feedEndsAhead, sleepClash, startAhead, timedEvents } from '../src/utils/timeChecks';
import { bottleAfterSessionEdit, stashTakeText, takeFromStash, wasPumpedFresh } from '../src/utils/stashTake';
import { findWorthChecking } from '../src/utils/worthChecking';
import { savedNear } from '../src/utils/leftoverTimer';

const at = (date: string, time: string) => new Date(`${date}T${time}`).getTime();
let nextId = 1;
const routine = (r: Partial<RoutineRecord>): RoutineRecord =>
  ({
    id: nextId++, profile_id: 'p1', name: null, date: '2026-01-10', time: '12:00', emb_mL: null, formula_mL: null,
    feed_duration_min: null, feeding_method: null, diaper: null, 'diaper load': null, stool: null, remark: null, ...r,
  }) as RoutineRecord;

describe('stool texture', () => {
  it('survives in the remark while the column is missing', () => {
    const remark = withTextureRemark('after the evening feed', 'watery');
    expect(remark).toBe('Watery stool · after the evening feed');
    expect(splitTextureRemark(remark)).toEqual({ texture: 'watery', rest: 'after the evening feed' });
    expect(withTextureRemark(remark, 'soft')).toBe('Soft stool · after the evening feed');
    expect(withTextureRemark('', 'hard')).toBe('Hard stool');
    expect(splitTextureRemark('Hard stool')).toEqual({ texture: 'hard', rest: '' });
  });

  it('leaves the person\'s own words alone', () => {
    expect(splitTextureRemark('Soft stools today').texture).toBe('');
    expect(withTextureRemark('Woke crying', null)).toBe('Woke crying');
  });

  it('reads the column first and puts colour and texture together', () => {
    const r = routine({ stool: 'G', stool_texture: 'watery' });
    expect(stoolTextureOf(r)).toBe('watery');
    expect(stoolWords(r).toLowerCase()).toMatch(/^green.*, watery$/);
    expect(stoolWords(routine({ stool_texture: 'loose' }))).toBe('Loose');
    expect(stoolWords(routine({}))).toBe('');
  });

  it('finds watery stool in a remark, but not "not watery"', () => {
    expect(isWateryStool(routine({ remark: 'Very watery' }))).toBe(true);
    expect(isWateryStool(routine({ remark: 'not so watery' }))).toBe(false);
    expect(isWateryStool(routine({ remark: 'watery', stool_texture: 'soft' }))).toBe(false);
  });
});

describe('feed that ends in the future', () => {
  const now = at('2026-01-10', '18:26');
  it('offers the start that makes it end now', () => {
    const hit = feedEndsAhead('2026-01-10', '18:25', 44, now);
    expect(hit?.endMs).toBe(at('2026-01-10', '19:09'));
    expect(hit?.startedMs).toBe(at('2026-01-10', '17:42'));
  });
  it('says nothing for finished feeds, small overshoots and no duration', () => {
    expect(feedEndsAhead('2026-01-10', '17:40', 44, now)).toBeNull();
    expect(feedEndsAhead('2026-01-10', '18:20', 10, now)).toBeNull();
    expect(feedEndsAhead('2026-01-10', '18:25', null, now)).toBeNull();
    expect(feedEndsAhead('', '', 44, now)).toBeNull();
  });
  it('goes back over midnight', () => {
    expect(feedEndsAhead('2026-01-11', '00:10', 30, at('2026-01-11', '00:12'))?.startedMs).toBe(at('2026-01-10', '23:42'));
  });
});

describe('start that is still to come', () => {
  it('offers the evening before for a late feed logged after midnight', () => {
    expect(startAhead('2026-01-11', '23:46', at('2026-01-11', '01:24'))?.pastMs).toBe(at('2026-01-10', '23:46'));
  });
  it('offers today when only the date is ahead', () => {
    expect(startAhead('2026-01-12', '01:00', at('2026-01-11', '01:24'))?.pastMs).toBe(at('2026-01-11', '01:00'));
  });
  it('says nothing for now, the past and an empty time', () => {
    expect(startAhead('2026-01-11', '01:27', at('2026-01-11', '01:24'))).toBeNull();
    expect(startAhead('2026-01-10', '23:46', at('2026-01-11', '01:24'))).toBeNull();
    expect(startAhead('2026-01-11', '', at('2026-01-11', '01:24'))).toBeNull();
  });
  it('offers today for a date without a time', () => {
    const now = at('2026-01-11', '01:24');
    expect(startAhead('2026-01-12', '', now)?.pastMs).toBe(now);
    expect(startAhead('', '', now)).toBeNull();
  });
});

describe('sleep over something else', () => {
  const sleep = { id: 5, date: '2026-01-10', time: '17:27', end_date: '2026-01-10', end_time: '18:27', duration_min: 60 } as SleepRecord;
  const bath = { id: 1, kind: 'bath', activity: null, date: '2026-01-10', time: '18:00', end_date: '2026-01-10', end_time: '18:15', duration_min: 15 } as ActivityRecord;
  const s = at('2026-01-10', '17:27');
  const e = at('2026-01-10', '18:27');

  it('names the bath and offers its start as the waking time', () => {
    const hit = sleepClash(s, e, timedEvents([], [bath], [], null));
    expect(hit?.event.what).toBe('Bath');
    expect(hit?.fix).toEqual({ field: 'end', atMs: at('2026-01-10', '18:00') });
  });
  it('offers the end of something that runs into the start', () => {
    const feed = routine({ time: '17:10', formula_mL: 90, feed_duration_min: 30 });
    expect(sleepClash(s, e, timedEvents([feed], [], [], null))?.fix).toEqual({ field: 'start', atMs: at('2026-01-10', '17:40') });
  });
  it('ignores a minute or two, diapers and the sleep being edited', () => {
    const feed = routine({ time: '17:00', formula_mL: 90, feed_duration_min: 29 });
    const after = routine({ time: '18:25', formula_mL: 90, feed_duration_min: 20 });
    const diaper = routine({ time: '17:50', diaper: 'Wet' });
    expect(sleepClash(s, e, timedEvents([feed, after, diaper], [], [sleep], 5))).toBeNull();
    expect(sleepClash(s, e, timedEvents([], [], [sleep], null))?.fix).toBeNull();
  });
  it('tells the feed and bath forms about the sleep', () => {
    expect(clashingSleep(at('2026-01-10', '18:00'), at('2026-01-10', '18:15'), [sleep])).toEqual({ start: s, end: e });
    expect(clashingSleep(at('2026-01-10', '18:27'), null, [sleep])).toBeNull();
    expect(clashingSleep(at('2026-01-10', '17:40'), null, [sleep])).not.toBeNull();
  });
});

describe('milk taken from the stash', () => {
  const bottle = (id: string, ml: number, extra: Partial<MilkStashItem> = {}) =>
    ({ id, initialVolumeMl: ml, remainingVolumeMl: ml, status: 'available', ...extra }) as MilkStashItem;

  it('empties the oldest bottles first', () => {
    const take = takeFromStash(2.8, [bottle('a', 1), bottle('b', 1), bottle('c', 6)]);
    expect(take?.map((t) => [t.item.id, t.ml])).toEqual([['a', 1], ['b', 1], ['c', 0.8]]);
    expect(stashTakeText(take!)).toBe('Takes 2.8 mL from 3 bottles, oldest first');
  });
  it('takes nothing when the stash does not hold that much', () => {
    expect(takeFromStash(10, [bottle('a', 1)])).toBeNull();
    expect(takeFromStash(0, [bottle('a', 1)])).toBeNull();
  });
  it('knows milk that was pumped and fed fresh', () => {
    const pump = { sessionType: 'expression', storageLocation: 'fed-fresh', volumeMl: 6, date: '2026-01-10', time: '12:45' } as BreastfeedingSession;
    expect(wasPumpedFresh([pump], at('2026-01-10', '13:30'))).toBe(true);
    expect(wasPumpedFresh([pump], at('2026-01-10', '19:30'))).toBe(false);
    expect(wasPumpedFresh([{ ...pump, storageLocation: 'fridge' } as BreastfeedingSession], at('2026-01-10', '13:30'))).toBe(false);
  });
  it('keeps an untouched bottle in step with its corrected pump', () => {
    const pump = { date: '2026-01-10', time: '12:45', volumeMl: 6 };
    expect(bottleAfterSessionEdit(bottle('a', 6), { ...pump, storageLocation: 'fed-fresh' })).toMatchObject({ status: 'used', remainingVolumeMl: 0 });
    expect(bottleAfterSessionEdit(bottle('a', 5), { ...pump, storageLocation: 'fridge' })).toEqual({ initialVolumeMl: 6, remainingVolumeMl: 6 });
    expect(bottleAfterSessionEdit(bottle('a', 6), { ...pump, storageLocation: 'fridge' })).toBeNull();
    expect(bottleAfterSessionEdit(bottle('a', 6, { remainingVolumeMl: 2 }), { ...pump, storageLocation: 'fed-fresh' })).toBeNull();
  });
});

describe('leftover pump timer', () => {
  it('finds the session already saved for it', () => {
    const pump = { sessionType: 'expression', date: '2026-01-10', time: '18:30' } as BreastfeedingSession;
    expect(savedNear([pump], 'pump', at('2026-01-10', '18:27'))).toBe(pump);
    expect(savedNear([pump], 'latch', at('2026-01-10', '18:27'))).toBeNull();
    expect(savedNear([pump], 'pump', at('2026-01-10', '15:00'))).toBeNull();
  });
});

describe('worth checking', () => {
  const now = at('2026-01-10', '20:00');
  const day = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
  /** Six feeds and six wet diapers on each of the days before. */
  const usual = [2, 3, 4, 5, 6, 7, 8, 9].flatMap((d) =>
    ['01:00', '05:00', '09:00', '13:00', '17:00', '19:00'].flatMap((time) => [
      routine({ date: day(d), time, formula_mL: 100 }),
      routine({ date: day(d), time, diaper: 'Wet' }),
    ])
  );
  const today = (ml: number, wet: number) =>
    ['01:00', '05:00', '09:00', '13:00', '17:00', '19:00'].flatMap((time, i) => [
      routine({ time, formula_mL: ml }),
      ...(i < wet ? [routine({ time, diaper: 'Wet' })] : []),
    ]);
  const base = { growth: [], vaccines: [], ageDays: 90, breastfeeds: false, nowMs: now };
  const ids = (r: ReturnType<typeof findWorthChecking>) => r.items.map((i) => i.id);

  it('is empty on an ordinary day', () => {
    expect(findWorthChecking({ ...base, routine: [...usual, ...today(100, 6)] }).items).toEqual([]);
  });
  it('compares milk and wet diapers with the usual', () => {
    const r = findWorthChecking({ ...base, routine: [...usual, ...today(70, 3)] });
    expect(ids(r)).toEqual(['milk', 'wet']);
    expect(r.items[0].detail).toContain('600 mL');
    expect(r.advice).toHaveLength(1);
  });
  it('leaves milk out when breastfeeds are logged, or nothing was logged for hours', () => {
    expect(ids(findWorthChecking({ ...base, breastfeeds: true, routine: [...usual, ...today(70, 6)] }))).toEqual([]);
    expect(findWorthChecking({ ...base, routine: usual, nowMs: at('2026-01-10', '08:00') }).items).toEqual([]);
  });
  it('counts watery stool and names recent vaccines', () => {
    const r = findWorthChecking({
      ...base,
      routine: [...usual, ...today(100, 6), routine({ time: '10:00', diaper: 'Dirty', stool_texture: 'watery' }), routine({ time: '15:00', diaper: 'Dirty', remark: 'very watery' })],
      vaccines: [{ given_date: '2026-01-06' } as never],
    });
    expect(ids(r)).toEqual(['watery']);
    expect(r.items[0].text).toBe('Watery stool, 2 times');
    expect(r.context).toContain('4 days ago');
  });
  it('shows a fever only while it is the newest reading', () => {
    const temp = (time: string, temperature: number) => ({ id: nextId++, date: day(10), time, temperature }) as never;
    const routineRows = [...usual, ...today(100, 6)];
    expect(ids(findWorthChecking({ ...base, routine: routineRows, growth: [temp('12:00', 38.6)] }))).toEqual(['temperature']);
    expect(ids(findWorthChecking({ ...base, routine: routineRows, growth: [temp('12:00', 38.6), temp('18:00', 36.8)] }))).toEqual([]);
  });
  it('is not shown for older children', () => {
    expect(findWorthChecking({ ...base, ageDays: 800, routine: [...usual, ...today(50, 1)] }).items).toEqual([]);
  });
});
