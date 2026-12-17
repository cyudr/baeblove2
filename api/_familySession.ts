import { createHmac } from 'node:crypto';
import { getPushConfig } from './_push.ts';

/**
 * Database sign-in for devices that passed the site password.
 *
 * The site password is shared by the family, so the server signs those devices in to the
 * database as one shared "family" user of Supabase Auth. With that session the database can
 * later be closed to everyone who holds only the public key (see supabase/README.md).
 *
 * No extra setting: the user is created by this file with SUPABASE_SERVICE_ROLE_KEY the first
 * time it is needed, and its password is derived from that key, so it exists nowhere else and
 * never reaches the browser. The browser only receives the session (the same kind of session
 * an email sign-in gives).
 */

export const FAMILY_EMAIL_PREFIX = 'baelove-family@';

export interface FamilySession {
  access_token: string;
  refresh_token: string;
}

export type FamilySessionResult = { ok: true; session: FamilySession } | { ok: false; reason: string };

const clean = (v: string | undefined) => (v || '').trim().replace(/^['"]+|['"]+$/g, '').trim();

function settings() {
  const cfg = getPushConfig();
  const publicKey = clean(process.env.VITE_SUPABASE_PUB_KEY || process.env.VITE_SUPABASE_ANON_KEY);
  let host = '';
  try {
    host = new URL(cfg.supabaseUrl).hostname;
  } catch {
    host = '';
  }
  return {
    url: cfg.supabaseUrl,
    serviceKey: cfg.serviceKey,
    publicKey,
    email: host ? `${FAMILY_EMAIL_PREFIX}${host}` : '',
    password: cfg.serviceKey ? createHmac('sha256', cfg.serviceKey).update('baelove-family-login-v1').digest('hex') : '',
  };
}

type Settings = ReturnType<typeof settings>;

async function signIn(s: Settings): Promise<FamilySession | null> {
  const res = await fetch(`${s.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: s.publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: s.email, password: s.password }),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as Partial<FamilySession> | null;
  return data?.access_token && data.refresh_token ? { access_token: data.access_token, refresh_token: data.refresh_token } : null;
}

const adminHeaders = (s: Settings) => ({
  apikey: s.serviceKey,
  Authorization: `Bearer ${s.serviceKey}`,
  'Content-Type': 'application/json',
});

/** Creates the family user, or gives an existing one the expected password again. */
async function prepareUser(s: Settings): Promise<string | null> {
  const made = await fetch(`${s.url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: adminHeaders(s),
    body: JSON.stringify({ email: s.email, password: s.password, email_confirm: true, user_metadata: { baelove: 'family' } }),
  });
  if (made.ok) return null;
  if (made.status === 401 || made.status === 403) return 'The server key was not accepted by the sign-in service.';

  // Most likely the user already exists with another password (for example after the server key changed).
  for (let page = 1; page <= 20; page += 1) {
    const listed = await fetch(`${s.url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: adminHeaders(s) });
    if (!listed.ok) return 'The sign-in service did not list its users.';
    const body = (await listed.json().catch(() => null)) as { users?: Array<{ id?: string; email?: string }> } | null;
    const users = body?.users ?? [];
    const found = users.find((u) => (u.email || '').toLowerCase() === s.email.toLowerCase());
    if (found?.id) {
      const fixed = await fetch(`${s.url}/auth/v1/admin/users/${found.id}`, {
        method: 'PUT',
        headers: adminHeaders(s),
        body: JSON.stringify({ password: s.password, email_confirm: true }),
      });
      return fixed.ok ? null : 'The family sign-in could not be repaired.';
    }
    if (users.length < 200) break;
  }
  return 'The family sign-in could not be created.';
}

export function familySessionAvailable(): boolean {
  const s = settings();
  return Boolean(s.url && s.serviceKey && s.publicKey && s.email);
}

export async function getFamilySession(): Promise<FamilySessionResult> {
  const s = settings();
  if (!s.url || !s.publicKey) return { ok: false, reason: 'The database address or public key is not set.' };
  if (!s.serviceKey) return { ok: false, reason: 'SUPABASE_SERVICE_ROLE_KEY is not set.' };
  if (!s.email) return { ok: false, reason: 'The database address is not valid.' };
  try {
    const first = await signIn(s);
    if (first) return { ok: true, session: first };
    const problem = await prepareUser(s);
    if (problem) return { ok: false, reason: problem };
    const second = await signIn(s);
    return second ? { ok: true, session: second } : { ok: false, reason: 'The family sign-in exists but could not sign in.' };
  } catch {
    return { ok: false, reason: 'The sign-in service could not be reached.' };
  }
}
