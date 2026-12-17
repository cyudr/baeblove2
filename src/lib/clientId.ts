/**
 * Duplicate-safe saves (`client_id`).
 *
 * Every new row of a logging table gets its own random label before it is sent. The
 * database keeps the label unique (supabase/schema.sql part 5b), and the request says
 * "ignore a row whose label is already saved". Sending the same row twice (weak signal,
 * a retry, a replay of the offline queue) therefore saves it once.
 *
 * Pure helpers only, so they can be unit tested. Used by offlineQueue.ts.
 */

export const CLIENT_ID_COLUMN = 'client_id';

/** Tables that have the client_id column (same list as schema.sql part 5b). */
export const CLIENT_ID_TABLES: readonly string[] = [
  'growth', 'routine', 'nursing', 'notes', 'sleep', 'activities', 'meals', 'health', 'immunisations',
];

export interface WriteRequest {
  url: string;
  headers: Record<string, string>;
  body: Array<Record<string, unknown>>;
}

const newId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Older browsers on plain http: same shape, from random bytes.
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/** True for a plain insert into a table that has the column (an upsert is left alone). */
export function canLabel(table: string, headers: Record<string, string>, url: string): boolean {
  if (!CLIENT_ID_TABLES.includes(table)) return false;
  if (/resolution=/i.test(headers.prefer ?? '')) return false;
  return !new URL(url).searchParams.has('on_conflict');
}

/** The same insert with a label on every row and "ignore duplicates" switched on. */
export function withClientIds(req: WriteRequest, makeId: () => string = newId): WriteRequest {
  const url = new URL(req.url);
  url.searchParams.set('on_conflict', CLIENT_ID_COLUMN);
  const columns = url.searchParams.get('columns');
  if (columns && !columns.split(',').some((c) => c.replace(/"/g, '') === CLIENT_ID_COLUMN)) {
    url.searchParams.set('columns', `${columns},"${CLIENT_ID_COLUMN}"`);
  }
  const prefer = (req.headers.prefer ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  prefer.push('resolution=ignore-duplicates');
  return {
    url: url.toString(),
    headers: { ...req.headers, prefer: prefer.join(',') },
    body: req.body.map((r) => (r[CLIENT_ID_COLUMN] ? r : { ...r, [CLIENT_ID_COLUMN]: makeId() })),
  };
}

/** Undo of withClientIds, for a database that does not have the column yet. */
export function withoutClientIds(req: WriteRequest): WriteRequest {
  const url = new URL(req.url);
  if (url.searchParams.get('on_conflict') === CLIENT_ID_COLUMN) url.searchParams.delete('on_conflict');
  const columns = url.searchParams.get('columns');
  if (columns) {
    const kept = columns.split(',').filter((c) => c.replace(/"/g, '') !== CLIENT_ID_COLUMN);
    if (kept.length > 0) url.searchParams.set('columns', kept.join(','));
    else url.searchParams.delete('columns');
  }
  const prefer = (req.headers.prefer ?? '').split(',').map((s) => s.trim())
    .filter((s) => s && !/^resolution=ignore-duplicates$/i.test(s));
  const headers = { ...req.headers };
  if (prefer.length > 0) headers.prefer = prefer.join(',');
  else delete headers.prefer;
  return {
    url: url.toString(),
    headers,
    body: req.body.map((r) => {
      const { [CLIENT_ID_COLUMN]: _label, ...rest } = r;
      return rest;
    }),
  };
}

export const hasClientIds = (req: WriteRequest): boolean =>
  req.body.some((r) => Boolean(r[CLIENT_ID_COLUMN])) && new URL(req.url).searchParams.get('on_conflict') === CLIENT_ID_COLUMN;

/** The database answered "I do not know client_id" (the owner has not run the SQL yet). */
export function isClientIdRefusal(status: number, answer: unknown): boolean {
  if (status < 400 || status >= 500) return false;
  const a = (answer ?? {}) as { code?: unknown; message?: unknown };
  const code = String(a.code ?? '');
  const message = String(a.message ?? '');
  if (code === '42P10') return true; // no unique index for ON CONFLICT
  if ((code === 'PGRST204' || code === '42703') && message.includes(CLIENT_ID_COLUMN)) return true;
  return false;
}
