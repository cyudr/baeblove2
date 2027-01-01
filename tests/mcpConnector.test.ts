import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/mcp.ts';
import { isAllowedRedirect } from '../api/_mcpAuth.ts';
import { RECORD_KINDS } from '../api/_mcpData.ts';
import { APP_CONFIG } from '../src/appConfig.ts';

const SECRET = 'unit-test-secret-0123456789abcdef';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const DB = 'http://database.test';
const VERIFIER = 'v'.repeat(50);

const row = (id: number, over: Record<string, unknown>) => ({ id, profile_id: 7, time_zone: 'Asia/Singapore', created_at: '2026-12-01T00:00:00Z', ...over });
const TABLES: Record<string, unknown[]> = {
  routine: [
    row(1, { date: '2026-12-10', time: '08:00:00', emb_mL: 60, diaper: 'Wet' }),
    row(2, { date: '2026-12-10', time: '08:20:00', formula_mL: 30 }),
    row(3, { date: '2026-12-11', time: '03:00:00', emb_mL: 80 }),
    row(4, { profile_id: 99, date: '2026-12-10', time: '09:00:00', emb_mL: 500 }),
  ],
  // Logged only in Nursing: never counted as a feed.
  nursing: [
    row(1, { profile_id: null, date: '2026-12-10', time: '13:00:00', sessionType: 'latch', side: 'right', durationMin: 15 }),
  ],
  sleep: [row(1, { date: '2026-12-10', time: '06:00:00', end_date: '2026-12-10', end_time: '08:00:00', duration_min: 120 })],
  appConfig: [
    { id: 1, profile_id: 7, remark: 'milk_formula_config', maxMlPerKg: 150, waterMl: null },
    { id: 2, profile_id: 7, remark: 'scoop_prep_row', waterMl: 60, scoops: 2, created_at: '2026-12-01T00:00:00Z' },
    { id: 3, profile_id: 99, remark: 'milk_formula_config', maxMlPerKg: 1 },
  ],
  app_versions: [{ id: 1, version: '1.50.0', released_at: '2027-01-01T03:51:31+00:00', kind: 'feature', title: 'feat: x' }],
  timer_drafts: [
    { id: 5, profile_id: null, form: 'pump', status: 'completed', started_at: '2026-12-10T20:00:00+00:00', ended_at: '2026-12-10T20:15:00+00:00', state: { runs: 1 } },
  ],
};
const ENTRIES: Record<string, unknown[]> = {
  profile: [{ id: 7, payload: { __entry_type: 'profile', data: { id: 'p', name: 'Test', type: 'baby', dateOfEvent: '2026-11-01' } } }],
  setting: [{ id: 8, payload: { data: { key: 'day_times', value: { dayBreak: '07:00', timeZone: 'Asia/Singapore' } } } }],
};

let server: Server;
let base = '';
const calls: Array<{ method: string; url: string }> = [];
const realFetch = globalThis.fetch;

