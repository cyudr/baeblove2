import type { IncomingMessage } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

/**
 * Server-side site password check for API routes.
 *
 * Valid passwords are the values of every env var whose name starts with
 * `bae_Key` or `VITE_bae_Key` (the same vars the client-side PasswordGate uses),
 * read from process.env at request time, so they never need to reach the browser.
 *
 * The caller supplies the password in one of:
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
  // Compare against every password (no early exit) to keep timing uniform.
  let match = false;
  for (const pw of passwords) {
    if (supplied && safeEqual(supplied, pw)) match = true;
  }
  return match
    ? { ok: true }
    : {
        ok: false,
        status: 401,
        error: 'Site password required. Send it as the x-site-password header or ?key=<password>.',
      };
}
