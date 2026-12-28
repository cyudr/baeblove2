import { describe, expect, it } from 'vitest';
import {
  diaperDateFor,
  diaperDateNearFeed,
  diapersByRecord,
  explicitLinkedRef,
  linkDiapers,
  linkedKey,
  splitFeedDiaper,
} from '../src/lib/diaperLinks';
import type { ActivityRecord, RoutineRecord, SleepRecord } from '../src/types';

const diaper = (id: number, date: string, time: string, extra: Partial<RoutineRecord> = {}): RoutineRecord => ({
  id,
  created_at: '',
  profile_id: '1',
  date,
  time,
  emb_mL: null,
  formula_mL: null,
  diaper: 'Wet',
  'diaper load': 1,
  stool: null,
  name: null,
  remark: null,
  feed_duration_min: null,
  feeding_method: null,
  ...extra,
});

const sleep = (id: number, date: string, time: string, endDate: string, endTime: string): SleepRecord => ({
  id,
  created_at: '',
  profile_id: '1',
  date,
  time,
  end_date: endDate,
  end_time: endTime,
  duration_min: null,
  sleep_type: 'nap',
  place: null,
  name: null,
  remark: null,
});

const activity = (id: number, date: string, time: string, endTime: string, kind = 'bath'): ActivityRecord => ({
  id,
  created_at: '',
  profile_id: '1',
  date,
  time,
  end_date: date,
  end_time: endTime,
  duration_min: null,
  kind,
  activity: null,
  name: null,
  remark: null,
});

describe('explicitLinkedRef', () => {
  it('reads saved links and ignores anything else', () => {
    expect(explicitLinkedRef({ linked_table: 'sleep', linked_id: 4 })).toEqual({ table: 'sleep', id: 4 });
    expect(explicitLinkedRef({ linked_table: 'activities', linked_id: 9 })).toEqual({ table: 'activities', id: 9 });
    expect(explicitLinkedRef({ linked_table: 'growth', linked_id: 3 })).toEqual({ table: 'growth', id: 3 });
    expect(explicitLinkedRef({ linked_table: 'meals', linked_id: 9 })).toBeNull();
    expect(explicitLinkedRef({ linked_table: 'sleep', linked_id: null })).toBeNull();
    expect(explicitLinkedRef({})).toBeNull();
  });
});

describe('linkDiapers', () => {
  const sleeps = [sleep(1, '2026-12-18', '13:00', '2026-12-18', '14:30')];
  const baths = [activity(2, '2026-12-18', '18:00', '18:20')];

  it('uses a saved link, even outside the record time', () => {
    const links = linkDiapers([diaper(10, '2026-12-18', '15:00', { linked_table: 'sleep', linked_id: 1 })], sleeps, baths);
    expect(links.get(10)).toEqual({ table: 'sleep', id: 1 });
  });

  it('drops a saved link to a record that is not loaded', () => {
    const links = linkDiapers([diaper(10, '2026-12-18', '15:00', { linked_table: 'sleep', linked_id: 99 })], sleeps, baths);
    expect(links.has(10)).toBe(false);
  });

  it('matches an unlinked diaper inside a record, ends included', () => {
    const rows = [diaper(11, '2026-12-18', '14:30'), diaper(12, '2026-12-18', '18:10'), diaper(13, '2026-12-18', '16:00')];
    const links = linkDiapers(rows, sleeps, baths);
    expect(links.get(11)).toEqual({ table: 'sleep', id: 1 });
    expect(links.get(12)).toEqual({ table: 'activities', id: 2 });
    expect(links.has(13)).toBe(false);
  });

  it('never matches a feed row by time', () => {
    const links = linkDiapers([diaper(14, '2026-12-18', '13:30', { emb_mL: 60 })], sleeps, baths);
    expect(links.has(14)).toBe(false);
  });

  it('picks the innermost record when several hold the diaper', () => {
    const night = [sleep(3, '2026-12-18', '19:00', '2026-12-19', '07:00')];
    const lateBath = [activity(4, '2026-12-18', '21:00', '21:15')];
    const links = linkDiapers([diaper(15, '2026-12-18', '21:10'), diaper(16, '2026-12-19', '02:00')], night, lateBath);
    expect(links.get(15)).toEqual({ table: 'activities', id: 4 });
    expect(links.get(16)).toEqual({ table: 'sleep', id: 3 });
  });

  it('groups diapers by record in time order', () => {
    const rows = [diaper(18, '2026-12-18', '14:00'), diaper(17, '2026-12-18', '13:10')];
    const links = linkDiapers(rows, sleeps, []);
    const grouped = diapersByRecord(rows, links).get(linkedKey({ table: 'sleep', id: 1 }));
    expect(grouped?.map((r) => r.id)).toEqual([17, 18]);
  });

  it('ties a diaper to a measure only by its saved link, never to an activity with the same id', () => {
    const saved = diaper(10, '2026-12-23', '08:00', { linked_table: 'growth', linked_id: 1 });
    const baths = [activity(1, '2026-12-23', '07:50', '08:10')];
    expect(linkDiapers([saved], [], baths, [{ id: 1 }]).get(10)).toEqual({ table: 'growth', id: 1 });
    // The measure was deleted: the diaper stands alone.
    expect(linkDiapers([saved], [], baths, []).has(10)).toBe(false);
    expect(linkDiapers([diaper(11, '2026-12-23', '09:00')], [], [], [{ id: 1 }]).has(11)).toBe(false);
  });
});

