import { beforeAll, describe, expect, it, vi } from 'vitest';

// A tiny in-memory `active_timers` table that answers slowly, so pushes overlap.
type Row = Record<string, unknown> & { id: number };
const rows: Row[] = [];
let nextId = 1;
// Slower than the push delay, so a timer's own push and a check started by another timer overlap.
const wait = () => new Promise((r) => setTimeout(r, 1_000));

function query(op: 'select' | 'delete' | 'update' | 'insert', body?: Record<string, unknown>) {
  const filters: Array<(r: Row) => boolean> = [];
  const q = {
    eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
    is: (col: string, v: unknown) => (filters.push((r) => (r[col] ?? null) === v), q),
    order: () => q,
    limit: () => q,
    then: (resolve: (v: unknown) => void) =>
      wait().then(() => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'select') return resolve({ data: hit, error: null });
        if (op === 'delete') hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
        if (op === 'update') hit.forEach((r) => Object.assign(r, body));
        if (op === 'insert') rows.push({ ...body, id: nextId++ });
        resolve({ error: null });
      }),
  };
  return q;
}

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => query('select'),
      delete: () => query('delete'),
      update: (b: Record<string, unknown>) => query('update', b),
      insert: (b: Record<string, unknown>) => query('insert', b),
    }),
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
  },
}));

const memory = new Map<string, string>();
beforeAll(() => {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
    },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    addEventListener: () => {},
  });
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
});

describe('shared timer state', () => {
  it('keeps one database row per timer when several timers change together', { timeout: 20_000 }, async () => {
    const shared = await import('../src/lib/sharedState');
    const values: Record<string, { startMs: number } | null> = {};
    const kinds = ['sleep', 'bath', 'activity', 'feed'];
    const register = (kind: string) =>
      shared.registerSharedSlot<{ startMs: number }>({
        id: `${kind}:p1`,
        table: 'active_timers',
        profileId: 101,
        timerType: kind,
        read: () => values[kind] ?? null,
        write: (v) => {
          values[kind] = v;
        },
        toRow: (v) => ({ state: v }),
        fromRow: (r) => (r.state as { startMs: number }) ?? null,
        pushUntracked: true,
      });
    // Every timer starts at almost the same moment, and a check of every timer runs meanwhile
    // (what a change to any one timer, or the app coming back to the screen, sets off).
    kinds.forEach((kind, i) => {
      values[kind] = { startMs: 1_000 + i };
      shared.sharedSlotChanged(`${kind}:p1`);
    });
    await new Promise((r) => setTimeout(r, 300));
    kinds.forEach(register);
    await new Promise((r) => setTimeout(r, 6_000));

    const byType = kinds.map((k) => rows.filter((r) => r.timer_type === k));
    expect(byType.map((list) => list.length)).toEqual([1, 1, 1, 1]);
    expect(byType.map((list) => (list[0].state as { startMs: number }).startMs)).toEqual([1_000, 1_001, 1_002, 1_003]);

    // Clearing one timer leaves the others' rows alone.
    values.bath = null;
    shared.sharedSlotChanged('bath:p1');
    await new Promise((r) => setTimeout(r, 4_000));
    expect(rows.map((r) => r.timer_type).sort()).toEqual(['activity', 'feed', 'sleep']);
  });
});
