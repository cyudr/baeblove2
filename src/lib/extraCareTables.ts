import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import { supabase } from './supabase';
import { deleteKeepingCopy } from './recentlyDeleted';
import { toActiveZone } from './gmtTimes';
import { uniqueById } from './careTables/shared';
import { SCREEN_READ_HEADER } from './unfinishedReads';
import { getProfileNumericId } from './entriesStorage';
import type { SleepRecord, HealthRecord, MealRecord, ImmunisationRecord, ActivityRecord } from '../types';

/**
 * Generic CRUD + realtime for the newer care tables (sleep, activities, health, meals, immunisations).
 * Each table follows the same shape as the older ones: `id bigint identity`, `created_at`,
 * `profile_id bigint`, `name` (caregiver), `remark`, plus its own columns.
 *
 * Until the owner runs the SQL that creates a table, every call reports `missing: true`
 * instead of failing, so the rest of the app keeps working.
 */

export type ColumnKind = 'text' | 'int' | 'real' | 'date' | 'time' | 'bool';

export interface CareTableRowBase {
  id: number;
  created_at: string;
  profile_id: string | null;
  name: string | null;
  remark: string | null;
}

export interface CareTableSpec {
  /** Table name in Supabase (from APP_CONFIG.storage.tables). */
  table: string;
  /** Own columns (besides id, created_at, profile_id, name, remark) and their kinds. */
  columns: Record<string, ColumnKind>;
  /** Columns used to sort newest first, e.g. ['date', 'time']. */
  sortColumns: string[];
  /**
   * Columns added after the table was first created. If Supabase does not have one yet
   * (the owner has not run that SQL), the save is retried without them instead of failing.
   */
  optionalColumns?: string[];
  /** Grows every day and has a `date` column: load recent rows first, older ones on demand. */
  windowed?: boolean;
}

type SupabaseError = { message?: string; details?: string | null; hint?: string | null; code?: string | null };

function isMissingTable(error: SupabaseError | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const text = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return text.includes('could not find the table') || text.includes('does not exist');
}

/** PostgREST: a column in the request is not in the table (yet). */
function isMissingColumn(error: SupabaseError | null | undefined): boolean {
  return Boolean(error) && (error?.code === 'PGRST204' || error?.code === '42703');
}

/** Which of the optional columns a "missing column" refusal names; all of them when it names none. */
export function missingColumns(error: { message?: string } | null | undefined, optional: string[]): string[] {
  const words: string[] = (error?.message ?? '').match(/[A-Za-z0-9_]+/g) ?? [];
  const quoted = (error?.message ?? '').match(/'([^']+)' column/)?.[1];
  const named = optional.filter((c) => (quoted ? c === quoted : words.includes(c)));
  return named.length > 0 ? named : optional;
}

function describeError(error: SupabaseError | null | undefined, table: string): string {
  if (!error) return `Unable to save to "${table}".`;
  if (isMissingTable(error)) {
    return `The "${table}" table is not in Supabase yet. Run the SQL from the setup message in the Supabase SQL Editor.`;
  }
  if (error.code === '42501') {
    return `Row Level Security blocked access to "${table}". Run the setup SQL again in the Supabase SQL Editor.`;
  }
  return [error.message, error.code ? `(${error.code})` : ''].filter(Boolean).join(' ');
}

function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function toKind(v: unknown, kind: ColumnKind): string | number | boolean | null {
  if (v === null || v === undefined || v === '') return null;
  switch (kind) {
    case 'int': {
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n) : null;
    }
    case 'real': {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    case 'bool':
      return typeof v === 'boolean' ? v : String(v).toLowerCase() === 'true';
    case 'date': {
      const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
    }
    case 'time': {
      const m = String(v).match(/^(\d{1,2}):(\d{2})/);
      if (!m) return null;
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      if (hh > 23 || mm > 59) return null;
      return `${String(hh).padStart(2, '0')}:${m[2]}`;
    }
    default:
      return text(v);
  }
}

