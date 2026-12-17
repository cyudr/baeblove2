import type { IncomingMessage } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Server-side site password check for API routes.
 *
 * Valid passwords are the values of every env var whose name starts with
 * `bae_Key` or `VITE_bae_Key` (the same vars the client-side PasswordGate uses),
 * read from process.env at request time, so they never need to reach the browser.
 *
 * The browser never holds the password itself. It sends what the person typed to
 * /api/login once and gets back a signed token (see issueSiteToken); the token is accepted
 * wherever the password is.
 *
 * The caller supplies the password or the token in one of:
 *   - header `x-site-password: <password>`
 *   - header `Authorization: Bearer <password>`
 *   - query string `?key=<password>` (handy in a browser tab; note it appears in request logs)
 */
export function getServerSitePasswords(): string[] {
  const out = new Set<string>();
  for (const [name, raw] of Object.entries(process.env)) {
    if (!name.startsWith('bae_Key') && !name.startsWith('VITE_bae_Key')) continue;
    const value = (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
    if (value) out.add(value);
  }
  return Array.from(out);
}

function firstHeader(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value || '').trim();
}

function readSuppliedPassword(req: IncomingMessage): string {
  const direct = firstHeader(req.headers['x-site-password']);
  if (direct) return direct;

  const auth = firstHeader(req.headers.authorization);
  const bearer = auth.match(/^Bearer\s+(.+)$/i);
  if (bearer) return bearer[1].trim();

  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return (url.searchParams.get('key') || '').trim();
  } catch {
    return '';
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}


/* ---------- signed site token ---------- */

const TOKEN_PREFIX = 'bst1';
/** How long a token from /api/login lasts (matches APP_CONFIG.auth.sessionDurationDays). */
export const SITE_TOKEN_DAYS = 30;

/** Signing key made from the passwords themselves: no extra setting, and changing a password ends old tokens. */
function tokenSecret(passwords: string[]): Buffer {
  return createHash('sha256').update(`bae-site-token-v1\n${[...passwords].sort().join('\n')}`).digest();
}

function sign(expiresAt: number, passwords: string[]): string {
  return createHmac('sha256', tokenSecret(passwords)).update(`${TOKEN_PREFIX}.${expiresAt}`).digest('base64url');
}

/** A token that proves the site password was entered, valid for SITE_TOKEN_DAYS. */
export function issueSiteToken(): { token: string; expiresAt: number } | null {
  const passwords = getServerSitePasswords();
  if (passwords.length === 0) return null;
  const expiresAt = Date.now() + SITE_TOKEN_DAYS * 86_400_000;
  return { token: `${TOKEN_PREFIX}.${expiresAt}.${sign(expiresAt, passwords)}`, expiresAt };
}

function isValidSiteToken(supplied: string, passwords: string[]): boolean {
  const parts = supplied.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  return safeEqual(parts[2], sign(expiresAt, passwords));
}

/** True when `supplied` is one of the site passwords (constant-time, no early exit). */
export function isSitePassword(supplied: string): boolean {
  let match = false;
  for (const pw of getServerSitePasswords()) {
    if (supplied && safeEqual(supplied, pw)) match = true;
  }
  return match;
}

export type SiteAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

export function checkSitePassword(req: IncomingMessage): SiteAuthResult {
  const passwords = getServerSitePasswords();
  if (passwords.length === 0) {
    return {
      ok: false,
      status: 503,
      error: 'No site password is configured on the server (set a bae_Key* environment variable).',
    };
  }
  const supplied = readSuppliedPassword(req);
  const match = isSitePassword(supplied) || isValidSiteToken(supplied, passwords);
  return match
    ? { ok: true }
    : {
        ok: false,
        status: 401,
        error: 'Site password required. Send it as the x-site-password header or ?key=<password>.',
      };
}

const flagOn = (v: string | undefined) => ['1', 'true'].includes((v || '').trim().toLowerCase());
const cleanEnv = (v: string | undefined) => (v || '').trim().replace(/^['"]+|['"]+$/g, '').trim();

/** True when the app asks for a site password or an email sign-in before it opens. */
export function isSiteGateOn(): boolean {
  return flagOn(process.env.baepass_Key || process.env.VITE_baepass_Key) || flagOn(process.env.VITE_REQUIRE_SIGN_IN);
}

/** True when the Bearer token is a live Supabase sign-in (the email way into the app). */
async function isSignedInWithEmail(req: IncomingMessage): Promise<boolean> {
  const bearer = firstHeader(req.headers.authorization).match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  // A Supabase access token is a three-part JWT; anything else is not worth a network call.
  if (!bearer || bearer.split('.').length !== 3 || bearer.startsWith(`${TOKEN_PREFIX}.`)) return false;
  const url = cleanEnv(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL).replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const key = cleanEnv(process.env.VITE_SUPABASE_PUB_KEY || process.env.VITE_SUPABASE_ANON_KEY);
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${bearer}` } });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Access check for routes the app itself calls (photos, push): the site password or its
 * token, or an email sign-in. When the site has no gate at all, the app opens for everyone
 * and so do these routes.
 */
export async function checkSiteAccess(req: IncomingMessage): Promise<SiteAuthResult> {
  if (getServerSitePasswords().length === 0 || !isSiteGateOn()) return { ok: true };
  const byPassword = checkSitePassword(req);
  if (byPassword.ok) return byPassword;
  if (await isSignedInWithEmail(req)) return { ok: true };
  return byPassword;
}