beforeAll(async () => {
  server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/mcp`;
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(DB)) return realFetch(input, init);
    calls.push({ method: init?.method ?? 'GET', url });
    const u = new URL(url);
    const table = u.pathname.split('/').pop()!;
    const type = u.searchParams.get('payload->>__entry_type')?.slice(3) ?? 'profile';
    return Response.json((table === 'entries' ? ENTRIES[type] : TABLES[table]) ?? []);
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server.close();
});
beforeEach(() => {
  calls.length = 0;
  vi.stubEnv('BAEBLOVE_MCP_SECRET', SECRET);
  vi.stubEnv('VITE_SUPABASE_URL', DB);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service');
});

const form = (fields: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(fields), redirect: 'manual' as const });
const request = {
  response_type: 'code', client_id: 'c', redirect_uri: CALLBACK, state: 's&1', code_challenge_method: 'S256',
  code_challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
};

async function signIn(): Promise<{ access_token: string; refresh_token: string }> {
  const page = await fetch(`${base}/authorize`, form({ ...request, secret: SECRET }));
  expect(page.status).toBe(303);
  const back = new URL(page.headers.get('location')!);
  expect(back.origin + back.pathname).toBe(CALLBACK);
  expect(back.searchParams.get('state')).toBe('s&1');
  const got = await fetch(
    `${base}/token`,
    form({ grant_type: 'authorization_code', code: back.searchParams.get('code')!, redirect_uri: CALLBACK, client_id: 'c', code_verifier: VERIFIER })
  );
  expect(got.status).toBe(200);
  return got.json();
}

async function ask(token: string, name: string, args: Record<string, unknown> = {}) {
  const res = await fetch(base, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const body = await res.text();
  const message = JSON.parse(body.startsWith('{') ? body : body.split('\n').find((l) => l.startsWith('data: {'))!.slice(6));
  return message.result as { isError?: boolean; content: Array<{ text: string }> };
}

describe('Claude connector sign-in', () => {
  it('sends codes only to Claude or this computer', () => {
    expect(isAllowedRedirect(CALLBACK)).toBe(true);
    expect(isAllowedRedirect('http://localhost:3118/callback')).toBe(true);
    for (const bad of ['https://evil.com/api/mcp/auth_callback', 'https://claude.ai.evil.com/api/mcp/auth_callback', 'http://localhost@evil.com/', 'javascript:alert(1)', '']) {
      expect(isAllowedRedirect(bad)).toBe(false);
    }
  });

  it('is off without a secret, and with a short one', async () => {
    for (const value of ['', 'short']) {
      vi.stubEnv('BAEBLOVE_MCP_SECRET', value);
      expect((await fetch(base, { method: 'POST' })).status).toBe(503);
    }
  });

  it('asks for sign-in without a valid token', async () => {
    const res = await fetch(base, { method: 'POST' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${base}/resource-metadata"`);
    expect((await fetch(base, { method: 'POST', headers: { Authorization: `Bearer ${SECRET}` } })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('refuses a wrong secret, a wrong verifier, and a refresh token used as access', async () => {
    expect((await fetch(`${base}/authorize`, form({ ...request, secret: 'nope' }))).status).toBe(403);
    const tokens = await signIn();
    expect((await fetch(base, { method: 'POST', headers: { Authorization: `Bearer ${tokens.refresh_token}` } })).status).toBe(401);
    const page = await fetch(`${base}/authorize`, form({ ...request, secret: SECRET }));
    const code = new URL(page.headers.get('location')!).searchParams.get('code')!;
    const bad = await fetch(`${base}/token`, form({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK, client_id: 'c', code_verifier: 'x' }));
    expect(await bad.json()).toEqual({ error: 'invalid_grant' });
  });

  it('disconnects when the secret changes', async () => {
    const { access_token } = await signIn();
    vi.stubEnv('BAEBLOVE_MCP_SECRET', `${SECRET}-new`);
    expect((await fetch(base, { method: 'POST', headers: { Authorization: `Bearer ${access_token}` } })).status).toBe(401);
  });
});

describe('Claude connector data', () => {
  it('counts days like the app and only ever reads', async () => {
    const { access_token } = await signIn();
    const zoneBefore = new Date(0).getTimezoneOffset();
    const res = await ask(access_token, 'baeblove_get_daily_totals', { from: '2026-12-09', to: '2026-12-10' });
    const { days } = JSON.parse(res.content[0].text);
    // Day restarts at 7 AM: the 3 AM feed counts on the day before, and the sleep is split.
    // 8:00 and 8:20 are one feed. The other child's feed is left out.
    expect(days).toEqual([
      { date: '2026-12-09', sleep_min: 60 },
      { date: '2026-12-10', feeds: 2, milk_mL: 170, ebm_mL: 140, formula_mL: 30, diapers: 1, wet_only: 1, sleep_min: 60 },
    ]);
    expect(new Date(0).getTimezoneOffset()).toBe(zoneBefore);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('gives single records without internal columns, page by page', async () => {
    const { access_token } = await signIn();
    const res = await ask(access_token, 'baeblove_get_records', { kind: 'feeds_and_diapers', from: '2026-12-10', to: '2026-12-11', limit: 1 });
    expect(JSON.parse(res.content[0].text)).toMatchObject({
      total: 3,
      next_offset: 1,
      records: [{ date: '2026-12-11', time: '03:00', ebm_mL: 80 }],
    });
  });

  it('covers every table the app loads', () => {
    const covered = new Set<string>(Object.values(RECORD_KINDS).map((k) => k.table));
    expect(Object.values(APP_CONFIG.storage.tables).filter((t) => !covered.has(t))).toEqual([]);
    expect(covered.has('push_subscriptions')).toBe(false);
  });

  it('gives settings, the preparation table, timers and all saved fields', async () => {
    const { access_token } = await signIn();
    const read = async (name: string, args = {}) => JSON.parse((await ask(access_token, name, args)).content[0].text);
    expect(await read('baeblove_get_settings')).toMatchObject({
      family_settings: { day_times: { dayBreak: '07:00' } },
      child_settings: [{ setting: 'milk_formula_config', maxMlPerKg: 150 }],
    });
    const records = async (kind: string, more = {}) => (await read('baeblove_get_records', { kind, ...more })).records;
    expect(await records('milk_prep_table')).toMatchObject([{ waterMl: 60, scoops: 2 }]);
    // 8 PM GMT is 4 AM the next day in Singapore.
    expect(await records('timer_history')).toMatchObject([{ date: '2026-12-11', time: '04:00', ended: '2026-12-11 04:15', status: 'completed' }]);
    expect(await records('timer_history', { all_fields: true })).toMatchObject([{ id: 5, state: { runs: 1 }, started_at: '2026-12-10T20:00:00+00:00' }]);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('reads the version history without asking for a child, which that table does not have', async () => {
    const { access_token } = await signIn();
    const out = await ask(access_token, 'baeblove_get_records', { kind: 'app_versions' });
    expect(out.content[0].text).toContain('1.50.0');
    const url = calls.map((c) => decodeURIComponent(c.url)).find((u) => u.includes('/app_versions?'));
    expect(url).not.toContain('profile_id');
  });

  it('cannot reach other tables', async () => {
    const { access_token } = await signIn();
    calls.length = 0;
    expect((await ask(access_token, 'baeblove_get_records', { kind: 'push_subscriptions' })).isError).toBe(true);
    expect(calls).toHaveLength(0);
  });
});
