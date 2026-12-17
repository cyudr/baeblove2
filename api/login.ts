import type { ServerResponse } from 'node:http';
import { readJsonBody, sendJson, type ApiRequest } from './_push.ts';
import { getFamilySession } from './_familySession.ts';
import { checkSiteAccess, getServerSitePasswords, isSitePassword, issueSiteToken } from './_siteAuth.ts';

/**
 * Site password check, done on the server so the password never ships in the app's code.
 *
 * GET  /api/login                    -> { passwordSet }  (is any bae_Key* configured?)
 * POST /api/login  { password }      -> { ok: true, token, expiresAt, session }  or 401 { ok: false }
 * POST /api/login  { session: true } -> { ok: true, session }  for a device that already holds the token
 *
 * The token proves the password was entered on this device. The app keeps it and sends it
 * as `x-site-password` to the routes that need it (see api/_siteAuth.ts). No new setting:
 * it is signed with the bae_Key* values themselves.
 *
 * `session` is a database sign-in shared by the family (api/_familySession.ts), or null when
 * the server key is not set. The app then keeps using the public key as before.
 */

// Slows down guessing. Kept in memory, so it is per server instance: a brake, not a wall.
const WINDOW_MS = 10 * 60_000;
const MAX_FAILS = 10;
const FAIL_DELAY_MS = 600;
const fails = new Map<string, { count: number; since: number }>();

function clientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd || '').split(',')[0].trim();
  return first || req.socket?.remoteAddress || 'unknown';
}

function recentFails(ip: string): number {
  const entry = fails.get(ip);
  if (!entry) return 0;
  if (Date.now() - entry.since > WINDOW_MS) {
    fails.delete(ip);
    return 0;
  }
  return entry.count;
}

function noteFail(ip: string): void {
  const entry = fails.get(ip);
  if (entry && Date.now() - entry.since <= WINDOW_MS) entry.count += 1;
  else fails.set(ip, { count: 1, since: Date.now() });
  // Keep the map small.
  if (fails.size > 5000) for (const [k, v] of fails) if (Date.now() - v.since > WINDOW_MS) fails.delete(k);
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method === 'GET') {
      return sendJson(res, 200, { passwordSet: getServerSitePasswords().length > 0 });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return sendJson(res, 405, { ok: false, error: 'Use GET or POST.' });
    }
    const body = await readJsonBody(req);
    if (body.session === true) {
      // A device that already passed the gate (or a site with no gate) asks for its database session.
      const access = await checkSiteAccess(req);
      if (!access.ok) return sendJson(res, 401, { ok: false, error: 'Please enter the site password again.' });
      const family = await getFamilySession();
      return sendJson(res, 200, { ok: true, session: family.ok ? family.session : null });
    }
    if (getServerSitePasswords().length === 0) {
      return sendJson(res, 503, { ok: false, error: 'No site password is set on the server (bae_Key).' });
    }
    const ip = clientIp(req);
    if (recentFails(ip) >= MAX_FAILS) {
      return sendJson(res, 429, { ok: false, error: 'Too many wrong tries. Wait ten minutes and try again.' });
    }
    const supplied = typeof body.password === 'string' ? body.password.trim() : '';
    if (!isSitePassword(supplied)) {
      noteFail(ip);
      await new Promise((resolve) => setTimeout(resolve, FAIL_DELAY_MS));
      return sendJson(res, 401, { ok: false, error: 'That password is not correct.' });
    }
    fails.delete(ip);
    const issued = issueSiteToken();
    const family = await getFamilySession();
    return sendJson(res, 200, {
      ok: true,
      token: issued?.token,
      expiresAt: issued?.expiresAt,
      session: family.ok ? family.session : null,
    });
  } catch {
    sendJson(res, 500, { ok: false, error: 'The password check failed on the server.' });
  }
}
