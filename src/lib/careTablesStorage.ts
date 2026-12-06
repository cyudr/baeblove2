import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import { supabase, GROWTH_TABLE, ROUTINE_TABLE, NOTES_TABLE } from './supabase';
import { getProfileNumericId } from './entriesStorage';
import type {
  GrowthRecord,
  NewGrowthRecordInput,
  RoutineRecord,
  NewRoutineRecordInput,
  NoteRecord,
  NewNoteRecordInput,
} from '../types';

function toNullableFloat(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  return Number(value);
}

function toNullableInt(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  return Math.round(Number(value));
}

function toNullableDiaperLoadInt(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 1) return null;
    return Math.min(32767, Math.round(value));
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const match = trimmed.match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return null;
  const parsed = Number(match[1] || match[2] || match[3]);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return Math.min(32767, Math.round(parsed));
}

function toNullableText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Converts a profile identifier (e.g. "profile-1795580368030", "1795580368030", or custom id)
 * into a Postgres bigint (`int8`) value so tables with `profile_id bigint` (growth, routine, notes)
 * never throw 22P02 invalid input syntax for type bigint.
 */
function resolveNumericProfileId(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : null;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  const prefixed = trimmed.match(/^profile-(\d+)$/i);
  if (prefixed) {
    const parsed = Number(prefixed[1]);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return getProfileNumericId(trimmed);
}

function toNullableDate(value: string | null | undefined): string | null {
  const cleaned = toNullableText(value);
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function toNullableTime(value: string | null | undefined): string | null {
  const cleaned = toNullableText(value);
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = match[3] !== undefined ? Number(match[3]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');
  return match[3] !== undefined ? `${hhStr}:${mmStr}:${String(ss).padStart(2, '0')}` : `${hhStr}:${mmStr}`;
}

let lastFallbackId = 0;
function nextFallbackId(): number {
  const now = Date.now();
  lastFallbackId = now > lastFallbackId ? now : lastFallbackId + 1;
  return lastFallbackId;
}

function isNotNullColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined,
  columnName: string
): boolean {
  if (!error || error.code !== '23502') return false;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes(`"${columnName.toLowerCase()}"`) || combined.includes(`column ${columnName.toLowerCase()}`);
}

function toNullablePositiveOrFiniteFloat(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeGrowthRow(raw: Record<string, unknown>): GrowthRecord {
  const rawWeight = raw.daily_weight ?? raw.weight_kg ?? raw.weight;
  const rawLength = raw.daily_length ?? raw.length_cm ?? raw.length;
  const rawTemp = raw.temperature ?? raw.temp_c ?? raw.temp;
  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    profile_id: toNullableText(raw.profile_id !== null && raw.profile_id !== undefined ? String(raw.profile_id) : null),
    date: raw.date !== null && raw.date !== undefined ? toNullableText(String(raw.date)) : null,
    time: raw.time !== null && raw.time !== undefined ? toNullableText(String(raw.time)) : null,
    daily_weight: toNullablePositiveOrFiniteFloat(rawWeight),
    daily_length: toNullablePositiveOrFiniteFloat(rawLength),
    temperature: toNullablePositiveOrFiniteFloat(rawTemp),
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
  };
}

function normalizeRoutineRow(raw: Record<string, unknown>): RoutineRecord {
  const rawEmb = raw.emb_mL ?? raw['EBM (mL)'] ?? raw.ebm_mL ?? raw.ebm_ml;
  const rawFormula = raw.formula_mL ?? raw['Formula (mL)'] ?? raw.formula_ml;
  const rawDiaper = raw.diaper ?? raw.Diaper;
  const rawDiaperLoad = raw['diaper load'] ?? raw.diaper_load;
  const rawDuration = raw.feed_duration_min ?? raw['feed duration (min)'];
  const rawMethod = raw.feeding_method ?? raw.method;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    profile_id: toNullableText(raw.profile_id !== null && raw.profile_id !== undefined ? String(raw.profile_id) : null),
    date: raw.date !== null && raw.date !== undefined ? String(raw.date) : null,
    time: raw.time !== null && raw.time !== undefined ? String(raw.time) : null,
    emb_mL: rawEmb !== null && rawEmb !== undefined ? Number(rawEmb) : null,
    formula_mL: rawFormula !== null && rawFormula !== undefined ? Number(rawFormula) : null,
    diaper: rawDiaper !== null && rawDiaper !== undefined ? String(rawDiaper) : null,
    'diaper load': toNullableDiaperLoadInt(
      rawDiaperLoad !== null && rawDiaperLoad !== undefined
        ? (typeof rawDiaperLoad === 'number' ? rawDiaperLoad : String(rawDiaperLoad))
        : null
    ),
    stool: raw.stool !== null && raw.stool !== undefined ? String(raw.stool) : null,
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    feed_duration_min:
      rawDuration !== null && rawDuration !== undefined ? Number(rawDuration) : null,
    feeding_method:
      rawMethod !== null && rawMethod !== undefined ? toNullableText(String(rawMethod)) : null,
  };
}

function normalizeNoteRow(raw: Record<string, unknown>): NoteRecord {
  const rawProfileId = raw.profile_id;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    notes: raw.notes !== null && raw.notes !== undefined ? String(raw.notes) : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
  };
}

