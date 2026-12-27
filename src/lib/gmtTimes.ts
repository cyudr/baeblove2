import { APP_CONFIG } from '../appConfig.ts';
import { activeTimeZone, utcMsToZoned, zonedToUtcMs } from './timeZone.ts';

/**
 * Times in GMT in the database (owner, Dec 26 2026).
 *
 * Every row that holds a clock time also gets that moment in GMT and the time zone the clock was
 * in (supabase/schema.sql part 10). The older `date` and `time` columns keep the clock time as it
 * was typed, so rows from before, older copies of the app and the Table Editor still make sense.
 *
 * - Writing: offlineQueue.ts passes every insert and edit through `stampWrite`.
 * - Reading: the table helpers pass every row through `toActiveZone`, which shows the moment in
 *   the time zone the app works in now.
 *
 * Until the owner has run the SQL the database refuses the new columns; the write is then sent
 * again without them (`isGmtRefusal`, `stripStamps`), as for client_id.
 */

type Row = Record<string, unknown>;
type Pair = { date: string; time: string; at: string };

const cfg = APP_CONFIG.storage.gmtTimes;
export const TIME_ZONE_COLUMN = 'time_zone';

const LOGGED: Pair = { date: 'date', time: 'time', at: 'logged_at' };
const ENDED: Pair = { date: 'end_date', time: 'end_time', at: 'ended_at' };

/** Tables with clock times: which columns make up each moment. */
const CLOCK_TABLES: Record<string, Pair[]> = {
  growth: [LOGGED],
  routine: [LOGGED],
  nursing: [LOGGED],
  meals: [LOGGED],
  health: [LOGGED],
  sleep: [LOGGED, ENDED],
  activities: [LOGGED, ENDED],
  alarms: [{ date: 'alarm_date', time: 'alarm_time', at: 'alarm_at' }],
};

/** Tables whose times are already GMT time stamps: only the zone is added. */
const STAMP_TABLES: readonly string[] = [
  'entries', 'notes', 'songs', 'appConfig', 'immunisations', 'active_timers', 'timer_drafts', 'bottle_plans', 'ai_messages',
];

export const GMT_TABLES: readonly string[] = [...Object.keys(CLOCK_TABLES), ...STAMP_TABLES];

const addedColumns = (table: string): string[] => [TIME_ZONE_COLUMN, ...(CLOCK_TABLES[table] ?? []).map((p) => p.at)];

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** Clock columns of rows shown in another zone than they were saved in, so an edit of one field moves the whole row. */
const shifted = new Map<string, Row>();

/** The moment of one pair: the GMT column, unless the clock columns were changed after it was written. */
function momentOf(raw: Row, pair: Pair, zone: string): number | null {
  const fromClock = zonedToUtcMs(raw[pair.date], raw[pair.time], zone);
  if (fromClock === null) return null;
  const stored = typeof raw[pair.at] === 'string' ? new Date(raw[pair.at] as string).getTime() : NaN;
  if (Number.isNaN(stored)) return fromClock;
  const clock = utcMsToZoned(stored, zone);
  const same = clock.date === String(raw[pair.date]).slice(0, 10) && clock.time.slice(0, 5) === String(raw[pair.time]).slice(0, 5).padStart(5, '0');
  return same ? stored : fromClock;
}

/**
 * A database row with its clock columns in the time zone the app works in now. A row without a
 * zone (saved before part 10 of the schema) counts as `APP_CONFIG.storage.gmtTimes.olderRowsZone`.
 * Rows of a database without the column are left as they are.
 */
export function toActiveZone(table: string, raw: Row, zone: string = activeTimeZone()): Row {
  const pairs = CLOCK_TABLES[table];
  if (!pairs || !(TIME_ZONE_COLUMN in raw)) return raw;
  const key = `${table}:${String(raw.id)}`;
  const from = typeof raw[TIME_ZONE_COLUMN] === 'string' && raw[TIME_ZONE_COLUMN] ? (raw[TIME_ZONE_COLUMN] as string) : cfg.olderRowsZone;
  if (from === zone) {
    shifted.delete(key);
    return raw;
  }
  const clock: Row = {};
  try {
    for (const pair of pairs) {
      const ms = momentOf(raw, pair, from);
      if (ms === null) {
        if (raw[pair.date] !== undefined) clock[pair.date] = raw[pair.date];
        continue;
      }
      const at = utcMsToZoned(ms, zone);
      clock[pair.date] = at.date;
      clock[pair.time] = at.time;
    }
  } catch {
    return raw; // a zone name this browser does not know: show the clock time as saved
  }
  shifted.set(key, clock);
  return { ...raw, ...clock };
}

/** Records kept as JSON in `entries` that hold a clock time. Their GMT moment and zone sit in the JSON. */
const ENTRY_CLOCKS: Record<string, Pair> = {
  breastfeeding_session: { date: 'date', time: 'time', at: 'loggedAt' },
  milk_stash_item: { date: 'expressedDate', time: 'expressedTime', at: 'expressedAt' },
};

/** `entries` JSON read from the database, with its clock time in the time zone the app works in now. */
export function entryPayloadToActiveZone(entryType: string, payload: unknown, zone: string = activeTimeZone()): unknown {
  const pair = ENTRY_CLOCKS[entryType];
  if (!pair || !payload || typeof payload !== 'object') return payload;
  const raw = payload as Row;
  const from = typeof raw.timeZone === 'string' && raw.timeZone ? raw.timeZone : cfg.olderRowsZone;
  if (from === zone) return payload;
  try {
    const ms = momentOf(raw, pair, from);
    if (ms === null) return payload;
    const at = utcMsToZoned(ms, zone);
    return { ...raw, [pair.date]: at.date, [pair.time]: at.time.slice(0, 5), timeZone: zone };
  } catch {
    return payload;
  }
}

