import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// No database in unit tests: drafts stay on the "device" (a fake localStorage).
vi.mock('../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../src/lib/entriesStorage', () => ({ getProfileNumericId: (id: string) => (id === 'p1' ? 101 : 202) }));

const memory = new Map<string, string>();
beforeAll(() => {
  const fakeWindow = {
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
  };
  vi.stubGlobal('window', fakeWindow);
});

async function load() {
  const drafts = await import('../src/lib/timerDrafts');
  const sleep = await import('../src/lib/sleepTimerStore');
  const activity = await import('../src/lib/activityTimerStore');
  return { drafts, sleep, activity };
}

describe('timer drafts', () => {
  beforeEach(async () => {
    memory.clear();
    (await load()).drafts.__resetTimerDraftsForTests();
  });

  it('makes a running draft when a timer starts and completes it when the record is saved', async () => {
    const { drafts, sleep } = await load();
    const startMs = Date.UTC(2026, 11, 18, 1, 0);
    sleep.writeTimer('p1', { startMs, type: 'nap' });
    let all = drafts.__allTimerDraftsForTests();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ form: 'sleep', profileId: 101, status: 'running', startedAtMs: startMs, fields: { type: 'nap' } });
    const key = all[0].key;

    // Moving the start updates the same draft (progress), it does not make a second one.
    sleep.writeTimer('p1', { startMs: startMs - 600_000, type: 'nap' });
    all = drafts.__allTimerDraftsForTests();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ key, startedAtMs: startMs - 600_000, state: { startMs: startMs - 600_000, type: 'nap' } });

    sleep.writeTimer('p1', null, { status: 'completed', recordTable: 'sleep', recordId: 42 });
    all = drafts.__allTimerDraftsForTests();
    expect(all[0]).toMatchObject({ key, status: 'completed', recordTable: 'sleep', recordId: '42' });
  });

  it('keeps different forms and profiles apart', async () => {
    const { drafts, sleep, activity } = await load();
    sleep.writeTimer('p1', { startMs: 1_000, type: 'night' });
    activity.writeActivityTimer('p1', 'bath', { startMs: 2_000, activity: 'Bath' });
    activity.writeActivityTimer('p1', 'activity', { startMs: 3_000, activity: 'Tummy time' });
    sleep.writeTimer('p2', { startMs: 4_000, type: 'nap' });
    const all = drafts.__allTimerDraftsForTests();
    expect(all.map((d) => `${d.form}:${d.profileId}:${d.startedAtMs}`).sort()).toEqual([
      'activity:101:3000',
      'bath:101:2000',
      'sleep:101:1000',
      'sleep:202:4000',
    ]);
    // Resetting the bath discards only the bath draft.
    activity.writeActivityTimer('p1', 'bath', null);
    const byForm = Object.fromEntries(drafts.__allTimerDraftsForTests().filter((d) => d.profileId === 101).map((d) => [d.form, d.status]));
    expect(byForm).toEqual({ sleep: 'running', bath: 'discarded', activity: 'running' });
  });

  it('"Finish later" keeps a stopped draft that can be completed afterwards', async () => {
    const { drafts, activity } = await load();
    activity.writeActivityTimer('p1', 'activity', { startMs: 0, activity: 'Play' });
    activity.writeActivityTimer('p1', 'activity', null, {
      status: 'stopped',
      endedAtMs: 15 * 60_000,
      fields: { caregiver: 'Mum' },
    });
    const [d] = drafts.__allTimerDraftsForTests();
    expect(d).toMatchObject({ status: 'stopped', endedAtMs: 900_000, durationSec: 900, fields: { activity: 'Play', caregiver: 'Mum' } });

    // A new timer in the same slot gets its own draft; the stopped one stays.
    activity.writeActivityTimer('p1', 'activity', { startMs: 2_000_000, activity: 'Reading' });
    expect(drafts.__allTimerDraftsForTests().filter((x) => x.status === 'running')).toHaveLength(1);
    expect(drafts.__allTimerDraftsForTests()).toHaveLength(2);

    drafts.closeTimerDraft(d.key, { status: 'completed', recordTable: 'activities', recordId: 7 });
    expect(drafts.getTimerDraft(d.key)).toMatchObject({ status: 'completed', recordId: '7' });
  });

  it('closes a draft it never saw by its slot', async () => {
    const { drafts } = await load();
    drafts.timerDraftEnded('latch', null, { status: 'completed', recordTable: 'nursing', recordId: 'abc' });
    const [d] = drafts.__allTimerDraftsForTests();
    expect(d).toMatchObject({ form: 'latch', profileId: null, status: 'completed', recordId: 'abc', bySlot: true });
  });

  it('survives a reload from storage', async () => {
    const { drafts, sleep } = await load();
    sleep.writeTimer('p1', { startMs: 5_000, type: 'nap' });
    const stored = JSON.parse(memory.get('bae_timer_drafts_v1') ?? '{}') as Record<string, { status: string; pending: boolean }>;
    expect(Object.values(stored)).toEqual([expect.objectContaining({ status: 'running', pending: true })]);
    expect(drafts.__allTimerDraftsForTests()).toHaveLength(1);
  });

  it('tracks the latch and pump timers as separate family drafts', async () => {
    const { drafts } = await load();
    const nursing = await import('../src/lib/nursingTimerStore');
    nursing.toggleLatchSide('left', { date: '2026-12-18', time: '09:00' });
    nursing.toggleExprSide('right', { date: '2026-12-18', time: '09:05' });
    let all = drafts.__allTimerDraftsForTests();
    expect(all.map((d) => `${d.form}:${d.profileId}:${d.status}`).sort()).toEqual(['latch:null:running', 'pump:null:running']);
    nursing.pauseLatchTimer();
    nursing.resetLatchTimer({ status: 'completed', recordTable: 'nursing', recordId: 's1' });
    nursing.resetExprTimer();
    all = drafts.__allTimerDraftsForTests();
    const byForm = Object.fromEntries(all.map((d) => [d.form, `${d.status}:${d.recordId ?? ''}`]));
    expect(byForm).toEqual({ latch: 'completed:s1', pump: 'discarded:' });
  });

  it('runs all six timers at once without one touching another', async () => {
    const { drafts, sleep, activity } = await load();
    const feed = await import('../src/lib/feedTimerStore');
    const nursing = await import('../src/lib/nursingTimerStore');
    nursing.resetLatchTimer();
    nursing.resetExprTimer();
    drafts.__resetTimerDraftsForTests();
    const t = Date.UTC(2026, 11, 19, 1, 0);
    sleep.writeTimer('p1', { startMs: t, type: 'nap' });
    activity.writeActivityTimer('p1', 'bath', { startMs: t + 1_000, activity: 'Bath' });
    activity.writeActivityTimer('p1', 'activity', { startMs: t + 2_000, activity: 'Tummy time' });
    feed.writeFeedTimer('p1', { startedAt: t + 3_000, baseMs: 0, firstStartMs: t + 3_000 });
    nursing.toggleLatchSide('left', { date: '2026-12-19', time: '09:00' });
    nursing.toggleExprSide('right', { date: '2026-12-19', time: '09:01' });
    // A second child's sleep runs too.
    sleep.writeTimer('p2', { startMs: t + 4_000, type: 'night' });

    const running = () =>
      drafts
        .__allTimerDraftsForTests()
        .filter((d) => d.status === 'running')
        .map((d) => `${d.form}:${d.profileId}`)
        .sort();
    expect(running()).toEqual(['activity:101', 'bath:101', 'feed:101', 'latch:null', 'pump:null', 'sleep:101', 'sleep:202']);
    const keys = new Set(drafts.__allTimerDraftsForTests().map((d) => d.key));
    expect(keys.size).toBe(7);

    // Each timer's own state stays as it was while the others change.
    feed.writeFeedTimer('p1', { startedAt: null, baseMs: 60_000, firstStartMs: t + 3_000 });
    activity.writeActivityTimer('p1', 'bath', null, { status: 'completed', recordTable: 'activities', recordId: 7 });
    sleep.writeTimer('p1', null, { status: 'stopped', endedAtMs: t + 3_600_000 });
    nursing.resetLatchTimer({ status: 'completed', recordTable: 'nursing', recordId: 'n1' });
    expect(running()).toEqual(['activity:101', 'feed:101', 'pump:null', 'sleep:202']);
    expect(sleep.readTimer('p2')).toEqual({ startMs: t + 4_000, type: 'night' });
    expect(activity.readActivityTimer('p1', 'activity')).toEqual({ startMs: t + 2_000, activity: 'Tummy time' });
    expect(feed.readFeedTimer('p1')).toEqual({ startedAt: null, baseMs: 60_000, firstStartMs: t + 3_000 });
    expect(nursing.isNursingDraftRunning('pump')).toBe(true);

    const byForm = (form: string, pid: number | null) =>
      drafts.__allTimerDraftsForTests().find((d) => d.form === form && d.profileId === pid);
    expect(byForm('bath', 101)).toMatchObject({ status: 'completed', recordTable: 'activities', recordId: '7' });
    expect(byForm('sleep', 101)).toMatchObject({ status: 'stopped' });
    expect(byForm('latch', null)).toMatchObject({ status: 'completed', recordId: 'n1' });
    expect(byForm('feed', 101)).toMatchObject({ status: 'running', durationSec: 60 });
  });

  it('shares the latch and pump timers as separate rows: one never overwrites the other', async () => {
    const nursing = await import('../src/lib/nursingTimerStore');
    nursing.resetLatchTimer();
    nursing.resetExprTimer();
    memory.delete('bae_shared_sync_v1');
    nursing.toggleLatchSide('left', { date: '2026-12-19', time: '10:00' });
    const changed = () => Object.keys(JSON.parse(memory.get('bae_shared_sync_v1') ?? '{}')).sort();
    expect(changed()).toEqual(['nursing:latch']);
    expect(nursing.getNursingTimerPart('pump')).toBeNull();

    // Another phone starts the pump: the latch running here is kept.
    const latchBefore = nursing.getNursingTimerPart('latch');
    const remotePump = {
      exprLeft: { accumMs: 0, runningSince: 5_000 },
      exprRight: { accumMs: 0, runningSince: 5_000 },
      exprTotal: { accumMs: 0, runningSince: 5_000 },
      exprStartedAt: { date: '2026-12-19', time: '10:01' },
      power: null,
      exprWasPower: false,
      // A stray latch field in the row is ignored.
      latchLeft: { accumMs: 0, runningSince: null },
    };
    nursing.adoptRemoteNursingPart('pump', remotePump);
    expect(nursing.getNursingTimerPart('latch')).toEqual(latchBefore);
    expect(nursing.getNursingTimerPart('pump')).toMatchObject({ exprStartedAt: { date: '2026-12-19', time: '10:01' } });

    // The other phone saves its pump: only the pump clears here.
    nursing.adoptRemoteNursingPart('pump', null);
    expect(nursing.getNursingTimerPart('pump')).toBeNull();
    expect(nursing.getNursingTimerPart('latch')).toEqual(latchBefore);
  });
});