function resolveProfileId(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null;
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return Number(s);
  return getProfileNumericId(s);
}

export function makeCareTable<T extends CareTableRowBase>(spec: CareTableSpec) {
  const normalize = (saved: Record<string, unknown>): T => {
    const raw = toActiveZone(spec.table, saved);
    const row: Record<string, unknown> = {
      id: Number(raw.id),
      created_at: String(raw.created_at ?? new Date().toISOString()),
      profile_id: raw.profile_id !== null && raw.profile_id !== undefined ? String(raw.profile_id) : null,
      name: text(raw.name),
      remark: text(raw.remark),
    };
    for (const [col, kind] of Object.entries(spec.columns)) row[col] = toKind(raw[col], kind);
    return row as T;
  };

  const buildPayload = (input: Partial<T>): Record<string, unknown> => {
    const payload: Record<string, unknown> = {};
    if ('profile_id' in input) payload.profile_id = resolveProfileId(input.profile_id);
    if ('name' in input) payload.name = text(input.name);
    if ('remark' in input) payload.remark = text(input.remark);
    for (const [col, kind] of Object.entries(spec.columns)) {
      if (col in input) payload[col] = toKind((input as Record<string, unknown>)[col], kind);
    }
    return payload;
  };

  /**
   * Saves, and when Supabase does not have an optional column yet, saves again without it. Only
   * the column named in the refusal is left out, so the other optional values are still kept.
   */
  const saveWithKnownColumns = async <R extends { error: SupabaseError | null }>(
    payload: Record<string, unknown>,
    save: (p: Record<string, unknown>) => PromiseLike<R>
  ): Promise<R> => {
    let body = payload;
    let res = await save(body);
    for (;;) {
      if (!isMissingColumn(res.error)) return res;
      const sent = (spec.optionalColumns ?? []).filter((c) => c in body);
      if (sent.length === 0) return res;
      const drop = missingColumns(res.error, sent);
      body = Object.fromEntries(Object.entries(body).filter(([k]) => !drop.includes(k)));
      res = await save(body);
    }
  };

  const sortRows = (rows: T[]): T[] =>
    rows.sort((a, b) => {
      const key = (r: T) =>
        spec.sortColumns.map((c) => String((r as unknown as Record<string, unknown>)[c] ?? '')).join('T') +
        r.created_at;
      return key(b).localeCompare(key(a));
    });

  async function fetchAll(sinceYmd?: string | null): Promise<{ rows: T[] | null; missing: boolean }> {
    if (!supabase) return { rows: null, missing: false };
    const PAGE = APP_CONFIG.storage.pageSize;
    const out: Record<string, unknown>[] = [];
    let from = 0;
    while (true) {
      let query = supabase.from(spec.table).select('*').setHeader(SCREEN_READ_HEADER, '1');
      // Busy tables load recent rows first (src/lib/historyWindow.ts); undated rows always come.
      if (sinceYmd && spec.windowed) query = query.or(`date.gte.${sinceYmd},date.is.null`);
      const { data, error } = await query.order('id', { ascending: false }).range(from, from + PAGE - 1);
      if (error) {
        if (isMissingTable(error)) return { rows: [], missing: true };
        // The date window was refused (a lost connection gives no code): load everything instead.
        if (sinceYmd && spec.windowed && error.code) return fetchAll(null);
        console.error(`Failed to fetch "${spec.table}":`, describeError(error, spec.table));
        return { rows: null, missing: false };
      }
      const batch = (data as Record<string, unknown>[]) ?? [];
      out.push(...batch);
      if (batch.length < PAGE) break;
      from += PAGE;
    }
    return { rows: sortRows(uniqueById(out).map(normalize)), missing: false };
  }

  async function insert(input: Partial<T>): Promise<{ record: T | null; error?: string }> {
    if (!supabase) return { record: null, error: 'Supabase is not configured.' };
    const client = supabase;
    const { data, error } = await saveWithKnownColumns(buildPayload(input), (p) =>
      client.from(spec.table).insert([p]).select('*')
    );
    if (error) return { record: null, error: describeError(error, spec.table) };
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    return row ? { record: normalize(row) } : { record: null, error: `Saved to "${spec.table}", but no row came back.` };
  }

  async function update(id: number, updates: Partial<T>): Promise<{ record: T | null; error?: string }> {
    if (!supabase) return { record: null, error: 'Supabase is not configured.' };
    const client = supabase;
    const { data, error } = await saveWithKnownColumns(buildPayload(updates), (p) =>
      client.from(spec.table).update(p).eq('id', id).select('*')
    );
    if (error) return { record: null, error: describeError(error, spec.table) };
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    return { record: row ? normalize(row) : null };
  }

  async function remove(id: number): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await deleteKeepingCopy(spec.table, id);
    return error ? { error: describeError(error, spec.table) } : {};
  }

  function subscribe(handlers: { onUpsert: (r: T) => void; onDelete: (id: number) => void }): () => void {
    if (!supabase) return () => {};
    const client = supabase;
    const channel = client
      .channel(`${spec.table}-realtime`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: spec.table },
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            if (payload.new && 'id' in payload.new) handlers.onUpsert(normalize(payload.new));
          } else if (payload.eventType === 'DELETE' && payload.old && 'id' in payload.old) {
            handlers.onDelete(Number(payload.old.id));
          }
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }

  return { spec, fetchAll, insert, update, remove, subscribe, sortRows };
}