describe('a diaper with its own time in a feed form', () => {
  const feed = {
    profile_id: '1',
    date: '2026-12-27',
    time: '08:00',
    emb_mL: 90,
    diaper: 'Wet',
    'diaper load': 2,
    stool: null,
    name: 'Mum',
    remark: 'Sleepy',
  };

  it('stays one row when the time is the same or not picked', () => {
    expect(splitFeedDiaper(feed, '')).toEqual({ main: feed, diaper: null });
    expect(splitFeedDiaper(feed, '08:00')).toEqual({ main: feed, diaper: null });
    expect(splitFeedDiaper({ ...feed, diaper: null }, '08:20').diaper).toBeNull();
  });

  it('splits into a feed and a diaper when the time differs', () => {
    const { main, diaper: own } = splitFeedDiaper(feed, '08:20');
    expect(main).toEqual({ ...feed, diaper: null, 'diaper load': null, stool: null });
    expect(own).toEqual({
      profile_id: '1',
      date: '2026-12-27',
      time: '08:20',
      diaper: 'Wet',
      'diaper load': 2,
      stool: null,
      name: 'Mum',
    });
  });

  it('moves a row that holds no feed (diaper with a meal) to the diaper time', () => {
    const res = splitFeedDiaper({ ...feed, emb_mL: null }, '08:20');
    expect(res.diaper).toBeNull();
    expect(res.main).toMatchObject({ time: '08:20', diaper: 'Wet', remark: 'Sleepy' });
  });

  it('crosses midnight only when both times are close to it', () => {
    expect(diaperDateNearFeed('23:55', '2026-01-01', '00:10')).toBe('2025-12-31');
    expect(diaperDateNearFeed('00:10', '2026-12-31', '23:50')).toBe('2027-01-01');
    expect(diaperDateNearFeed('20:00', '2026-12-27', '08:00')).toBe('2026-12-27');
  });

  it('is tied to the feed by its saved link, and stands alone once the feed is gone', () => {
    const milk = diaper(20, '2026-12-27', '08:00', { diaper: null, emb_mL: 90 });
    const own = diaper(21, '2026-12-27', '08:20', { linked_table: 'routine', linked_id: 20 });
    expect(linkDiapers([milk, own], [], []).get(21)).toEqual({ table: 'routine', id: 20 });
    expect(linkDiapers([own], [], []).has(21)).toBe(false);
  });
});

describe('diaperDateFor', () => {
  it('uses the end date, or the start date for a time before midnight on a sleep that crossed it', () => {
    expect(diaperDateFor('07:00', '2026-12-18', '2026-12-19', '07:00')).toBe('2026-12-19');
    expect(diaperDateFor('23:30', '2026-12-18', '2026-12-19', '07:00')).toBe('2026-12-18');
    expect(diaperDateFor('14:30', '2026-12-18', '2026-12-18', '14:30')).toBe('2026-12-18');
    // Changed just before midnight, record just after it.
    expect(diaperDateFor('23:50', '2026-12-18', '2026-12-18', '00:40')).toBe('2026-12-17');
    expect(diaperDateFor('00:05', '2026-12-18', '2026-12-18', '23:50')).toBe('2026-12-19');
  });
});
