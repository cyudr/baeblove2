import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canLabel, hasClientIds, isClientIdRefusal, withClientIds, withoutClientIds } from '../src/lib/clientId';

const BASE = 'https://db.example/rest/v1/';

describe('client_id helpers', () => {
  it('labels plain inserts into logging tables only', () => {
    expect(canLabel('routine', { prefer: 'return=representation' }, `${BASE}routine`)).toBe(true);
    expect(canLabel('entries', {}, `${BASE}entries`)).toBe(false);
    expect(canLabel('routine', { prefer: 'resolution=merge-duplicates' }, `${BASE}routine`)).toBe(false);
    expect(canLabel('routine', {}, `${BASE}routine?on_conflict=id`)).toBe(false);
  });

  it('adds a label per row, the conflict rule and the column list, and can undo it', () => {
    const req = { url: `${BASE}routine?columns=%22date%22%2C%22time%22&select=*`, headers: { prefer: 'return=representation' }, body: [{ date: 'a' }, { date: 'b' }] };
    let n = 0;
    const out = withClientIds(req, () => `id-${(n += 1)}`);
    const url = new URL(out.url);
    expect(url.searchParams.get('on_conflict')).toBe('client_id');
    expect(url.searchParams.get('columns')).toBe('"date","time","client_id"');
    expect(out.headers.prefer).toBe('return=representation,resolution=ignore-duplicates');
    expect(out.body).toEqual([{ date: 'a', client_id: 'id-1' }, { date: 'b', client_id: 'id-2' }]);
    expect(hasClientIds(out)).toBe(true);
    // A second pass keeps the labels (a replay must send the same ones).
    expect(withClientIds(out, () => 'other').body).toEqual(out.body);
    const back = withoutClientIds(out);
    expect(back.body).toEqual(req.body);
    expect(back.headers).toEqual(req.headers);
    expect(new URL(back.url).searchParams.get('columns')).toBe('"date","time"');
    expect(new URL(back.url).searchParams.has('on_conflict')).toBe(false);
  });

  it('recognises a database without the column', () => {
    expect(isClientIdRefusal(400, { code: 'PGRST204', message: "Could not find the 'client_id' column of 'routine'" })).toBe(true);
    expect(isClientIdRefusal(400, { code: '42P10', message: 'no unique or exclusion constraint' })).toBe(true);
    expect(isClientIdRefusal(400, { code: 'PGRST204', message: "Could not find the 'foo' column" })).toBe(false);
    expect(isClientIdRefusal(401, { message: 'JWT expired' })).toBe(false);
    expect(isClientIdRefusal(500, { code: '42P10' })).toBe(false);
  });
});

/** A tiny stand-in for the database: unique client_id, optional "column missing", optional lost answers. */
function fakeDatabase() {
  const rows: Array<Record<string, unknown>> = [];
  const state = { hasColumn: true, loseAnswers: 0, hang: false, calls: 0 };
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    state.calls += 1;
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
    if (state.hang) {
      await new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    const labelled = body.some((r) => 'client_id' in r) || url.searchParams.get('on_conflict') === 'client_id';
    if (labelled && !state.hasColumn) {
      return new Response(JSON.stringify({ code: 'PGRST204', message: "Could not find the 'client_id' column of 'routine' in the schema cache" }), { status: 400 });
    }
    const saved: Array<Record<string, unknown>> = [];
    for (const r of body) {
      if (r.client_id && rows.some((x) => x.client_id === r.client_id)) continue;
      const row = { id: rows.length + 1, ...r };
      rows.push(row);
      saved.push(row);
    }
    if (state.loseAnswers > 0) {
      state.loseAnswers -= 1;
      throw new TypeError('Failed to fetch'); // saved, but the answer never arrived
    }
    return new Response(JSON.stringify(saved), { status: 201 });
  }) as typeof fetch;
  return { rows, state, fetchFn };
}

describe('saving through the offline queue', () => {
  const store = new Map<string, string>();
  const init = () => ({ method: 'POST', headers: { prefer: 'return=representation', apikey: 'k' }, body: JSON.stringify([{ date: '2026-12-17', time: '10:00' }]) });

  beforeEach(() => {
    store.clear();
    vi.resetModules();
    vi.useRealTimers();
    const win = {
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
      addEventListener: () => undefined,
      dispatchEvent: () => true,
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('CustomEvent', class { constructor(public type: string) {} });
  });

  it('sends the label, and a lost answer does not create a second row', async () => {
    const db = fakeDatabase();
    const q = await import('../src/lib/offlineQueue');
    const f = q.createOfflineFetch(db.fetchFn);
    const first = await f(`${BASE}routine`, init());
    expect(first.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].client_id).toBeTruthy();

    db.state.loseAnswers = 1; // the row is saved but the phone never hears back
    const second = await f(`${BASE}routine`, init());
    const shown = await second.json();
    expect(shown[0].id).toBeLessThan(0); // kept on the device, shown as waiting
    expect(q.getOfflineState().pending).toBe(1);
    await q.flushOfflineQueue();
    expect(q.getOfflineState().pending).toBe(0);
    expect(db.rows).toHaveLength(2); // not 3
  });

  it('gives up waiting after the time limit and sends again later', async () => {
    vi.useFakeTimers();
    const db = fakeDatabase();
    const q = await import('../src/lib/offlineQueue');
    const f = q.createOfflineFetch(db.fetchFn);
    await f(`${BASE}routine`, init());
    db.state.hang = true;
    const waiting = f(`${BASE}routine`, init());
    await vi.advanceTimersByTimeAsync(8100);
    const res = await waiting;
    expect((await res.json())[0].id).toBeLessThan(0);
    db.state.hang = false;
    await vi.advanceTimersByTimeAsync(21000); // the automatic retry
    expect(q.getOfflineState().pending).toBe(0);
    expect(db.rows).toHaveLength(2);
  });

  it('works as before on a database without the column', async () => {
    const db = fakeDatabase();
    db.state.hasColumn = false;
    const q = await import('../src/lib/offlineQueue');
    const f = q.createOfflineFetch(db.fetchFn);
    const res = await f(`${BASE}routine`, init());
    expect(res.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect('client_id' in db.rows[0]).toBe(false);
    const calls = db.state.calls;
    await f(`${BASE}routine`, init());
    expect(db.state.calls).toBe(calls + 1); // remembered: no second try with the label
    db.state.loseAnswers = 1;
    await expect(f(`${BASE}routine`, init())).rejects.toThrow(); // not queued: could duplicate
    expect(q.getOfflineState().pending).toBe(0);
  });

  it('an offline row queued with a label falls back when the column is missing', async () => {
    const db = fakeDatabase();
    db.state.hasColumn = false;
    vi.stubGlobal('navigator', { onLine: false });
    const q = await import('../src/lib/offlineQueue');
    const f = q.createOfflineFetch(db.fetchFn);
    await f(`${BASE}routine`, init());
    expect(q.getOfflineState().pending).toBe(1);
    vi.stubGlobal('navigator', { onLine: true });
    await q.flushOfflineQueue();
    expect(q.getOfflineState().pending).toBe(0);
    expect(db.rows).toHaveLength(1);
  });

  it('leaves other tables and upserts alone', async () => {
    const db = fakeDatabase();
    const q = await import('../src/lib/offlineQueue');
    const f = q.createOfflineFetch(db.fetchFn);
    await f(`${BASE}entries`, init());
    expect('client_id' in db.rows[0]).toBe(false);
  });
});
