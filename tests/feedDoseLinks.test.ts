import { describe, expect, it } from 'vitest';
import { dosesByFeed, explicitFeedRef, linkDosesToFeeds, type FeedSlot } from '../src/lib/feedDoseLinks';
import type { HealthRecord, MedicineCourse } from '../src/types';

const dose = (id: number, medicine: string, date: string, time: string, extra: Partial<HealthRecord> = {}): HealthRecord => ({
  id,
  created_at: '',
  profile_id: '1',
  date,
  time,
  kind: 'medicine',
  medicine,
  dose: 1,
  dose_unit: 'mL',
  symptom: null,
  interval_hours: null,
  name: null,
  remark: null,
  ...extra,
});

const course = (medicine: string, extra: Partial<MedicineCourse> = {}): MedicineCourse => ({
  id: medicine,
  profileId: '1',
  medicine,
  timesPerDay: 1,
  feedTiming: 'with',
  startDate: '2026-12-01',
  ...extra,
});

const feeds: FeedSlot[] = [
  { table: 'routine', id: 10, date: '2026-12-17', time: '08:30', durationMin: 20 },
  { table: 'meals', id: 4, date: '2026-12-17', time: '12:00', durationMin: null },
  { table: 'routine', id: 11, date: '2026-12-18', time: '00:10', durationMin: null },
];

describe('linkDosesToFeeds', () => {
  it('uses the saved feed link first', () => {
    const d = dose(1, 'Iron', '2026-12-17', '09:45', { feed_table: 'meals', feed_id: 4 });
    expect(linkDosesToFeeds([d], feeds, []).get(1)).toEqual({ table: 'meals', id: 4 });
  });

  it('ignores a saved link to a feed that is gone, and odd tables', () => {
    const gone = dose(1, 'Iron', '2026-12-17', '09:45', { feed_table: 'routine', feed_id: 99 });
    const odd = dose(2, 'Iron', '2026-12-17', '09:45', { feed_table: 'sleep', feed_id: 10 });
    const links = linkDosesToFeeds([gone, odd], feeds, []);
    expect(links.size).toBe(0);
    expect(explicitFeedRef(odd)).toBeNull();
  });

  it('matches an older course dose logged with a feed by its time', () => {
    const d = dose(1, 'vitamin d', '2026-12-17', '08:30');
    expect(linkDosesToFeeds([d], feeds, [course('Vitamin D')]).get(1)).toEqual({ table: 'routine', id: 10 });
  });

  it('matches doses before a feed, and after a feed counted from its end', () => {
    const before = course('Probiotic', { feedTiming: 'relative', feedOffsetMin: -30, feedOffsetMaxMin: -30 });
    const after = course('Simethicone', { feedTiming: 'relative', feedOffsetMin: 10, feedOffsetMaxMin: 10 });
    const d1 = dose(1, 'Probiotic', '2026-12-17', '08:00');
    const d2 = dose(2, 'Simethicone', '2026-12-17', '09:00'); // 08:30 + 20 min feed + 10 min
    const d3 = dose(3, 'Probiotic', '2026-12-17', '23:40'); // the day before the 00:10 feed
    const links = linkDosesToFeeds([d1, d2, d3], feeds, [before, after]);
    expect(links.get(1)).toEqual({ table: 'routine', id: 10 });
    expect(links.get(2)).toEqual({ table: 'routine', id: 10 });
    expect(links.get(3)).toEqual({ table: 'routine', id: 11 });
  });

  it('leaves alone doses of other medicines, courses not tied to feeds, and other times', () => {
    const d1 = dose(1, 'Paracetamol', '2026-12-17', '08:30');
    const d2 = dose(2, 'Iron', '2026-12-17', '08:30');
    const d3 = dose(3, 'Vitamin D', '2026-12-17', '08:40');
    const links = linkDosesToFeeds([d1, d2, d3], feeds, [course('Iron', { feedTiming: 'none' }), course('Vitamin D')]);
    expect(links.size).toBe(0);
  });

  it('groups doses by feed in time order', () => {
    const a = dose(1, 'Iron', '2026-12-17', '08:40', { feed_table: 'routine', feed_id: 10 });
    const b = dose(2, 'Vitamin D', '2026-12-17', '08:30', { feed_table: 'routine', feed_id: 10 });
    const grouped = dosesByFeed([a, b], linkDosesToFeeds([a, b], feeds, []));
    expect(grouped.get('routine:10')?.map((d) => d.id)).toEqual([2, 1]);
  });
});
