import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeDeleted, keptFor, ownerOf, restoredRow, sourceOf } from '../src/lib/deletedRows';

vi.mock('../src/lib/supabase', () => ({ supabase: null }));

const memory = new Map<string, string>();
beforeAll(() => {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
      removeItem: (k: string) => void memory.delete(k),
    },
    setTimeout: (fn: () => void) => setTimeout(fn, 0),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  });
});

const entry = (type: string, data: Record<string, unknown>) => ({ table: 'entries', row: { id: 1, profile_id: '', payload: { __entry_type: type, data } } });

describe('deleted rows', () => {
  it('names a record, where it came from and whose it is', () => {
    const feed = { table: 'routine', row: { id: 1, profile_id: 7, date: '2026-03-01', time: '08:30:00', emb_mL: 40, formula_mL: 60.5, feed_duration_min: 12 } };
    expect(describeDeleted(feed)).toEqual({ kind: 'milk', title: 'Feed', date: '2026-03-01', time: '08:30', detail: '100.5 mL · 12 min' });
    expect(sourceOf(feed)).toBe('routine');
    expect(ownerOf(feed)).toBe('7');
    const bag = entry('milk_stash_item', { profileId: 'p1', containerType: 'storage-bag', remainingVolumeMl: 80, expressedDate: '2026-02-28', expressedTime: '09:00' });
    expect(describeDeleted(bag)).toMatchObject({ title: 'Milk bag', detail: '80 mL', date: '2026-02-28' });
    expect(sourceOf(bag)).toBe('entries:milk_stash_item');
    expect(ownerOf(bag)).toBeNull();
    expect(ownerOf(entry('kick_session', { profileId: 'p1' }))).toBe('p1');
  });

  it('keeps questions for the doctor apart from other notes', () => {
    expect(sourceOf({ table: 'notes', row: { remark: 'Question for the doctor' } })).toBe('notes:question');
    expect(sourceOf({ table: 'notes', row: { remark: null } })).toBe('notes');
  });

  it('counts down three days', () => {
    const h = 3_600_000;
    expect(keptFor(0, 0)).toBe('3 days left');
    expect(keptFor(30_000, 0)).toBe('3 days left');
    expect(keptFor(0, 47 * h)).toBe('2 days left');
    expect(keptFor(0, 67 * h)).toBe('5 hours left');
    expect(keptFor(0, 72 * h - 1)).toBe('1 hour left');
  });

  it('puts a row back as it was', () => {
    const row = { id: 3, time_zone: 'Asia/Tokyo', remark: 'x' };
    expect(restoredRow(row)).toEqual(row);
  });
});

