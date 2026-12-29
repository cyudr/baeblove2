import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { parseSpokenLog } from '../api/quick-add.ts';
import { isFeedDue } from '../src/lib/appBadge';
import { logLinkKind } from '../src/lib/logLinks';

const KEY = 'unit-test-log-key-0123456789';
const DB = 'http://database.test';
const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];
let refuse = false;
let server: Server;
let base = '';
const realFetch = globalThis.fetch;

beforeAll(async () => {
  server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/quick-add`;
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(DB)) return realFetch(input, init);
    const u = new URL(url);
    const method = init?.method ?? 'GET';
    calls.push({ method, path: u.pathname, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (method === 'POST') return refuse ? Response.json({ code: '23505' }, { status: 409 }) : new Response(null, { status: 201 });
    if (u.searchParams.get('payload->>__entry_type') === 'eq.setting') {
      return Response.json([{ id: 8, payload: { data: { key: 'day_times', value: { timeZone: 'Asia/Singapore' } } } }]);
    }
    return Response.json([{ id: 7, payload: { __entry_type: 'profile', data: { id: 'p', name: 'Test', type: 'baby', dateOfEvent: '2026-11-01' } } }]);
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server.close();
});
beforeEach(() => {
  calls.length = 0;
  refuse = false;
  vi.stubEnv('BAEBLOVE_LOG_KEY', KEY);
  vi.stubEnv('VITE_SUPABASE_URL', DB);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service');
});

const say = async (text: string, key = KEY) => {
  const res = await fetch(base, { method: 'POST', headers: { 'x-log-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ say: text, by: 'Mum' }) });
  return { status: res.status, message: ((await res.json()) as { message: string }).message };
};

describe('spoken logs', () => {
  it.each([
    ['Wet diaper', { diaper: 'Wet', ebmMl: null, formulaMl: null, minutesAgo: 0 }],
    ['wet and dirty diaper', { diaper: 'Mixed', ebmMl: null, formulaMl: null, minutesAgo: 0 }],
    ['90 ml of formula', { diaper: null, ebmMl: null, formulaMl: 90, minutesAgo: 0 }],
    ['90ml formula', { diaper: null, ebmMl: null, formulaMl: 90, minutesAgo: 0 }],
    ['60 breast milk and 32.5 formula 20 minutes ago', { diaper: null, ebmMl: 60, formulaMl: 32.5, minutesAgo: 20 }],
    ['formula 90 and wet diaper', { diaper: 'Wet', ebmMl: null, formulaMl: 90, minutesAgo: 0 }],
  ])('%s', (text, log) => expect(parseSpokenLog(text)).toEqual(log));

  it.each(['', 'hello', '90', 'bottle 90', 'formula', '900 formula', '90 formula and 40 formula', 'not wet', 'delete the last diaper', 'wet diaper 2 hours ago', 'wet diaper yesterday'])(
    'refuses "%s"',
    (text) => expect(parseSpokenLog(text)).toHaveProperty('error')
  );
});

describe('the address', () => {
  it('adds one row in the family time zone, and never edits or deletes', async () => {
    const { status, message } = await say('wet diaper');
    expect(status).toBe(200);
    expect(message).toMatch(/^Saved: wet diaper, \d\d:\d\d\.$/);
    const writes = calls.filter((c) => c.method !== 'GET');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/rest/v1/routine', body: { profile_id: 7, diaper: 'Wet', name: 'Mum', time_zone: 'Asia/Singapore' } });
  });

  it('says so when the same words were already saved', async () => {
    refuse = true;
    expect((await say('wet diaper')).message).toMatch(/^Already saved/);
  });

  it('touches nothing with a wrong key, unclear words, or before the key is set', async () => {
    expect((await say('wet diaper', 'wrong')).status).toBe(401);
    expect((await say('hello')).status).toBe(400);
    vi.stubEnv('BAEBLOVE_LOG_KEY', 'short');
    expect((await say('wet diaper', 'short')).status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});

describe('links and the icon number', () => {
  it('only opens known forms', () => {
    expect(logLinkKind('?log=Diaper')).toBe('diaper');
    expect(logLinkKind('?log=constructor')).toBeNull();
    expect(logLinkKind('')).toBeNull();
  });

  it('counts a feed only while it is due and its records have not changed', () => {
    const records: unknown[] = [];
    const now = Date.now();
    expect(isFeedDue({ dueMs: now - 1000, records }, records, now)).toBe(true);
    expect(isFeedDue({ dueMs: now + 1000, records }, records, now)).toBe(false);
    expect(isFeedDue({ dueMs: now - 1000, records }, [], now)).toBe(false);
    expect(isFeedDue(null, records, now)).toBe(false);
  });
});
