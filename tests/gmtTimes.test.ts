import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  entryPayloadToActiveZone, isGmtRefusal, markGmtMissing, stampEdit, stampEntryPayload, stampNewRow, stampWrite, stripStamps, toActiveZone,
} from '../src/lib/gmtTimes';

const SG = 'Asia/Singapore';
const LDN = 'Europe/London';
const BASE = 'https://db.example/rest/v1/';

const store = new Map<string, string>();
const localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

beforeEach(() => {
  store.clear();
  vi.stubGlobal('window', { localStorage, setTimeout, clearTimeout, addEventListener: () => undefined, dispatchEvent: () => true });
});

describe('times in GMT', () => {
  it('adds the GMT moment and the zone to a new row, and keeps the clock time', () => {
    expect(stampNewRow('routine', { date: '2026-12-26', time: '07:30', emb_mL: 90 }, SG)).toEqual({
      date: '2026-12-26', time: '07:30', emb_mL: 90, time_zone: SG, logged_at: '2026-12-25T23:30:00.000Z',
    });
    const sleep = stampNewRow('sleep', { date: '2026-12-26', time: '23:00', end_date: '2026-12-27', end_time: '01:00' }, SG);
    expect(sleep.ended_at).toBe('2026-12-26T17:00:00.000Z');
    expect(stampNewRow('routine', { date: '2026-12-26', time: null }, SG).logged_at).toBeNull();
    expect(stampNewRow('notes', { notes: 'x' }, SG)).toEqual({ notes: 'x', time_zone: SG });
  });

  it('shows a row in the zone in use, and keeps rows of a database without the column', () => {
    const row = { id: 1, date: '2026-12-26', time: '07:30:00', time_zone: SG, logged_at: '2026-12-25T23:30:00+00:00' };
    expect(toActiveZone('routine', row, SG)).toBe(row);
    expect(toActiveZone('routine', row, LDN)).toMatchObject({ date: '2026-12-25', time: '23:30:00' });
    const old = { id: 2, date: '2026-12-26', time: '07:30:00' };
    expect(toActiveZone('routine', old, LDN)).toBe(old);
    // Saved before the column existed: Singapore time.
    expect(toActiveZone('routine', { ...old, time_zone: null, logged_at: null }, LDN)).toMatchObject({ date: '2026-12-25', time: '23:30:00' });
    expect(toActiveZone('growth', { id: 3, date: '2026-12-26', time: null, time_zone: SG }, LDN)).toMatchObject({ date: '2026-12-26', time: null });
  });

  it('trusts the clock time when it was changed after the GMT time was written', () => {
    const row = { id: 1, date: '2026-12-26', time: '09:00:00', time_zone: SG, logged_at: '2026-12-25T23:30:00+00:00' };
    expect(toActiveZone('routine', row, LDN)).toMatchObject({ date: '2026-12-26', time: '01:00:00' });
  });

  it('moves the whole row to this zone when one half of its time is edited', () => {
    toActiveZone('sleep', { id: 7, date: '2026-12-26', time: '07:30:00', end_date: null, end_time: null, time_zone: SG }, LDN);
    expect(stampEdit('sleep', '7', { end_date: '2026-12-26', end_time: '00:30' }, LDN)).toEqual({
      date: '2026-12-25', time: '23:30:00', end_date: '2026-12-26', end_time: '00:30', time_zone: LDN,
      logged_at: '2026-12-25T23:30:00.000Z', ended_at: '2026-12-26T00:30:00.000Z',
    });
    const remark = { remark: 'x' };
    expect(stampEdit('sleep', '7', remark, LDN)).toBe(remark);
    expect(stampEdit('sleep', '8', { time: '10:00' }, SG)).toEqual({ time: '10:00', time_zone: SG });
  });

  it('round trips milk stash items in JSON', () => {
    const item = { id: 'a', expressedDate: '2026-12-26', expressedTime: '07:30', location: 'fridge' };
    const saved = stampEntryPayload('milk_stash_item', { ...item, timeZone: SG }) as Record<string, unknown>;
    expect(saved.expressedAt).toBe('2026-12-25T23:30:00.000Z');
    expect(entryPayloadToActiveZone('milk_stash_item', saved, LDN)).toMatchObject({ expressedDate: '2026-12-25', expressedTime: '23:30', timeZone: LDN });
    expect(entryPayloadToActiveZone('milk_stash_item', item, SG)).toBe(item);
    expect(entryPayloadToActiveZone('profile', item, LDN)).toBe(item);
  });

  it('names the new columns in the request, and can take them out again', () => {
    const p = { url: new URL(`${BASE}routine?columns=%22date%22%2C%22time%22&select=*`), table: 'routine', method: 'POST' };
    const out = stampWrite(p, JSON.stringify([{ date: '2026-12-26', time: '08:00' }]))!;
    expect(new URL(out.url).searchParams.get('columns')).toBe('"date","time","time_zone","logged_at"');
    const back = stripStamps('routine', { url: out.url, body: JSON.parse(out.body) });
    expect(back.body).toEqual([{ date: '2026-12-26', time: '08:00' }]);
    expect(new URL(back.url).searchParams.get('columns')).toBe('"date","time"');
    expect(stampWrite({ ...p, table: 'push_subscriptions' }, '{}')).toBeNull();
    markGmtMissing('routine');
    expect(stampWrite(p, JSON.stringify([{ date: '2026-12-26', time: '08:00' }]))).toBeNull();
  });
});