/** The same JSON on its way to the database, with the moment in GMT and the zone. */
export function stampEntryPayload(entryType: string, payload: unknown): unknown {
  const pair = ENTRY_CLOCKS[entryType];
  if (!pair || !payload || typeof payload !== 'object') return payload;
  const raw = payload as Row;
  const zone = typeof raw.timeZone === 'string' && raw.timeZone ? raw.timeZone : activeTimeZone();
  const ms = zonedToUtcMs(raw[pair.date], raw[pair.time], zone);
  return ms === null ? payload : { ...raw, timeZone: zone, [pair.at]: new Date(ms).toISOString() };
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

function readMissing(): Record<string, number> {
  try {
    const json = JSON.parse(window.localStorage.getItem(cfg.missingStateKey) ?? '{}');
    return json && typeof json === 'object' ? json : {};
  } catch {
    return {};
  }
}

const knownMissing = (table: string): boolean =>
  Date.now() - Number(readMissing()[table] ?? 0) < APP_CONFIG.storage.offline.clientIdRecheckMs;

/** The database has no time zone columns yet: stop sending them for a while. */
export function markGmtMissing(table: string): void {
  try {
    window.localStorage.setItem(cfg.missingStateKey, JSON.stringify({ ...readMissing(), [table]: Date.now() }));
  } catch {
    /* no storage: asked again with the next save */
  }
}

/** One new row with its GMT time stamps and zone. */
export function stampNewRow(table: string, row: Row, zone: string = activeTimeZone()): Row {
  if (row[TIME_ZONE_COLUMN]) return row;
  const out: Row = { ...row, [TIME_ZONE_COLUMN]: zone };
  for (const pair of CLOCK_TABLES[table] ?? []) {
    const ms = zonedToUtcMs(row[pair.date], row[pair.time], zone);
    out[pair.at] = ms === null ? null : new Date(ms).toISOString();
  }
  return out;
}

/** An edit with its GMT time stamps and zone; unchanged when it does not touch a clock column. */
export function stampEdit(table: string, id: string | null, patch: Row, zone: string = activeTimeZone()): Row {
  if (patch[TIME_ZONE_COLUMN]) return patch;
  const pairs = CLOCK_TABLES[table];
  if (!pairs) return { ...patch, [TIME_ZONE_COLUMN]: zone };
  if (!pairs.some((p) => p.date in patch || p.time in patch)) return patch;
  // Shown in another zone than saved: the clock columns that were not edited move to this zone too.
  const out: Row = { ...(id === null ? {} : shifted.get(`${table}:${id}`)), ...patch, [TIME_ZONE_COLUMN]: zone };
  for (const pair of pairs) {
    // One half only: the database works out the time stamp from the saved row (schema part 10).
    if (!(pair.date in out) || !(pair.time in out)) continue;
    const ms = zonedToUtcMs(out[pair.date], out[pair.time], zone);
    out[pair.at] = ms === null ? null : new Date(ms).toISOString();
  }
  return out;
}

export interface TableWrite {
  url: URL;
  table: string;
  method: string;
}

/** The same insert or edit with GMT times and the zone, or null when there is nothing to add. */
export function stampWrite(p: TableWrite, bodyText: unknown): { url: string; body: string } | null {
  if ((p.method !== 'POST' && p.method !== 'PATCH') || !GMT_TABLES.includes(p.table) || knownMissing(p.table)) return null;
  let body: unknown;
  try {
    body = JSON.parse(String(bodyText ?? ''));
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object') return null;
  if (p.method === 'PATCH') {
    const id = /^eq\.(-?\d+)$/.exec(p.url.searchParams.get('id') ?? '')?.[1] ?? null;
    const patch = stampEdit(p.table, id, body as Row);
    return patch === body ? null : { url: p.url.toString(), body: JSON.stringify(patch) };
  }
  const rows = (Array.isArray(body) ? body : [body]) as Row[];
  if (rows.length === 0 || rows.some((r) => !r || typeof r !== 'object')) return null;
  const stamped = rows.map((r) => stampNewRow(p.table, r));
  const url = new URL(p.url.toString());
  const columns = url.searchParams.get('columns');
  if (columns) {
    const have = columns.split(',').map((c) => c.replace(/"/g, ''));
    const extra = addedColumns(p.table).filter((c) => !have.includes(c)).map((c) => `"${c}"`);
    url.searchParams.set('columns', [columns, ...extra].join(','));
  }
  return { url: url.toString(), body: JSON.stringify(Array.isArray(body) ? stamped : stamped[0]) };
}

/** The database answered "I do not know these columns" (the owner has not run the SQL yet). */
export function isGmtRefusal(table: string, status: number, answer: unknown): boolean {
  if (status < 400 || status >= 500) return false;
  const a = (answer ?? {}) as { code?: unknown; message?: unknown };
  if (a.code !== 'PGRST204' && a.code !== '42703') return false;
  const words: string[] = String(a.message ?? '').match(/[A-Za-z0-9_]+/g) ?? [];
  return GMT_TABLES.includes(table) && addedColumns(table).some((c) => words.includes(c));
}

/** Undo of `stampWrite` for a save kept on the device, for a database without the columns. */
export function stripStamps<T extends { url: string; body: Row[] }>(table: string, req: T): Pick<T, 'url' | 'body'> {
  const drop = addedColumns(table);
  const url = new URL(req.url);
  const columns = url.searchParams.get('columns');
  if (columns) {
    const kept = columns.split(',').filter((c) => !drop.includes(c.replace(/"/g, '')));
    url.searchParams.set('columns', kept.join(','));
  }
  return {
    url: url.toString(),
    body: req.body.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k)))),
  };
}
