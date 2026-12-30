/**
 * Site diagnostics (History tools): asks /api/diagnostics which settings keys exist and whether
 * the services behind them answer, and checks that each server route is deployed.
 *
 * Nothing here reads, stores or logs a key. The server answers with fixed sentences only.
 * The site password travels in a request header (never in the address, which servers log).
 */

import { databaseAccessKind } from './familySession';

export type DiagnosticState = 'ok' | 'missing' | 'optional' | 'problem';

export interface DiagnosticItem {
  id: string;
  label: string;
  state: DiagnosticState;
  note: string;
  /** A page or file that helps with this item. */
  link?: { href: string; label: string };
}

export type DiagnosticPart = 'env' | 'services';

const authHeaders = (password: string): Record<string, string> => (password ? { 'x-site-password': password } : {});

/** Runs one server part. Throws a plain sentence when the tool itself cannot run. */
export async function fetchDiagnostics(part: DiagnosticPart, password: string): Promise<DiagnosticItem[]> {
  let res: Response;
  try {
    res = await fetch(`/api/diagnostics?part=${part}`, { headers: authHeaders(password), cache: 'no-store' });
  } catch {
    throw new Error('Could not reach the site server. Check the connection and try again.');
  }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  if (!isJson) throw new Error('The diagnostics route is not deployed on this site.');
  const data = (await res.json().catch(() => null)) as Partial<Record<DiagnosticPart, DiagnosticItem[]>> & { error?: string } | null;
  if (res.status === 401) throw new Error('The server did not accept the site password.');
  if (!res.ok || !data) throw new Error('The diagnostics could not run on the server.');
  return data[part] ?? [];
}

/** Server routes and a harmless way to knock on each: none of these calls does any work. */
const ROUTES: Array<{ path: string; method: string; purpose: string }> = [
  { path: '/api/health', method: 'OPTIONS', purpose: 'Gemini health check' },
  { path: '/api/gemini', method: 'GET', purpose: 'Ask Gemini' },
  { path: '/api/photos', method: 'PUT', purpose: 'Journal photos' },
  { path: '/api/push-subscribe', method: 'GET', purpose: 'Turn push reminders on or off' },
  { path: '/api/push-run', method: 'GET', purpose: 'Every-minute reminder check' },
  { path: '/api/backup-run', method: 'POST', purpose: 'Daily automatic backup' },
  { path: '/api/backups', method: 'PUT', purpose: 'Backup status in Settings' },
];

/**
 * Is each route deployed? A route that exists answers the knock itself (a short "wrong method"
 * reply, or an empty OK); a missing one gives "not found" or the app's own page.
 */
export async function checkRoutes(): Promise<DiagnosticItem[]> {
  return Promise.all(
    ROUTES.map(async (r): Promise<DiagnosticItem> => {
      const started = performance.now();
      try {
        const res = await fetch(r.path, { method: r.method, cache: 'no-store' });
        const ms = Math.round(performance.now() - started);
        const type = res.headers.get('content-type') || '';
        const answered = res.status === 204 || ((res.status === 405 || res.status === 401 || res.status === 200) && type.includes('json'));
        return {
          id: r.path,
          label: r.path,
          state: answered ? 'ok' : 'problem',
          note: answered ? `Deployed and answering (${ms} ms). ${r.purpose}.` : `Not found on this site. ${r.purpose}.`,
        };
      } catch {
        return { id: r.path, label: r.path, state: 'problem', note: `Could not be reached. ${r.purpose}.` };
      }
    })
  );
}

/** How this device itself reaches the database (decides whether the database can be closed). */
export async function checkDatabaseSession(): Promise<DiagnosticItem> {
  const kind = await databaseAccessKind();
  const label = 'Database sign-in on this device';
  if (kind === 'family') return { id: 'db-session', label, state: 'ok', note: 'Signed in with the family session (site password).' };
  if (kind === 'email') return { id: 'db-session', label, state: 'ok', note: 'Signed in with an email account.' };
  return {
    id: 'db-session',
    label,
    state: 'optional',
    note: 'Not signed in: this device uses the public key, so it cannot reach the records while the database is closed to the public key. Unlock with the site password or sign in to fix it.',
  };
}