describe('resuming a timer', () => {
  const load = async () => ({
    resume: await import('../src/lib/timerResume'),
    drafts: await import('../src/lib/timerDrafts'),
    sleep: await import('../src/lib/sleepTimerStore'),
    feed: await import('../src/lib/feedTimerStore'),
    nursing: await import('../src/lib/nursingTimerStore'),
  });
  const at = (minutesAgo: number) => {
    const d = new Date(Date.now() - minutesAgo * 60_000);
    const p = (n: number) => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}:00` };
  };

  beforeEach(async () => {
    memory.clear();
    const { drafts, nursing } = await load();
    nursing.resetLatchTimer();
    nursing.resetExprTimer();
    drafts.__resetTimerDraftsForTests();
  });

  it('runs a saved sleep on from its start and remembers which record it is', async () => {
    const { resume, sleep } = await load();
    const row = { id: 42, ...at(90), sleep_type: 'nap', place: 'Cot' } as never;
    expect(resume.resumeSleep('p1', row).ok).toBe(true);
    const timer = sleep.readTimer('p1');
    expect(timer).toMatchObject({ type: 'nap', place: 'Cot', resumeOf: 42 });
    expect(Math.round((Date.now() - timer!.startMs) / 60_000)).toBeGreaterThanOrEqual(90);
    // One sleep timer at a time.
    expect(resume.resumeSleep('p1', row).ok).toBe(false);
  });

  it('refuses a record from more than a day ago', async () => {
    const { resume, sleep } = await load();
    expect(resume.resumeSleep('p1', { id: 1, ...at(25 * 60), sleep_type: 'nap', place: null } as never).ok).toBe(false);
    expect(sleep.readTimer('p1')).toBeNull();
  });

  it('carries a feed on from its counted minutes', async () => {
    const { resume, feed } = await load();
    resume.resumeFeed('p1', { id: 9, ...at(60), feed_duration_min: 12 } as never);
    const t = feed.readFeedTimer('p1')!;
    expect(t).toMatchObject({ baseMs: 720_000, resumeOf: 9 });
    expect(t.startedAt).not.toBeNull();
  });

  it('never picks a side for a latch on both', async () => {
    const { resume, nursing } = await load();
    const both = { id: 'nursing-5', ...at(30), sessionType: 'latch', side: 'both', durationMin: 20 } as never;
    expect(resume.resumeNursing(both).ok).toBe(true);
    expect(nursing.isNursingDraftRunning('latch')).toBe(false);
    expect(nursing.nursingDraftSeconds('latch')).toBe(1200);
    nursing.resetLatchTimer();
    resume.resumeNursing({ id: 'nursing-6', ...at(30), sessionType: 'latch', side: 'left', durationMin: 10, leftDurationSec: 600, durationSec: 600 } as never);
    expect(nursing.isNursingDraftRunning('latch')).toBe(true);
    expect(nursing.resumedNursingSession('nursing-6')).toBe(true);
  });

  it('takes a cancelled timer up again with the same log, and only for three days', async () => {
    const { resume, drafts, sleep } = await load();
    const startMs = Date.now() - 40 * 60_000;
    sleep.writeTimer('p1', { startMs, type: 'night', resumeOf: 8 });
    sleep.writeTimer('p1', null);
    const [cancelled] = drafts.__allTimerDraftsForTests();
    expect(cancelled.status).toBe('discarded');
    expect(drafts.isRecentlyCancelled(cancelled)).toBe(true);
    expect(drafts.isRecentlyCancelled(cancelled, Date.now() + 73 * 3_600_000)).toBe(false);
    expect(resume.resumeDraft(cancelled, 'p1').ok).toBe(true);
    expect(sleep.readTimer('p1')).toMatchObject({ startMs, type: 'night', resumeOf: 8 });
    const all = drafts.__allTimerDraftsForTests();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ key: cancelled.key, status: 'running', endedAtMs: null });
  });

  it('takes a cancelled feed up again from the minutes it had', async () => {
    const { resume, drafts, feed } = await load();
    const now = Date.now();
    feed.writeFeedTimer('p1', { startedAt: null, baseMs: 300_000, firstStartMs: now - 600_000 });
    feed.writeFeedTimer('p1', null);
    const [d] = drafts.__allTimerDraftsForTests();
    resume.resumeDraft(d, 'p1');
    expect(feed.readFeedTimer('p1')).toMatchObject({ baseMs: 300_000, firstStartMs: now - 600_000 });
  });

  it('offers a deleted record its timer only when it had one', async () => {
    const { resume } = await load();
    const gone = (table: string, row: Record<string, unknown>) => ({ key: 'k', table, id: '4', deletedAtMs: Date.now(), row: { id: 4, ...at(30), ...row } });
    expect(resume.timerOfDeleted(gone('sleep', { sleep_type: 'nap' }), 'p1')?.form).toBe('sleep');
    expect(resume.timerOfDeleted(gone('activities', { kind: 'bath' }), 'p1')?.form).toBe('bath');
    expect(resume.timerOfDeleted(gone('routine', { feed_duration_min: 8 }), 'p1')?.form).toBe('feed');
    expect(resume.timerOfDeleted(gone('routine', { diaper: 'wet' }), 'p1')).toBeNull();
    expect(resume.timerOfDeleted(gone('nursing', { sessionType: 'latch', side: 'left', durationMin: 5 }), 'p1')?.form).toBe('latch');
    expect(resume.timerOfDeleted(gone('growth', { daily_weight: 5 }), 'p1')).toBeNull();
  });
});