describe('saving to a database without the columns', () => {
  const refusal = (column: string) =>
    new Response(JSON.stringify({ code: 'PGRST204', message: `Could not find the '${column}' column of 'routine' in the schema cache` }), { status: 400 });
  const request = { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify([{ date: '2026-12-26', time: '08:00' }]) };

  it('sends the row again as before, and remembers', async () => {
    vi.resetModules();
    vi.stubGlobal('navigator', { onLine: true });
    const { createOfflineFetch } = await import('../src/lib/offlineQueue');
    const bodies: Array<Record<string, unknown>> = [];
    const send = createOfflineFetch((async (_url: string, init: RequestInit) => {
      const row = JSON.parse(String(init.body))[0];
      bodies.push(row);
      return 'logged_at' in row ? refusal('logged_at') : new Response(JSON.stringify([{ id: 1, ...row }]), { status: 201 });
    }) as typeof fetch);
    const res = await send(`${BASE}routine?select=*`, request);
    expect(res.status).toBe(201);
    const count = bodies.length;
    expect(bodies[count - 1]).toMatchObject({ date: '2026-12-26', time: '08:00' });
    expect('time_zone' in bodies[count - 1]).toBe(false);
    await send(`${BASE}routine?select=*`, request);
    expect(bodies.length).toBe(count + 1);
  });

  it('sends a row kept while offline without the columns too', async () => {
    vi.resetModules();
    const nav = { onLine: false };
    vi.stubGlobal('navigator', nav);
    const { createOfflineFetch, flushOfflineQueue, getOfflineState } = await import('../src/lib/offlineQueue');
    const sent: Array<Record<string, unknown>> = [];
    const send = createOfflineFetch((async (_url: string, init: RequestInit) => {
      const row = JSON.parse(String(init.body))[0];
      if ('time_zone' in row) return refusal('time_zone');
      sent.push(row);
      return new Response('[]', { status: 201 });
    }) as typeof fetch);
    const res = await send(`${BASE}routine?select=*`, request);
    expect((await res.json())[0]).toMatchObject({ time: '08:00', id: -1 });
    expect(getOfflineState().pending).toBe(1);
    nav.onLine = true;
    await flushOfflineQueue();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ date: '2026-12-26', time: '08:00' });
    expect(getOfflineState().pending).toBe(0);
  });

  it('knows its own refusal from others', () => {
    expect(isGmtRefusal('routine', 400, { code: 'PGRST204', message: "Could not find the 'logged_at' column of 'routine'" })).toBe(true);
    expect(isGmtRefusal('routine', 400, { code: 'PGRST204', message: "Could not find the 'client_id' column of 'routine'" })).toBe(false);
    expect(isGmtRefusal('routine', 500, { code: 'PGRST204', message: "'logged_at'" })).toBe(false);
  });
});