function formatSupabaseError(
  error: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null | undefined,
  tableName: string
): string {
  if (!error) {
    return `Unable to save to "${tableName}".`;
  }
  if (error.code === '42501') {
    return `Row Level Security (RLS) blocked access to "${tableName}". Add read/insert/update/delete policies in Supabase SQL Editor (see supabase/schema.sql).`;
  }
  const parts = [error.message];
  if (error.details && !error.message.includes(error.details)) {
    parts.push(error.details);
  }
  if (error.hint) {
    parts.push(error.hint);
  }
  if (error.code) {
    parts.push(`(${error.code})`);
  }
  return parts.join(' — ');
}

const MISSING_SUPABASE_ERROR =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUB_KEY).';

// ============================================================================
// GROWTH TABLE CRUD + REALTIME
// ============================================================================

function sortByDateTimeDesc<T extends { date: string | null; time: string | null; created_at: string }>(
  rows: T[]
): T[] {
  return rows.sort((a, b) => {
    const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
    const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
    return bKey.localeCompare(aKey);
  });
}

async function fetchAllTableRowsPaginated(
  tableName: string,
  orderings: Array<Array<{ column: string; ascending: boolean; nullsFirst?: boolean }>>
): Promise<Record<string, unknown>[] | null> {
  if (!supabase) return null;

  const PAGE_SIZE = APP_CONFIG.storage.pageSize;
  let lastError: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null = null;

  for (const orderSpec of orderings) {
    const rows: Record<string, unknown>[] = [];
    let from = 0;
    let failed = false;

    while (true) {
      let query = supabase.from(tableName).select('*');
      for (const o of orderSpec) {
        query = query.order(o.column, {
          ascending: o.ascending,
          ...(o.nullsFirst !== undefined ? { nullsFirst: o.nullsFirst } : {}),
        });
      }
      const { data, error } = await query.range(from, from + PAGE_SIZE - 1);

      if (error) {
        lastError = error;
        failed = true;
        break;
      }

      const batch = (data as Record<string, unknown>[]) ?? [];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    if (!failed) {
      return rows;
    }
  }

  console.error(`Failed to fetch "${tableName}" records from Supabase:`, formatSupabaseError(lastError, tableName));
  return null;
}

export async function fetchGrowthRecords(): Promise<GrowthRecord[] | null> {
  const rows = await fetchAllTableRowsPaginated(GROWTH_TABLE, [
    [
      { column: 'date', ascending: false, nullsFirst: false },
      { column: 'time', ascending: false, nullsFirst: false },
      { column: 'created_at', ascending: false },
    ],
    [
      { column: 'date', ascending: false, nullsFirst: false },
      { column: 'created_at', ascending: false },
    ],
    [{ column: 'created_at', ascending: false }],
    [],
  ]);

  if (rows === null) return null;
  return sortByDateTimeDesc(rows.map(normalizeGrowthRow));
}

function buildGrowthPayload(input: NewGrowthRecordInput, nonNullProfileId = false) {
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  return {
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    date: toNullableDate(input.date),
    time: toNullableTime(input.time),
    daily_weight: toNullableFloat(input.daily_weight),
    daily_length: toNullableFloat(input.daily_length),
    temperature: toNullableFloat(input.temperature),
    remark: toNullableText(input.remark),
    name: toNullableText(input.name),
  };
}

export async function insertGrowthRecord(
  input: NewGrowthRecordInput
): Promise<{ record: GrowthRecord | null; error?: string }> {
  const payload = buildGrowthPayload(input, false);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const firstAttempt = await supabase
    .from(GROWTH_TABLE)
    .insert([payload])
    .select('*');

  const firstRow = Array.isArray(firstAttempt.data)
    ? (firstAttempt.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!firstAttempt.error && firstRow) {
    return { record: normalizeGrowthRow(firstRow) };
  }

  // Fallback for NOT NULL constraints (e.g. int8 primary key without identity default, or non-null profile_id)
  if (firstAttempt.error?.code === '23502') {
    const needsNonNullProfile = isNotNullColumnError(firstAttempt.error, 'profile_id');
    const needsExplicitId =
      isNotNullColumnError(firstAttempt.error, 'id') || !needsNonNullProfile;
    const retryPayload = buildGrowthPayload(input, needsNonNullProfile || payload.profile_id === null);
    const retryRowInput = needsExplicitId
      ? { id: nextFallbackId(), ...retryPayload }
      : retryPayload;

    const retryAttempt = await supabase
      .from(GROWTH_TABLE)
      .insert([retryRowInput])
      .select('*');

    const retryRow = Array.isArray(retryAttempt.data)
      ? (retryAttempt.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!retryAttempt.error && retryRow) {
      return { record: normalizeGrowthRow(retryRow) };
    }
    return {
      record: null,
      error: retryAttempt.error
        ? formatSupabaseError(retryAttempt.error, GROWTH_TABLE)
        : 'Saved to "growth", but no row was returned. Check SELECT RLS policy on "growth".',
    };
  }

  if (!firstAttempt.error && !firstRow) {
    return {
      record: null,
      error: 'Saved to "growth", but no row was returned. Check SELECT/INSERT RLS policies on "growth".',
    };
  }

  return { record: null, error: formatSupabaseError(firstAttempt.error, GROWTH_TABLE) };
}

export async function insertGrowthRecordsBulk(
  inputs: NewGrowthRecordInput[]
): Promise<{ records: GrowthRecord[]; error?: string }> {
  if (inputs.length === 0) return { records: [] };

  const payloads = inputs.map((input) => buildGrowthPayload(input, false));

  if (!supabase) {
    return { records: [], error: MISSING_SUPABASE_ERROR };
  }

  const firstAttempt = await supabase.from(GROWTH_TABLE).insert(payloads).select('*');
  if (!firstAttempt.error && Array.isArray(firstAttempt.data) && firstAttempt.data.length > 0) {
    return {
      records: (firstAttempt.data as Record<string, unknown>[]).map(normalizeGrowthRow),
    };
  }

  if (!firstAttempt.error && (!Array.isArray(firstAttempt.data) || firstAttempt.data.length === 0)) {
    return {
      records: [],
      error: 'Insert returned 0 rows from "growth". Check INSERT and SELECT RLS policies on "growth".',
    };
  }

  // Fallback if int8 primary key has no identity default or profile_id is NOT NULL
  if (firstAttempt.error?.code === '23502') {
    const needsNonNullProfile = isNotNullColumnError(firstAttempt.error, 'profile_id');
    const needsExplicitId =
      isNotNullColumnError(firstAttempt.error, 'id') || !needsNonNullProfile;
    const retryPayloads = inputs.map((input) => {
      const base = buildGrowthPayload(input, needsNonNullProfile || !toNullableText(input.profile_id));
      return needsExplicitId ? { id: nextFallbackId(), ...base } : base;
    });
    const retryAttempt = await supabase.from(GROWTH_TABLE).insert(retryPayloads).select('*');
    if (!retryAttempt.error && Array.isArray(retryAttempt.data) && retryAttempt.data.length > 0) {
      return {
        records: (retryAttempt.data as Record<string, unknown>[]).map(normalizeGrowthRow),
      };
    }
    if (retryAttempt.error?.code === '42501') {
      return { records: [], error: formatSupabaseError(retryAttempt.error, GROWTH_TABLE) };
    }
  }

  // If RLS explicitly blocked the table, fail fast with a clear message
  if (firstAttempt.error?.code === '42501') {
    return { records: [], error: formatSupabaseError(firstAttempt.error, GROWTH_TABLE) };
  }

  // Fallback for multi-row batches: save row-by-row via the proven single-row path so valid rows persist
  if (inputs.length > 1) {
    const saved: GrowthRecord[] = [];
    const rowErrors: string[] = [];
    for (let i = 0; i < inputs.length; i += 1) {
      const res = await insertGrowthRecord(inputs[i]);
      if (res.record) {
        saved.push(res.record);
      } else if (res.error) {
        rowErrors.push(`Row ${i + 1}: ${res.error}`);
      }
    }
    if (saved.length > 0 && rowErrors.length === 0) {
      return { records: saved };
    }
    return {
      records: saved,
      error:
        rowErrors.length > 0
          ? rowErrors.slice(0, 3).join(' | ')
          : formatSupabaseError(firstAttempt.error, GROWTH_TABLE),
    };
  }

  return {
    records: [],
    error: formatSupabaseError(firstAttempt.error, GROWTH_TABLE),
  };
}

export async function updateGrowthRecord(
  id: number,
  updates: NewGrowthRecordInput
): Promise<{ record: GrowthRecord | null; error?: string }> {
  const payload: Record<string, unknown> = {};
  if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
  if ('date' in updates) payload.date = toNullableDate(updates.date);
  if ('time' in updates) payload.time = toNullableTime(updates.time);
  if ('daily_weight' in updates) payload.daily_weight = toNullableFloat(updates.daily_weight);
  if ('daily_length' in updates) payload.daily_length = toNullableFloat(updates.daily_length);
  if ('temperature' in updates) payload.temperature = toNullableFloat(updates.temperature);
  if ('remark' in updates) payload.remark = toNullableText(updates.remark);
  if ('name' in updates) payload.name = toNullableText(updates.name);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const { data, error } = await supabase
    .from(GROWTH_TABLE)
    .update(payload)
    .eq('id', id)
    .select('*');

  if (error) {
    const msg = formatSupabaseError(error, GROWTH_TABLE);
    console.error(`Failed to update "growth" record ${id}:`, msg);
    return { record: null, error: msg };
  }

  const savedRow = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  return { record: savedRow ? normalizeGrowthRow(savedRow) : null };
}

export async function deleteGrowthRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(GROWTH_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, GROWTH_TABLE);
    console.error(`Failed to delete "growth" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToGrowth(handlers: {
  onUpsert: (record: GrowthRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('growth-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: GROWTH_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeGrowthRow(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          if (payload.old && 'id' in payload.old) {
            handlers.onDelete(Number(payload.old.id));
          }
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ============================================================================
// ROUTINE TABLE CRUD + REALTIME
// ============================================================================

export async function fetchRoutineRecords(): Promise<RoutineRecord[] | null> {
  const rows = await fetchAllTableRowsPaginated(ROUTINE_TABLE, [
    [
      { column: 'date', ascending: false, nullsFirst: false },
      { column: 'time', ascending: false, nullsFirst: false },
      { column: 'created_at', ascending: false },
    ],
    [
      { column: 'date', ascending: false, nullsFirst: false },
      { column: 'created_at', ascending: false },
    ],
    [{ column: 'created_at', ascending: false }],
    [],
  ]);

  if (rows === null) return null;
  return sortByDateTimeDesc(rows.map(normalizeRoutineRow));
}

function buildRoutinePayload(input: NewRoutineRecordInput, nonNullProfileId = false) {
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  return {
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    date: toNullableDate(input.date),
    time: toNullableTime(input.time),
    emb_mL: toNullableInt(input.emb_mL),
    formula_mL: toNullableInt(input.formula_mL),
    diaper: toNullableText(input.diaper),
    'diaper load': toNullableDiaperLoadInt(input['diaper load']),
    stool: toNullableText(input.stool),
    name: toNullableText(input.name),
    remark: toNullableText(input.remark),
    feed_duration_min: toNullableInt(input.feed_duration_min),
    feeding_method: toNullableText(input.feeding_method),
  };
}

export async function insertRoutineRecord(
  input: NewRoutineRecordInput
): Promise<{ record: RoutineRecord | null; error?: string }> {
  const payload = buildRoutinePayload(input, false);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const firstAttempt = await supabase
    .from(ROUTINE_TABLE)
    .insert([payload])
    .select('*');

  const firstRow = Array.isArray(firstAttempt.data)
    ? (firstAttempt.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!firstAttempt.error && firstRow) {
    return { record: normalizeRoutineRow(firstRow) };
  }

  // Fallback for NOT NULL constraints (e.g. int8 primary key without identity default, or non-null profile_id)
  if (firstAttempt.error?.code === '23502') {
    const needsNonNullProfile = isNotNullColumnError(firstAttempt.error, 'profile_id');
    const needsExplicitId =
      isNotNullColumnError(firstAttempt.error, 'id') || !needsNonNullProfile;
    const retryPayload = buildRoutinePayload(input, needsNonNullProfile || payload.profile_id === null);
    const retryRowInput = needsExplicitId
      ? { id: nextFallbackId(), ...retryPayload }
      : retryPayload;

    const retryAttempt = await supabase
      .from(ROUTINE_TABLE)
      .insert([retryRowInput])
      .select('*');

    const retryRow = Array.isArray(retryAttempt.data)
      ? (retryAttempt.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!retryAttempt.error && retryRow) {
      return { record: normalizeRoutineRow(retryRow) };
    }
    return {
      record: null,
      error: retryAttempt.error
        ? formatSupabaseError(retryAttempt.error, ROUTINE_TABLE)
        : 'Saved to "routine", but no row was returned. Check SELECT RLS policy on "routine".',
    };
  }

  if (!firstAttempt.error && !firstRow) {
    return {
      record: null,
      error: 'Saved to "routine", but no row was returned. Check SELECT/INSERT RLS policies on "routine".',
    };
  }

  return { record: null, error: formatSupabaseError(firstAttempt.error, ROUTINE_TABLE) };
}

export async function insertRoutineRecordsBulk(
  inputs: NewRoutineRecordInput[]
): Promise<{ records: RoutineRecord[]; error?: string }> {
  if (inputs.length === 0) return { records: [] };

  const payloads = inputs.map((input) => buildRoutinePayload(input, false));

  if (!supabase) {
    return { records: [], error: MISSING_SUPABASE_ERROR };
  }

  const firstAttempt = await supabase.from(ROUTINE_TABLE).insert(payloads).select('*');
  if (!firstAttempt.error && Array.isArray(firstAttempt.data) && firstAttempt.data.length > 0) {
    return {
      records: (firstAttempt.data as Record<string, unknown>[]).map(normalizeRoutineRow),
    };
  }

  if (!firstAttempt.error && (!Array.isArray(firstAttempt.data) || firstAttempt.data.length === 0)) {
    return {
      records: [],
      error: 'Insert returned 0 rows from "routine". Check INSERT and SELECT RLS policies on "routine".',
    };
  }

  // Fallback if int8 primary key has no identity default or profile_id is NOT NULL
  if (firstAttempt.error?.code === '23502') {
    const needsNonNullProfile = isNotNullColumnError(firstAttempt.error, 'profile_id');
    const needsExplicitId =
      isNotNullColumnError(firstAttempt.error, 'id') || !needsNonNullProfile;
    const retryPayloads = inputs.map((input) => {
      const base = buildRoutinePayload(input, needsNonNullProfile || !toNullableText(input.profile_id));
      return needsExplicitId ? { id: nextFallbackId(), ...base } : base;
    });
    const retryAttempt = await supabase.from(ROUTINE_TABLE).insert(retryPayloads).select('*');
    if (!retryAttempt.error && Array.isArray(retryAttempt.data) && retryAttempt.data.length > 0) {
      return {
        records: (retryAttempt.data as Record<string, unknown>[]).map(normalizeRoutineRow),
      };
    }
    if (retryAttempt.error?.code === '42501') {
      return { records: [], error: formatSupabaseError(retryAttempt.error, ROUTINE_TABLE) };
    }
  }

  if (firstAttempt.error?.code === '42501') {
    return { records: [], error: formatSupabaseError(firstAttempt.error, ROUTINE_TABLE) };
  }

  // Fallback for multi-row batches: save row-by-row via the proven single-row path so valid rows persist
  if (inputs.length > 1) {
    const saved: RoutineRecord[] = [];
    const rowErrors: string[] = [];
    for (let i = 0; i < inputs.length; i += 1) {
      const res = await insertRoutineRecord(inputs[i]);
      if (res.record) {
        saved.push(res.record);
      } else if (res.error) {
        rowErrors.push(`Row ${i + 1}: ${res.error}`);
      }
    }
    if (saved.length > 0 && rowErrors.length === 0) {
      return { records: saved };
    }
    return {
      records: saved,
      error:
        rowErrors.length > 0
          ? rowErrors.slice(0, 3).join(' | ')
          : formatSupabaseError(firstAttempt.error, ROUTINE_TABLE),
    };
  }

  return {
    records: [],
    error: formatSupabaseError(firstAttempt.error, ROUTINE_TABLE),
  };
}

export async function updateRoutineRecord(
  id: number,
  updates: NewRoutineRecordInput
): Promise<{ record: RoutineRecord | null; error?: string }> {
  const payload: Record<string, unknown> = {};
  if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
  if ('date' in updates) payload.date = toNullableDate(updates.date);
  if ('time' in updates) payload.time = toNullableTime(updates.time);
  if ('emb_mL' in updates) payload.emb_mL = toNullableInt(updates.emb_mL);
  if ('formula_mL' in updates) payload.formula_mL = toNullableInt(updates.formula_mL);
  if ('diaper' in updates) payload.diaper = toNullableText(updates.diaper);
  if ('diaper load' in updates) payload['diaper load'] = toNullableDiaperLoadInt(updates['diaper load']);
  if ('stool' in updates) payload.stool = toNullableText(updates.stool);
  if ('name' in updates) payload.name = toNullableText(updates.name);
  if ('remark' in updates) payload.remark = toNullableText(updates.remark);
  if ('feed_duration_min' in updates) {
    payload.feed_duration_min = toNullableInt(updates.feed_duration_min);
  }
  if ('feeding_method' in updates) {
    payload.feeding_method = toNullableText(updates.feeding_method);
  }

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const { data, error } = await supabase
    .from(ROUTINE_TABLE)
    .update(payload)
    .eq('id', id)
    .select('*');

  if (error) {
    const msg = formatSupabaseError(error, ROUTINE_TABLE);
    console.error(`Failed to update "routine" record ${id}:`, msg);
    return { record: null, error: msg };
  }

  const savedRow = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  return { record: savedRow ? normalizeRoutineRow(savedRow) : null };
}

export async function deleteRoutineRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(ROUTINE_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, ROUTINE_TABLE);
    console.error(`Failed to delete "routine" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToRoutine(handlers: {
  onUpsert: (record: RoutineRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('routine-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: ROUTINE_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeRoutineRow(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          if (payload.old && 'id' in payload.old) {
            handlers.onDelete(Number(payload.old.id));
          }
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ============================================================================
// NOTES TABLE CRUD + REALTIME
// ============================================================================

export async function fetchNoteRecords(): Promise<NoteRecord[] | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(NOTES_TABLE)
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to fetch "notes" records from Supabase:', formatSupabaseError(error, NOTES_TABLE));
    return null;
  }

  return ((data as Record<string, unknown>[]) ?? []).map(normalizeNoteRow);
}

export async function insertNoteRecord(
  input: NewNoteRecordInput
): Promise<{ record: NoteRecord | null; error?: string }> {
  const payload = {
    name: toNullableText(input.name),
    notes: toNullableText(input.notes),
    remark: toNullableText(input.remark),
    profile_id: toNullableInt(input.profile_id),
  };

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const firstAttempt = await supabase
    .from(NOTES_TABLE)
    .insert([payload])
    .select('*');

  const firstRow = Array.isArray(firstAttempt.data)
    ? (firstAttempt.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!firstAttempt.error && firstRow) {
    return { record: normalizeNoteRow(firstRow) };
  }

  // Fallback if the user's int8 primary key does not have an identity/sequence default
  if (firstAttempt.error?.code === '23502') {
    const retryAttempt = await supabase
      .from(NOTES_TABLE)
      .insert([{ id: nextFallbackId(), ...payload }])
      .select('*');

    const retryRow = Array.isArray(retryAttempt.data)
      ? (retryAttempt.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!retryAttempt.error && retryRow) {
      return { record: normalizeNoteRow(retryRow) };
    }
    return {
      record: null,
      error: retryAttempt.error
        ? formatSupabaseError(retryAttempt.error, NOTES_TABLE)
        : 'Saved to "notes", but no row was returned. Check SELECT RLS policy on "notes".',
    };
  }

  if (!firstAttempt.error && !firstRow) {
    return {
      record: null,
      error: 'Saved to "notes", but no row was returned. Check SELECT/INSERT RLS policies on "notes".',
    };
  }

  return { record: null, error: formatSupabaseError(firstAttempt.error, NOTES_TABLE) };
}

export async function updateNoteRecord(
  id: number,
  updates: NewNoteRecordInput
): Promise<{ record: NoteRecord | null; error?: string }> {
  const payload: Record<string, unknown> = {};
  if ('name' in updates) payload.name = toNullableText(updates.name);
  if ('notes' in updates) payload.notes = toNullableText(updates.notes);
  if ('remark' in updates) payload.remark = toNullableText(updates.remark);
  if ('profile_id' in updates) payload.profile_id = toNullableInt(updates.profile_id);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const { data, error } = await supabase
    .from(NOTES_TABLE)
    .update(payload)
    .eq('id', id)
    .select('*');

  if (error) {
    const msg = formatSupabaseError(error, NOTES_TABLE);
    console.error(`Failed to update "notes" record ${id}:`, msg);
    return { record: null, error: msg };
  }

  const savedRow = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  return { record: savedRow ? normalizeNoteRow(savedRow) : null };
}

export async function deleteNoteRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(NOTES_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, NOTES_TABLE);
    console.error(`Failed to delete "notes" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToNotes(handlers: {
  onUpsert: (record: NoteRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('notes-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: NOTES_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeNoteRow(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          if (payload.old && 'id' in payload.old) {
            handlers.onDelete(Number(payload.old.id));
          }
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