// ---------------------------------------------------------------------------
// The tables
// ---------------------------------------------------------------------------

export const sleepTable = makeCareTable<SleepRecord>({
  table: APP_CONFIG.storage.tables.sleep,
  columns: {
    date: 'date',
    time: 'time',
    end_date: 'date',
    end_time: 'time',
    duration_min: 'int',
    sleep_type: 'text',
    place: 'text',
  },
  windowed: true,
  sortColumns: ['date', 'time'],
});

/** Bath and activities (Routine Activity card); `kind` is 'bath' or 'activity'. */
export const activitiesTable = makeCareTable<ActivityRecord>({
  table: APP_CONFIG.storage.tables.activities,
  columns: {
    date: 'date',
    time: 'time',
    end_date: 'date',
    end_time: 'time',
    duration_min: 'int',
    kind: 'text',
    activity: 'text',
  },
  windowed: true,
  sortColumns: ['date', 'time'],
});

export const healthTable = makeCareTable<HealthRecord>({
  table: APP_CONFIG.storage.tables.health,
  columns: {
    date: 'date',
    time: 'time',
    kind: 'text',
    medicine: 'text',
    dose: 'real',
    dose_unit: 'text',
    symptom: 'text',
    interval_hours: 'real',
    feed_table: 'text',
    feed_id: 'int',
  },
  optionalColumns: ['interval_hours', 'feed_table', 'feed_id'],
  sortColumns: ['date', 'time'],
});

export const mealsTable = makeCareTable<MealRecord>({
  table: APP_CONFIG.storage.tables.meals,
  columns: {
    date: 'date',
    time: 'time',
    food: 'text',
    amount: 'text',
    first_time: 'bool',
    allergen: 'text',
    reaction: 'text',
    recipe_id: 'text',
  },
  // Not windowed: "first time" foods and the foods-tried list read the whole meal history.
  sortColumns: ['date', 'time'],
});

export const immunisationsTable = makeCareTable<ImmunisationRecord>({
  table: APP_CONFIG.storage.tables.immunisations,
  columns: {
    vaccine: 'text',
    dose_label: 'text',
    due_date: 'date',
    due_date_to: 'date',
    given_date: 'date',
    place: 'text',
    batch: 'text',
    stage: 'text',
    tag: 'text',
  },
  optionalColumns: ['due_date_to', 'stage', 'tag'],
  sortColumns: ['due_date'],
});
