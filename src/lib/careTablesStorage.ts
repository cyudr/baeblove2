import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import {
  supabase,
  GROWTH_TABLE,
  ROUTINE_TABLE,
  NOTES_TABLE,
  NURSING_TABLE,
  SONGS_TABLE,
  ALARMS_TABLE,
  MILK_FORMULA_TABLE,
} from './supabase';
import { getProfileNumericId } from './entriesStorage';
import { roundMl } from '../utils/mlAmount';
import type {
  GrowthRecord,
  NewGrowthRecordInput,
  RoutineRecord,
  NewRoutineRecordInput,
  NoteRecord,
  NewNoteRecordInput,
  NursingRecord,
  NewNursingRecordInput,
  SongRecord,
  NewSongRecordInput,
  AlarmRecord,
  NewAlarmRecordInput,
  MilkFormulaTableRecord,
  NewMilkFormulaTableRecordInput,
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

/**
 * mL amounts (routine "emb_mL" / "formula_mL", nursing volumes) keep one decimal place
 * once the owner has run the SQL that turns those columns into numeric(6,1). Until then
 * the columns hold whole numbers and Postgres rejects 92.5 ("invalid input syntax for type
 * integer"); the first such rejection switches that table to whole mL for this session.
 */
const mlWholeOnly = { routine: false, nursing: false };

function toNullableMl(value: number | null | undefined, table: keyof typeof mlWholeOnly): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return mlWholeOnly[table] ? Math.round(n) : roundMl(n);
}

/** True when Postgres refused a decimal because the mL column is still a whole-number type. */
function isWholeNumberColumnError(
  error: { code?: string; message?: string } | null | undefined,
  table: keyof typeof mlWholeOnly
): boolean {
  if (mlWholeOnly[table] || !error || error.code !== '22P02') return false;
  if (!/type (integer|smallint|bigint)/i.test(error.message ?? '')) return false;
  mlWholeOnly[table] = true;
  return true;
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
    raw_weight: toNullablePositiveOrFiniteFloat(raw.raw_weight),
    clothes_weight: toNullablePositiveOrFiniteFloat(raw.clothes_weight),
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
    linked_table: toNullableText(raw.linked_table !== null && raw.linked_table !== undefined ? String(raw.linked_table) : null),
    linked_id: raw.linked_id !== null && raw.linked_id !== undefined && Number.isFinite(Number(raw.linked_id)) ? Number(raw.linked_id) : null,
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
  orderings: Array<Array<{ column: string; ascending: boolean; nullsFirst?: boolean }>>,
  /** Only rows dated on or after this day (YYYY-MM-DD); rows without a date always come. */
  sinceYmd?: string | null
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
      if (sinceYmd) query = query.or(`date.gte.${sinceYmd},date.is.null`);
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

  // The date window was refused (not a lost connection, which gives no code): better to
  // load everything than to show an empty table.
  if (sinceYmd && lastError?.code) {
    console.warn(`"${tableName}": the recent-history filter was refused, loading everything instead.`);
    return fetchAllTableRowsPaginated(tableName, orderings, null);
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

/** Optional `growth` columns added Dec 2026 (scale reading and clothes); older databases lack them. */
const GROWTH_SCALE_COLUMNS = ['raw_weight', 'clothes_weight'] as const;

function growthScalePayload(input: NewGrowthRecordInput): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if ('raw_weight' in input) out.raw_weight = toNullableFloat(input.raw_weight);
  if ('clothes_weight' in input) out.clothes_weight = toNullableFloat(input.clothes_weight);
  return out;
}

/** Text kept in the remark when the scale columns are missing, e.g. "Scale 5.320 kg, clothes 0.150 kg". */
export function growthScaleRemarkNote(raw: number | null, clothes: number | null): string {
  if (raw === null) return '';
  return `Scale ${raw.toFixed(3)} kg, clothes ${(clothes ?? 0).toFixed(3)} kg`;
}

/**
 * Drops the scale columns from a growth payload. When `noteInRemark`, the scale reading and
 * clothes weight are added to the remark so nothing typed is lost until the SQL is run.
 */
function withoutGrowthScale(payload: Record<string, unknown>, noteInRemark: boolean): Record<string, unknown> {
  const out = { ...payload };
  const raw = typeof out.raw_weight === 'number' ? out.raw_weight : null;
  const clothes = typeof out.clothes_weight === 'number' ? out.clothes_weight : null;
  for (const col of GROWTH_SCALE_COLUMNS) delete out[col];
  const note = growthScaleRemarkNote(raw, clothes);
  if (noteInRemark && note) {
    const remark = typeof out.remark === 'string' ? out.remark.trim() : '';
    out.remark = remark ? `${remark} (${note})` : note;
  }
  return out;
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
    ...growthScalePayload(input),
  };
}

export async function insertGrowthRecord(
  input: NewGrowthRecordInput
): Promise<{ record: GrowthRecord | null; error?: string }> {
  let payload: Record<string, unknown> = buildGrowthPayload(input, false);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let firstAttempt = await supabase
    .from(GROWTH_TABLE)
    .insert([payload])
    .select('*');
  // Database without the raw_weight / clothes_weight columns yet (see withoutGrowthScale).
  if (isMissingColumnError(firstAttempt.error) && GROWTH_SCALE_COLUMNS.some((c) => c in payload)) {
    payload = withoutGrowthScale(payload, true);
    firstAttempt = await supabase.from(GROWTH_TABLE).insert([payload]).select('*');
  }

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
    const fullRetry = buildGrowthPayload(input, needsNonNullProfile || payload.profile_id === null);
    const retryPayload = GROWTH_SCALE_COLUMNS.some((c) => c in payload)
      ? fullRetry
      : withoutGrowthScale(fullRetry, true);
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
  Object.assign(payload, growthScalePayload(updates));

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let { data, error } = await supabase
    .from(GROWTH_TABLE)
    .update(payload)
    .eq('id', id)
    .select('*');
  // Database without the raw_weight / clothes_weight columns yet: save the weight and keep
  // the scale reading in the remark, so nothing typed is lost.
  if (isMissingColumnError(error) && GROWTH_SCALE_COLUMNS.some((c) => c in payload)) {
    ({ data, error } = await supabase
      .from(GROWTH_TABLE)
      .update(withoutGrowthScale(payload, 'remark' in updates))
      .eq('id', id)
      .select('*'));
  }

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

export async function fetchRoutineRecords(sinceYmd?: string | null): Promise<RoutineRecord[] | null> {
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
  ], sinceYmd);

  if (rows === null) return null;
  return sortByDateTimeDesc(rows.map(normalizeRoutineRow));
}

/**
 * Diaper links (`linked_table`, `linked_id`) were added after the table: sent only when set, and
 * dropped on a retry while the owner has not run that SQL yet (the diaper still saves, unlinked).
 */
const ROUTINE_OPTIONAL_COLUMNS = ['linked_table', 'linked_id'] as const;

function withoutRoutineOptional<T extends Record<string, unknown>>(payload: T): T {
  const out = { ...payload };
  for (const col of ROUTINE_OPTIONAL_COLUMNS) delete out[col];
  return out;
}

function routineLinkPayload(input: NewRoutineRecordInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ('linked_table' in input) out.linked_table = toNullableText(input.linked_table);
  if ('linked_id' in input) out.linked_id = toNullableInt(input.linked_id);
  return out;
}

function buildRoutinePayload(input: NewRoutineRecordInput, nonNullProfileId = false) {
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  return {
    ...routineLinkPayload(input),
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    date: toNullableDate(input.date),
    time: toNullableTime(input.time),
    emb_mL: toNullableMl(input.emb_mL, 'routine'),
    formula_mL: toNullableMl(input.formula_mL, 'routine'),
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
  let payload = buildRoutinePayload(input, false);

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let firstAttempt = await supabase
    .from(ROUTINE_TABLE)
    .insert([payload])
    .select('*');
  if (isWholeNumberColumnError(firstAttempt.error, 'routine')) {
    payload = buildRoutinePayload(input, false);
    firstAttempt = await supabase.from(ROUTINE_TABLE).insert([payload]).select('*');
  }
  if (isMissingColumnError(firstAttempt.error) && ROUTINE_OPTIONAL_COLUMNS.some((c) => c in payload)) {
    firstAttempt = await supabase.from(ROUTINE_TABLE).insert([withoutRoutineOptional(payload)]).select('*');
  }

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
    const retryPayload = withoutRoutineOptional(
      buildRoutinePayload(input, needsNonNullProfile || payload.profile_id === null)
    );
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

  let payloads = inputs.map((input) => buildRoutinePayload(input, false));

  if (!supabase) {
    return { records: [], error: MISSING_SUPABASE_ERROR };
  }

  let firstAttempt = await supabase.from(ROUTINE_TABLE).insert(payloads).select('*');
  if (isWholeNumberColumnError(firstAttempt.error, 'routine')) {
    payloads = inputs.map((input) => buildRoutinePayload(input, false));
    firstAttempt = await supabase.from(ROUTINE_TABLE).insert(payloads).select('*');
  }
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
  const setMl = () => {
    if ('emb_mL' in updates) payload.emb_mL = toNullableMl(updates.emb_mL, 'routine');
    if ('formula_mL' in updates) payload.formula_mL = toNullableMl(updates.formula_mL, 'routine');
  };
  setMl();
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
  Object.assign(payload, routineLinkPayload(updates));

  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let { data, error } = await supabase
    .from(ROUTINE_TABLE)
    .update(payload)
    .eq('id', id)
    .select('*');
  if (isWholeNumberColumnError(error, 'routine')) {
    setMl();
    ({ data, error } = await supabase.from(ROUTINE_TABLE).update(payload).eq('id', id).select('*'));
  }
  if (isMissingColumnError(error) && ROUTINE_OPTIONAL_COLUMNS.some((c) => c in payload)) {
    ({ data, error } = await supabase
      .from(ROUTINE_TABLE)
      .update(withoutRoutineOptional(payload))
      .eq('id', id)
      .select('*'));
  }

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
  const rows = await fetchAllTableRowsPaginated(NOTES_TABLE, [
    [{ column: 'created_at', ascending: false }],
  ]);

  if (rows === null) return null;
  return rows.map(normalizeNoteRow);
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

// ============================================================================
// NURSING TABLE CRUD + REALTIME (`public.nursing`)
// ============================================================================

function toNullableSmallInt(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  const rounded = Math.round(Number(value));
  if (!Number.isFinite(rounded)) return null;
  return Math.max(-32768, Math.min(32767, rounded));
}

/**
 * Runtime column-name map for `public.nursing` (canonical `rightVolumeMl`,
 * with automatic fallback resilience if any environment still has legacy casing).
 */
const nursingColumnMap = {
  volumeMl: 'volumeMl' as 'volumeMl' | 'volumeMI',
  leftVolumeMl: 'leftVolumeMl' as 'leftVolumeMl' | 'leftVolumeMI',
  rightVolumeMl: 'rightVolumeMl' as 'rightVolumeMl' | 'rightVolumeml' | 'rightVolumeMI',
};

/**
 * `durationSec` / `leftDurationSec` / `rightDurationSec` were added to schema.sql later.
 * Until the owner runs the schema, writes drop these columns instead of failing.
 */
let nursingSecColumnsAvailable = true;
const NURSING_SEC_COLUMNS = ['durationSec', 'leftDurationSec', 'rightDurationSec'] as const;

function toNullableSeconds(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  return Math.max(0, Math.round(Number(value)));
}

function detectNursingColumnsFromRow(raw: Record<string, unknown>) {
  if ('volumeMl' in raw) nursingColumnMap.volumeMl = 'volumeMl';
  else if ('volumeMI' in raw) nursingColumnMap.volumeMl = 'volumeMI';

  if ('leftVolumeMl' in raw) nursingColumnMap.leftVolumeMl = 'leftVolumeMl';
  else if ('leftVolumeMI' in raw) nursingColumnMap.leftVolumeMl = 'leftVolumeMI';

  if ('rightVolumeMl' in raw) nursingColumnMap.rightVolumeMl = 'rightVolumeMl';
  else if ('rightVolumeml' in raw) nursingColumnMap.rightVolumeMl = 'rightVolumeml';
  else if ('rightVolumeMI' in raw) nursingColumnMap.rightVolumeMl = 'rightVolumeMI';
}

function adaptNursingColumnsFromError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`;
  let changed = false;
  if (nursingSecColumnsAvailable && NURSING_SEC_COLUMNS.some((c) => msg.includes(c))) {
    nursingSecColumnsAvailable = false;
    return true;
  }
  if (msg.includes("'rightVolumeml'") || msg.includes('"rightVolumeml"')) {
    nursingColumnMap.rightVolumeMl = 'rightVolumeMl';
    changed = true;
  } else if (msg.includes("'rightVolumeMl'") || msg.includes('"rightVolumeMl"')) {
    nursingColumnMap.rightVolumeMl =
      nursingColumnMap.rightVolumeMl === 'rightVolumeMl' ? 'rightVolumeml' : 'rightVolumeMI';
    changed = true;
  }
  if (msg.includes("'volumeMl'") || msg.includes('"volumeMl"')) {
    nursingColumnMap.volumeMl = 'volumeMI';
    changed = true;
  } else if (msg.includes("'volumeMI'") || msg.includes('"volumeMI"')) {
    nursingColumnMap.volumeMl = 'volumeMl';
    changed = true;
  }
  if (msg.includes("'leftVolumeMl'") || msg.includes('"leftVolumeMl"')) {
    nursingColumnMap.leftVolumeMl = 'leftVolumeMI';
    changed = true;
  } else if (msg.includes("'leftVolumeMI'") || msg.includes('"leftVolumeMI"')) {
    nursingColumnMap.leftVolumeMl = 'leftVolumeMl';
    changed = true;
  }
  return changed;
}

function normalizeNursingRow(raw: Record<string, unknown>): NursingRecord {
  detectNursingColumnsFromRow(raw);
  const rawProfileId = raw.profile_id;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  const rawVol = raw.volumeMl ?? raw.volumeMI ?? raw.volume_ml;
  const rawLeftVol = raw.leftVolumeMl ?? raw.leftVolumeMI ?? raw.left_volume_ml;
  const rawRightVol =
    raw.rightVolumeMl ?? raw.rightVolumeml ?? raw.rightVolumeMI ?? raw.right_volume_ml;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    date: raw.date !== null && raw.date !== undefined ? String(raw.date).slice(0, 10) : null,
    time: raw.time !== null && raw.time !== undefined ? String(raw.time).slice(0, 5) : null,
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
    sessionType:
      raw.sessionType !== null && raw.sessionType !== undefined ? String(raw.sessionType) : null,
    method: raw.method !== null && raw.method !== undefined ? String(raw.method) : null,
    side: raw.side !== null && raw.side !== undefined ? String(raw.side) : null,
    durationMin: toNullablePositiveOrFiniteFloat(raw.durationMin),
    leftDurationMin: toNullablePositiveOrFiniteFloat(raw.leftDurationMin),
    rightDurationMin: toNullablePositiveOrFiniteFloat(raw.rightDurationMin),
    durationSec: toNullablePositiveOrFiniteFloat(raw.durationSec),
    leftDurationSec: toNullablePositiveOrFiniteFloat(raw.leftDurationSec),
    rightDurationSec: toNullablePositiveOrFiniteFloat(raw.rightDurationSec),
    volumeMl: toNullablePositiveOrFiniteFloat(rawVol),
    leftVolumeMl: toNullablePositiveOrFiniteFloat(rawLeftVol),
    rightVolumeMl: toNullablePositiveOrFiniteFloat(rawRightVol),
    storageLocation:
      raw.storageLocation !== null && raw.storageLocation !== undefined
        ? String(raw.storageLocation)
        : null,
    stashItemId:
      raw.stashItemId !== null && raw.stashItemId !== undefined ? String(raw.stashItemId) : null,
    comfortLevel:
      raw.comfortLevel !== null && raw.comfortLevel !== undefined
        ? String(raw.comfortLevel)
        : null,
  };
}

function buildNursingPayload(
  input: NewNursingRecordInput,
  nonNullProfileId = false
): Record<string, unknown> {
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  const payload: Record<string, unknown> = {
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    date: toNullableDate(input.date),
    time: toNullableTime(input.time),
    name: toNullableText(input.name),
    remark: toNullableText(input.remark),
    sessionType: toNullableText(input.sessionType),
    method: toNullableText(input.method),
    side: toNullableText(input.side),
    durationMin: toNullableSmallInt(input.durationMin),
    leftDurationMin: toNullableSmallInt(input.leftDurationMin),
    rightDurationMin: toNullableSmallInt(input.rightDurationMin),
    [nursingColumnMap.volumeMl]: toNullableMl(input.volumeMl, 'nursing'),
    [nursingColumnMap.leftVolumeMl]: toNullableMl(input.leftVolumeMl, 'nursing'),
    [nursingColumnMap.rightVolumeMl]: toNullableMl(input.rightVolumeMl, 'nursing'),
    storageLocation: toNullableText(input.storageLocation),
    stashItemId: toNullableText(input.stashItemId),
    comfortLevel: toNullableText(input.comfortLevel),
  };
  if (nursingSecColumnsAvailable) {
    for (const col of NURSING_SEC_COLUMNS) {
      const sec = toNullableSeconds(input[col]);
      if (sec !== null) payload[col] = sec;
    }
  }
  return payload;
}

export async function fetchNursingRecords(sinceYmd?: string | null): Promise<NursingRecord[] | null> {
  const rows = await fetchAllTableRowsPaginated(NURSING_TABLE, [
    [
      { column: 'date', ascending: false, nullsFirst: false },
      { column: 'time', ascending: false, nullsFirst: false },
      { column: 'created_at', ascending: false },
    ],
    [{ column: 'created_at', ascending: false }],
    [],
  ], sinceYmd);

  if (rows === null) return null;
  return sortByDateTimeDesc(rows.map(normalizeNursingRow));
}

export async function insertNursingRecord(
  input: NewNursingRecordInput
): Promise<{ record: NursingRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payload = buildNursingPayload(input, false);
    const res = await supabase.from(NURSING_TABLE).insert([payload]).select('*');
    if (isWholeNumberColumnError(res.error, 'nursing')) continue;
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      return { record: normalizeNursingRow(row) };
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptNursingColumnsFromError(res.error)) {
        continue;
      }
    }

    if (res.error?.code === '23502') {
      const needsNonNullProfile = isNotNullColumnError(res.error, 'profile_id');
      const needsExplicitId = isNotNullColumnError(res.error, 'id') || !needsNonNullProfile;
      const retryPayload = buildNursingPayload(
        input,
        needsNonNullProfile || payload.profile_id === null
      );
      const retryRowInput = needsExplicitId
        ? { id: nextFallbackId(), ...retryPayload }
        : retryPayload;

      const retryRes = await supabase.from(NURSING_TABLE).insert([retryRowInput]).select('*');
      const retryRow = Array.isArray(retryRes.data)
        ? (retryRes.data[0] as Record<string, unknown> | undefined)
        : undefined;

      if (!retryRes.error && retryRow) {
        return { record: normalizeNursingRow(retryRow) };
      }
      return {
        record: null,
        error: retryRes.error
          ? formatSupabaseError(retryRes.error, NURSING_TABLE)
          : 'Saved to "nursing", but no row was returned. Check SELECT RLS policy on "nursing".',
      };
    }

    if (!res.error && !row) {
      return {
        record: null,
        error:
          'Saved to "nursing", but no row was returned. Check SELECT/INSERT RLS policies on "nursing".',
      };
    }

    return { record: null, error: formatSupabaseError(res.error, NURSING_TABLE) };
  }

  return { record: null, error: `Unable to save to "${NURSING_TABLE}".` };
}

export async function updateNursingRecord(
  id: number,
  updates: NewNursingRecordInput
): Promise<{ record: NursingRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const buildPartial = () => {
    const payload: Record<string, unknown> = {};
    if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
    if ('date' in updates) payload.date = toNullableDate(updates.date);
    if ('time' in updates) payload.time = toNullableTime(updates.time);
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if ('sessionType' in updates) payload.sessionType = toNullableText(updates.sessionType);
    if ('method' in updates) payload.method = toNullableText(updates.method);
    if ('side' in updates) payload.side = toNullableText(updates.side);
    if ('durationMin' in updates) payload.durationMin = toNullableSmallInt(updates.durationMin);
    if ('leftDurationMin' in updates) {
      payload.leftDurationMin = toNullableSmallInt(updates.leftDurationMin);
    }
    if ('rightDurationMin' in updates) {
      payload.rightDurationMin = toNullableSmallInt(updates.rightDurationMin);
    }
    if (nursingSecColumnsAvailable) {
      for (const col of NURSING_SEC_COLUMNS) {
        if (col in updates) payload[col] = toNullableSeconds(updates[col]);
      }
    }
    if ('volumeMl' in updates) {
      payload[nursingColumnMap.volumeMl] = toNullableMl(updates.volumeMl, 'nursing');
    }
    if ('leftVolumeMl' in updates) {
      payload[nursingColumnMap.leftVolumeMl] = toNullableMl(updates.leftVolumeMl, 'nursing');
    }
    if ('rightVolumeMl' in updates) {
      payload[nursingColumnMap.rightVolumeMl] = toNullableMl(updates.rightVolumeMl, 'nursing');
    }
    if ('storageLocation' in updates) {
      payload.storageLocation = toNullableText(updates.storageLocation);
    }
    if ('stashItemId' in updates) payload.stashItemId = toNullableText(updates.stashItemId);
    if ('comfortLevel' in updates) payload.comfortLevel = toNullableText(updates.comfortLevel);
    return payload;
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payload = buildPartial();
    const { data, error } = await supabase
      .from(NURSING_TABLE)
      .update(payload)
      .eq('id', id)
      .select('*');

    if (isWholeNumberColumnError(error, 'nursing')) continue;
    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      if (adaptNursingColumnsFromError(error)) {
        continue;
      }
    }

    if (error) {
      const msg = formatSupabaseError(error, NURSING_TABLE);
      console.error(`Failed to update "nursing" record ${id}:`, msg);
      return { record: null, error: msg };
    }

    const savedRow = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return { record: savedRow ? normalizeNursingRow(savedRow) : null };
  }

  return { record: null, error: `Unable to update "${NURSING_TABLE}" record ${id}.` };
}

export async function deleteNursingRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(NURSING_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, NURSING_TABLE);
    console.error(`Failed to delete "nursing" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToNursing(handlers: {
  onUpsert: (record: NursingRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('nursing-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: NURSING_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeNursingRow(payload.new));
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
// SONGS TABLE CRUD + REALTIME (`public.songs`)
// ============================================================================

/**
 * Runtime column-name map for `public.songs` (canonical `profile_id`,
 * with fallback resilience if any environment still uses legacy `profileID`).
 */
const songsColumnMap = {
  profileCol: 'profile_id' as 'profile_id' | 'profileID',
};

function unwrapSongUrlValue(rawUrl: unknown): string | null {
  if (rawUrl === null || rawUrl === undefined) return null;
  if (typeof rawUrl === 'string') {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    // Handle double-encoded JSON string or JSON object stored in `json` column
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith('{') && trimmed.endsWith('}'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'string') return toNullableText(parsed);
        if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>;
          const candidate = obj.url ?? obj.songURL ?? obj.href ?? obj.link;
          if (typeof candidate === 'string') return toNullableText(candidate);
        }
      } catch {
        // Fall through to raw trimmed string
      }
    }
    return trimmed;
  }
  if (typeof rawUrl === 'object') {
    const obj = rawUrl as Record<string, unknown>;
    const candidate = obj.url ?? obj.songURL ?? obj.href ?? obj.link;
    if (typeof candidate === 'string') return toNullableText(candidate);
  }
  return null;
}

function normalizeSongVolume(rawVal: unknown): number | null {
  if (rawVal === null || rawVal === undefined) return null;
  if (typeof rawVal === 'string' && rawVal.trim() === '') return null;
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeSongRow(raw: Record<string, unknown>): SongRecord {
  if ('profile_id' in raw) songsColumnMap.profileCol = 'profile_id';
  else if ('profileID' in raw) songsColumnMap.profileCol = 'profileID';

  const rawProfileId = raw.profile_id ?? raw.profileID;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    songName: raw.songName !== null && raw.songName !== undefined ? String(raw.songName) : null,
    songURL: unwrapSongUrlValue(raw.songURL ?? raw.song_url),
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    volume: normalizeSongVolume(raw.volume ?? raw.songVolume ?? raw.song_volume),
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
  };
}

function adaptSongsColumnFromError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`;
  if (msg.includes("'profileID'") || msg.includes('"profileID"')) {
    songsColumnMap.profileCol = 'profile_id';
    return true;
  }
  if (msg.includes("'profile_id'") || msg.includes('"profile_id"')) {
    songsColumnMap.profileCol = 'profileID';
    return true;
  }
  return false;
}

function isMissingSongsVolumeColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code !== 'PGRST204' && error.code !== '42703') return false;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return msg.includes('volume');
}

export async function fetchSongRecords(): Promise<SongRecord[] | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(SONGS_TABLE)
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    console.error(
      'Failed to fetch "songs" records from Supabase:',
      formatSupabaseError(error, SONGS_TABLE)
    );
    return null;
  }

  return ((data as Record<string, unknown>[]) ?? []).map(normalizeSongRow);
}

export async function insertSongRecord(
  input: NewSongRecordInput
): Promise<{ record: SongRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const resolvedVolume =
    normalizeSongVolume(input.volume) ?? APP_CONFIG.songs.defaultPlayerSettings.volume;
  let includeVolume = true;

  const buildPayload = (nonNullProfileId = false): Record<string, unknown> => {
    const numericProfileId = resolveNumericProfileId(input.profile_id);
    const payload: Record<string, unknown> = {
      name: toNullableText(input.name),
      songName: toNullableText(input.songName),
      songURL: toNullableText(input.songURL),
      remark: toNullableText(input.remark),
      [songsColumnMap.profileCol]: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    };
    if (includeVolume) {
      payload.volume = resolvedVolume;
    }
    return payload;
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payload = buildPayload(false);
    const res = await supabase.from(SONGS_TABLE).insert([payload]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      return { record: normalizeSongRow(row) };
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptSongsColumnFromError(res.error)) {
        continue;
      }
      if (includeVolume && isMissingSongsVolumeColumnError(res.error)) {
        includeVolume = false;
        continue;
      }
    }

    if (res.error?.code === '23502') {
      const needsNonNullProfile =
        isNotNullColumnError(res.error, 'profileID') ||
        isNotNullColumnError(res.error, 'profile_id');
      const needsExplicitId = isNotNullColumnError(res.error, 'id') || !needsNonNullProfile;
      const retryPayload = buildPayload(needsNonNullProfile);
      const retryRowInput = needsExplicitId
        ? { id: nextFallbackId(), ...retryPayload }
        : retryPayload;

      const retryRes = await supabase.from(SONGS_TABLE).insert([retryRowInput]).select('*');
      const retryRow = Array.isArray(retryRes.data)
        ? (retryRes.data[0] as Record<string, unknown> | undefined)
        : undefined;

      if (!retryRes.error && retryRow) {
        return { record: normalizeSongRow(retryRow) };
      }
      return {
        record: null,
        error: retryRes.error
          ? formatSupabaseError(retryRes.error, SONGS_TABLE)
          : 'Saved to "songs", but no row was returned. Check SELECT RLS policy on "songs".',
      };
    }

    if (!res.error && !row) {
      return {
        record: null,
        error:
          'Saved to "songs", but no row was returned. Add SELECT/INSERT RLS policies on "songs" in Supabase.',
      };
    }

    return { record: null, error: formatSupabaseError(res.error, SONGS_TABLE) };
  }

  return { record: null, error: `Unable to save to "${SONGS_TABLE}".` };
}

export async function updateSongRecord(
  id: number,
  updates: NewSongRecordInput
): Promise<{ record: SongRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let includeVolume = 'volume' in updates;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payload: Record<string, unknown> = {};
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('songName' in updates) payload.songName = toNullableText(updates.songName);
    if ('songURL' in updates) payload.songURL = toNullableText(updates.songURL);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if (includeVolume) {
      payload.volume =
        normalizeSongVolume(updates.volume) ?? APP_CONFIG.songs.defaultPlayerSettings.volume;
    }
    if ('profile_id' in updates) {
      payload[songsColumnMap.profileCol] = resolveNumericProfileId(updates.profile_id);
    }

    if (Object.keys(payload).length === 0) {
      return { record: null };
    }

    const { data, error } = await supabase
      .from(SONGS_TABLE)
      .update(payload)
      .eq('id', id)
      .select('*');

    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      if (adaptSongsColumnFromError(error)) {
        continue;
      }
      if (includeVolume && isMissingSongsVolumeColumnError(error)) {
        includeVolume = false;
        continue;
      }
    }

    if (error) {
      const msg = formatSupabaseError(error, SONGS_TABLE);
      console.error(`Failed to update "songs" record ${id}:`, msg);
      return { record: null, error: msg };
    }

    const savedRow = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return { record: savedRow ? normalizeSongRow(savedRow) : null };
  }

  return { record: null, error: `Unable to update "${SONGS_TABLE}" record ${id}.` };
}

export async function deleteSongRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(SONGS_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, SONGS_TABLE);
    console.error(`Failed to delete "songs" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToSongs(handlers: {
  onUpsert: (record: SongRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('songs-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SONGS_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeSongRow(payload.new));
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
// MILK FORMULA & SCOOP PREP TABLE CRUD + REALTIME (`public."appConfig"`)
// ============================================================================

let resolvedMilkFormulaTable: string = MILK_FORMULA_TABLE;

const milkFormulaColumnMap = {
  minMlPerKg: 'minMlPerKg' as 'minMlPerKg' | 'minMIPerKg',
  maxMlPerKg: 'maxMlPerKg' as 'maxMlPerKg' | 'maxMIPerKg',
  waterMl: 'waterMl' as 'waterMl' | 'waterMI',
  resultantMl: 'resultantMl' as 'resultantMl' | 'resultantMI',
};

function getMilkFormulaCandidateTables(): string[] {
  const candidates = [
    resolvedMilkFormulaTable,
    MILK_FORMULA_TABLE,
    ...APP_CONFIG.storage.milkFormulaTableFallbacks,
  ];
  return Array.from(new Set(candidates));
}

function isMissingTableError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    combined.includes('could not find the table') ||
    combined.includes('does not exist')
  );
}

function isIntegerSyntaxError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code !== '22P02') return false;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes('smallint') || combined.includes('integer') || combined.includes('bigint');
}

function detectMilkFormulaColumnsFromRow(raw: Record<string, unknown>) {
  if ('minMlPerKg' in raw) milkFormulaColumnMap.minMlPerKg = 'minMlPerKg';
  else if ('minMIPerKg' in raw) milkFormulaColumnMap.minMlPerKg = 'minMIPerKg';

  if ('maxMlPerKg' in raw) milkFormulaColumnMap.maxMlPerKg = 'maxMlPerKg';
  else if ('maxMIPerKg' in raw) milkFormulaColumnMap.maxMlPerKg = 'maxMIPerKg';

  if ('waterMl' in raw) milkFormulaColumnMap.waterMl = 'waterMl';
  else if ('waterMI' in raw) milkFormulaColumnMap.waterMl = 'waterMI';

  if ('resultantMl' in raw) milkFormulaColumnMap.resultantMl = 'resultantMl';
  else if ('resultantMI' in raw) milkFormulaColumnMap.resultantMl = 'resultantMI';
}

function adaptMilkFormulaColumnsFromError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`;
  let changed = false;
  if (msg.includes("'minMlPerKg'") || msg.includes('"minMlPerKg"')) {
    milkFormulaColumnMap.minMlPerKg = 'minMIPerKg';
    changed = true;
  } else if (msg.includes("'minMIPerKg'") || msg.includes('"minMIPerKg"')) {
    milkFormulaColumnMap.minMlPerKg = 'minMlPerKg';
    changed = true;
  }
  if (msg.includes("'maxMlPerKg'") || msg.includes('"maxMlPerKg"')) {
    milkFormulaColumnMap.maxMlPerKg = 'maxMIPerKg';
    changed = true;
  } else if (msg.includes("'maxMIPerKg'") || msg.includes('"maxMIPerKg"')) {
    milkFormulaColumnMap.maxMlPerKg = 'maxMlPerKg';
    changed = true;
  }
  if (msg.includes("'waterMl'") || msg.includes('"waterMl"')) {
    milkFormulaColumnMap.waterMl = 'waterMI';
    changed = true;
  } else if (msg.includes("'waterMI'") || msg.includes('"waterMI"')) {
    milkFormulaColumnMap.waterMl = 'waterMl';
    changed = true;
  }
  if (msg.includes("'resultantMl'") || msg.includes('"resultantMl"')) {
    milkFormulaColumnMap.resultantMl = 'resultantMI';
    changed = true;
  } else if (msg.includes("'resultantMI'") || msg.includes('"resultantMI"')) {
    milkFormulaColumnMap.resultantMl = 'resultantMl';
    changed = true;
  }
  return changed;
}

function toNullableBool(value: unknown): boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return null;
}

function normalizeMilkFormulaRow(raw: Record<string, unknown>): MilkFormulaTableRecord {
  detectMilkFormulaColumnsFromRow(raw);
  const rawProfileId = raw.profile_id;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    minMlPerKg: toNullablePositiveOrFiniteFloat(raw.minMlPerKg ?? raw.minMIPerKg),
    maxMlPerKg: toNullablePositiveOrFiniteFloat(raw.maxMlPerKg ?? raw.maxMIPerKg),
    feedsPerDay: toNullablePositiveOrFiniteFloat(raw.feedsPerDay),
    targetRangePct: toNullablePositiveOrFiniteFloat(raw.targetRangePct),
    waterMl: toNullablePositiveOrFiniteFloat(raw.waterMl ?? raw.waterMI),
    scoops: toNullablePositiveOrFiniteFloat(raw.scoops),
    powderG: toNullablePositiveOrFiniteFloat(raw.powderG),
    resultantMl: toNullablePositiveOrFiniteFloat(raw.resultantMl ?? raw.resultantMI),
    prepNote: raw.prepNote !== null && raw.prepNote !== undefined ? String(raw.prepNote) : null,
    caloriesKcal: toNullablePositiveOrFiniteFloat(raw.caloriesKcal),
    default_alarm_sound:
      raw.default_alarm_sound !== null && raw.default_alarm_sound !== undefined
        ? String(raw.default_alarm_sound)
        : null,
    default_alarm_volume: toNullablePositiveOrFiniteFloat(raw.default_alarm_volume),
    default_snooze_minutes: toNullablePositiveOrFiniteFloat(raw.default_snooze_minutes),
    quiet_hours_enabled: toNullableBool(raw.quiet_hours_enabled),
    quiet_hours_start: normalizeAlarmTimeForUi(raw.quiet_hours_start),
    quiet_hours_end: normalizeAlarmTimeForUi(raw.quiet_hours_end),
    quiet_hours_mode:
      raw.quiet_hours_mode !== null && raw.quiet_hours_mode !== undefined
        ? String(raw.quiet_hours_mode)
        : null,
    auto_cleanup_enabled: toNullableBool(raw.auto_cleanup_enabled),
    auto_cleanup_hours: toNullablePositiveOrFiniteFloat(raw.auto_cleanup_hours),
    growthSmooth:
      raw.growthSmooth !== null && raw.growthSmooth !== undefined
        ? String(raw.growthSmooth)
        : raw.growthsmooth !== null && raw.growthsmooth !== undefined
          ? String(raw.growthsmooth)
          : raw.growth_smooth !== null && raw.growth_smooth !== undefined
            ? String(raw.growth_smooth)
            : null,
    growthDays: toNullablePositiveOrFiniteFloat(
      raw.growthDays ?? raw.growthdays ?? raw.growth_days
    ),
    velocityDays: toNullablePositiveOrFiniteFloat(
      raw.velocityDays ?? raw.velocitydays ?? raw.velocity_days
    ),
  };
}

function buildMilkFormulaPayload(
  input: NewMilkFormulaTableRecordInput,
  options: { nonNullProfileId?: boolean; roundDecimalsToInt2?: boolean } = {}
): Record<string, unknown> {
  const { nonNullProfileId = false, roundDecimalsToInt2 = false } = options;
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  const numVal = (v: number | null | undefined) =>
    roundDecimalsToInt2 ? toNullableSmallInt(v) : toNullableFloat(v);

  const payload: Record<string, unknown> = {
    name: toNullableText(input.name),
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    remark: toNullableText(input.remark),
    [milkFormulaColumnMap.minMlPerKg]: numVal(input.minMlPerKg),
    [milkFormulaColumnMap.maxMlPerKg]: numVal(input.maxMlPerKg),
    feedsPerDay: numVal(input.feedsPerDay),
    targetRangePct: numVal(input.targetRangePct),
    [milkFormulaColumnMap.waterMl]: numVal(input.waterMl),
    scoops: numVal(input.scoops),
    powderG: numVal(input.powderG),
    [milkFormulaColumnMap.resultantMl]: numVal(input.resultantMl),
    prepNote: toNullableText(input.prepNote),
    caloriesKcal: numVal(input.caloriesKcal),
  };

  // Only include pre-coded alarm settings columns when explicitly supplied so legacy
  // milk_formula_config / scoop_prep_row writes keep working before user alters appConfig.
  if ('default_alarm_sound' in input) {
    payload.default_alarm_sound = toNullableText(input.default_alarm_sound);
  }
  if ('default_alarm_volume' in input) {
    payload.default_alarm_volume = toNullableSmallInt(input.default_alarm_volume);
  }
  if ('default_snooze_minutes' in input) {
    payload.default_snooze_minutes = toNullableSmallInt(input.default_snooze_minutes);
  }
  if ('quiet_hours_enabled' in input) {
    payload.quiet_hours_enabled = toNullableBool(input.quiet_hours_enabled);
  }
  if ('quiet_hours_start' in input) {
    payload.quiet_hours_start = normalizeAlarmTimeForPg(input.quiet_hours_start);
  }
  if ('quiet_hours_end' in input) {
    payload.quiet_hours_end = normalizeAlarmTimeForPg(input.quiet_hours_end);
  }
  if ('quiet_hours_mode' in input) {
    payload.quiet_hours_mode = toNullableText(input.quiet_hours_mode);
  }
  if ('auto_cleanup_enabled' in input) {
    payload.auto_cleanup_enabled = toNullableBool(input.auto_cleanup_enabled);
  }
  if ('auto_cleanup_hours' in input) {
    payload.auto_cleanup_hours = toNullableSmallInt(input.auto_cleanup_hours);
  }
  if ('growthSmooth' in input) {
    payload.growthSmooth = toNullableText(input.growthSmooth);
  }
  if ('growthDays' in input) {
    payload.growthDays = toNullableSmallInt(input.growthDays);
  }
  if ('velocityDays' in input) {
    payload.velocityDays = toNullableSmallInt(input.velocityDays);
  }

  return payload;
}

export async function fetchMilkFormulaRecords(): Promise<MilkFormulaTableRecord[] | null> {
  if (!supabase) return null;

  const candidates = getMilkFormulaCandidateTables();
  let lastError: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null = null;

  for (const tableName of candidates) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .order('created_at', { ascending: true });

    if (!error) {
      resolvedMilkFormulaTable = tableName;
      return ((data as Record<string, unknown>[]) ?? []).map(normalizeMilkFormulaRow);
    }

    lastError = error;
    if (!isMissingTableError(error)) {
      break;
    }
  }

  console.error(
    `Failed to fetch "${resolvedMilkFormulaTable}" records from Supabase:`,
    formatSupabaseError(lastError, resolvedMilkFormulaTable)
  );
  return null;
}

export async function insertMilkFormulaRecord(
  input: NewMilkFormulaTableRecordInput
): Promise<{ record: MilkFormulaTableRecord | null; roundedForInt2?: boolean; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;
  let explicitId = false;
  let nonNullProfileId = false;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const basePayload = buildMilkFormulaPayload(input, { nonNullProfileId, roundDecimalsToInt2 });
    const rowInput = explicitId ? { id: nextFallbackId(), ...basePayload } : basePayload;

    const res = await supabase.from(tableName).insert([rowInput]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      resolvedMilkFormulaTable = tableName;
      return { record: normalizeMilkFormulaRow(row), roundedForInt2: roundDecimalsToInt2 };
    }

    if (isMissingTableError(res.error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(res.error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(res.error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    if (!res.error && !row) {
      return {
        record: null,
        error: `Saved to "${tableName}", but no row was returned. Add SELECT/INSERT RLS policies on "${tableName}" in Supabase.`,
      };
    }

    return { record: null, error: formatSupabaseError(res.error, tableName) };
  }

  return { record: null, error: `Unable to save to "${resolvedMilkFormulaTable}".` };
}

export async function insertMilkFormulaRecordsBulk(
  inputs: NewMilkFormulaTableRecordInput[]
): Promise<{ records: MilkFormulaTableRecord[]; roundedForInt2?: boolean; error?: string }> {
  if (inputs.length === 0) return { records: [] };
  if (!supabase) {
    return { records: [], error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;
  let explicitId = false;
  let nonNullProfileId = false;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const payloads = inputs.map((inp) => {
      const base = buildMilkFormulaPayload(inp, { nonNullProfileId, roundDecimalsToInt2 });
      return explicitId ? { id: nextFallbackId(), ...base } : base;
    });

    const res = await supabase.from(tableName).insert(payloads).select('*');
    if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
      resolvedMilkFormulaTable = tableName;
      return {
        records: (res.data as Record<string, unknown>[]).map(normalizeMilkFormulaRow),
        roundedForInt2: roundDecimalsToInt2,
      };
    }

    if (isMissingTableError(res.error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(res.error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(res.error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    if (!res.error) {
      return {
        records: [],
        error: `Insert returned 0 rows from "${tableName}". Check INSERT/SELECT RLS policies on "${tableName}".`,
      };
    }

    return { records: [], error: formatSupabaseError(res.error, tableName) };
  }

  return { records: [], error: `Unable to save rows to "${resolvedMilkFormulaTable}".` };
}

export async function updateMilkFormulaRecord(
  id: number,
  updates: NewMilkFormulaTableRecordInput
): Promise<{ record: MilkFormulaTableRecord | null; roundedForInt2?: boolean; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;

  const buildPartial = () => {
    const numVal = (v: number | null | undefined) =>
      roundDecimalsToInt2 ? toNullableSmallInt(v) : toNullableFloat(v);
    const payload: Record<string, unknown> = {};
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if ('minMlPerKg' in updates) payload[milkFormulaColumnMap.minMlPerKg] = numVal(updates.minMlPerKg);
    if ('maxMlPerKg' in updates) payload[milkFormulaColumnMap.maxMlPerKg] = numVal(updates.maxMlPerKg);
    if ('feedsPerDay' in updates) payload.feedsPerDay = numVal(updates.feedsPerDay);
    if ('targetRangePct' in updates) payload.targetRangePct = numVal(updates.targetRangePct);
    if ('waterMl' in updates) payload[milkFormulaColumnMap.waterMl] = numVal(updates.waterMl);
    if ('scoops' in updates) payload.scoops = numVal(updates.scoops);
    if ('powderG' in updates) payload.powderG = numVal(updates.powderG);
    if ('resultantMl' in updates) {
      payload[milkFormulaColumnMap.resultantMl] = numVal(updates.resultantMl);
    }
    if ('prepNote' in updates) payload.prepNote = toNullableText(updates.prepNote);
    if ('caloriesKcal' in updates) payload.caloriesKcal = numVal(updates.caloriesKcal);
    if ('default_alarm_sound' in updates) {
      payload.default_alarm_sound = toNullableText(updates.default_alarm_sound);
    }
    if ('default_alarm_volume' in updates) {
      payload.default_alarm_volume = toNullableSmallInt(updates.default_alarm_volume);
    }
    if ('default_snooze_minutes' in updates) {
      payload.default_snooze_minutes = toNullableSmallInt(updates.default_snooze_minutes);
    }
    if ('quiet_hours_enabled' in updates) {
      payload.quiet_hours_enabled = toNullableBool(updates.quiet_hours_enabled);
    }
    if ('quiet_hours_start' in updates) {
      payload.quiet_hours_start = normalizeAlarmTimeForPg(updates.quiet_hours_start);
    }
    if ('quiet_hours_end' in updates) {
      payload.quiet_hours_end = normalizeAlarmTimeForPg(updates.quiet_hours_end);
    }
    if ('quiet_hours_mode' in updates) {
      payload.quiet_hours_mode = toNullableText(updates.quiet_hours_mode);
    }
    if ('auto_cleanup_enabled' in updates) {
      payload.auto_cleanup_enabled = toNullableBool(updates.auto_cleanup_enabled);
    }
    if ('auto_cleanup_hours' in updates) {
      payload.auto_cleanup_hours = toNullableSmallInt(updates.auto_cleanup_hours);
    }
    if ('growthSmooth' in updates) {
      payload.growthSmooth = toNullableText(updates.growthSmooth);
    }
    if ('growthDays' in updates) {
      payload.growthDays = toNullableSmallInt(updates.growthDays);
    }
    if ('velocityDays' in updates) {
      payload.velocityDays = toNullableSmallInt(updates.velocityDays);
    }
    return payload;
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const payload = buildPartial();
    const { data, error } = await supabase
      .from(tableName)
      .update(payload)
      .eq('id', id)
      .select('*');

    if (isMissingTableError(error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (error) {
      const msg = formatSupabaseError(error, tableName);
      console.error(`Failed to update "${tableName}" record ${id}:`, msg);
      return { record: null, error: msg };
    }

    resolvedMilkFormulaTable = tableName;
    const savedRow = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return {
      record: savedRow ? normalizeMilkFormulaRow(savedRow) : null,
      roundedForInt2: roundDecimalsToInt2,
    };
  }

  return { record: null, error: `Unable to update "${resolvedMilkFormulaTable}" record ${id}.` };
}

export async function deleteMilkFormulaRecordsByIds(ids: number[]): Promise<{ error?: string }> {
  if (ids.length === 0) return {};
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  for (const tableName of candidates) {
    const { error } = await supabase.from(tableName).delete().in('id', ids);
    if (!error) {
      resolvedMilkFormulaTable = tableName;
      return {};
    }
    if (!isMissingTableError(error)) {
      const msg = formatSupabaseError(error, tableName);
      console.error(`Failed to delete "${tableName}" records:`, msg);
      return { error: msg };
    }
  }

  return { error: `Unable to delete from "${resolvedMilkFormulaTable}".` };
}

export function subscribeToMilkFormula(handlers: {
  onUpsert: (record: MilkFormulaTableRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('milk-formula-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: resolvedMilkFormulaTable,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeMilkFormulaRow(payload.new));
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

function isMissingColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === 'PGRST204' || error.code === '42703') return true;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes('could not find the') && combined.includes('column');
}

/**
 * Pre-coded persistence for profile AlarmPreferences in `public."appConfig"`
 * (`remark = 'alarm_settings'`). Gracefully returns `columnsMissing: true` if
 * the user has not yet added the alarm-settings columns to `public."appConfig"`.
 */
export async function upsertAppConfigAlarmSettingsRecord(
  existingId: number | null,
  input: NewMilkFormulaTableRecordInput
): Promise<{
  record: MilkFormulaTableRecord | null;
  columnsMissing?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const tableName = resolvedMilkFormulaTable || MILK_FORMULA_TABLE;
  const payload: Record<string, unknown> = {
    name: toNullableText(input.name),
    profile_id: resolveNumericProfileId(input.profile_id),
    remark: 'alarm_settings',
    default_alarm_sound: toNullableText(input.default_alarm_sound),
    default_alarm_volume: toNullableSmallInt(input.default_alarm_volume),
    default_snooze_minutes: toNullableSmallInt(input.default_snooze_minutes),
    quiet_hours_enabled: toNullableBool(input.quiet_hours_enabled),
    quiet_hours_start: normalizeAlarmTimeForPg(input.quiet_hours_start),
    quiet_hours_end: normalizeAlarmTimeForPg(input.quiet_hours_end),
    quiet_hours_mode: toNullableText(input.quiet_hours_mode),
    auto_cleanup_enabled: toNullableBool(input.auto_cleanup_enabled),
    auto_cleanup_hours: toNullableSmallInt(input.auto_cleanup_hours),
  };

  if (existingId !== null) {
    const { data, error } = await supabase
      .from(tableName)
      .update(payload)
      .eq('id', existingId)
      .select('*');

    if (error) {
      if (isMissingColumnError(error)) {
        return { record: null, columnsMissing: true };
      }
      return { record: null, error: formatSupabaseError(error, tableName) };
    }
    const row = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return { record: row ? normalizeMilkFormulaRow(row) : null };
  }

  const res = await supabase.from(tableName).insert([payload]).select('*');
  const row = Array.isArray(res.data)
    ? (res.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!res.error && row) {
    return { record: normalizeMilkFormulaRow(row) };
  }
  if (isMissingColumnError(res.error)) {
    return { record: null, columnsMissing: true };
  }
  if (res.error?.code === '23502') {
    const retryPayload = {
      ...payload,
      profile_id: isNotNullColumnError(res.error, 'profile_id')
        ? (payload.profile_id ?? 0)
        : payload.profile_id,
    };
    const rowInput = isNotNullColumnError(res.error, 'id')
      ? { id: nextFallbackId(), ...retryPayload }
      : retryPayload;
    const retryRes = await supabase.from(tableName).insert([rowInput]).select('*');
    const retryRow = Array.isArray(retryRes.data)
      ? (retryRes.data[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!retryRes.error && retryRow) {
      return { record: normalizeMilkFormulaRow(retryRow) };
    }
    if (isMissingColumnError(retryRes.error)) {
      return { record: null, columnsMissing: true };
    }
    return { record: null, error: formatSupabaseError(retryRes.error, tableName) };
  }

  return { record: null, error: formatSupabaseError(res.error, tableName) };
}

/**
 * Persistence for GrowthFormulaConfig (`growthSmooth`, `growthDays`, `velocityDays`)
 * in `public."appConfig"`.
 * - If `existingId` is provided and `preserveExistingRowMeta` is true, updates ONLY
 *   the three growth formula columns so an existing row (e.g. `milk_formula_config`)
 *   keeps its own remark and formula values intact.
 * - Otherwise writes a dedicated `remark = 'growth_formula_config'` row.
 */
export async function upsertAppConfigGrowthFormulaRecord(
  existingId: number | null,
  input: {
    name?: string | null;
    profile_id?: string | number | null;
    growthSmooth: string | null;
    growthDays: number | null;
    velocityDays: number | null;
  },
  options: { preserveExistingRowMeta?: boolean } = {}
): Promise<{
  record: MilkFormulaTableRecord | null;
  columnsMissing?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const tableName = resolvedMilkFormulaTable || MILK_FORMULA_TABLE;
  const { preserveExistingRowMeta = false } = options;

  const buildPayload = (
    useLowercaseCols: boolean,
    nonNullProfileId = false
  ): Record<string, unknown> => {
    const smoothCol = useLowercaseCols ? 'growthsmooth' : 'growthSmooth';
    const growthDaysCol = useLowercaseCols ? 'growthdays' : 'growthDays';
    const velocityDaysCol = useLowercaseCols ? 'velocitydays' : 'velocityDays';

    const core: Record<string, unknown> = {
      [smoothCol]: toNullableText(input.growthSmooth),
      [growthDaysCol]: toNullableSmallInt(input.growthDays),
      [velocityDaysCol]: toNullableSmallInt(input.velocityDays),
    };

    if (existingId !== null && preserveExistingRowMeta) {
      return core;
    }

    const numericProfileId = resolveNumericProfileId(input.profile_id);
    return {
      name: toNullableText(input.name),
      profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
      remark: 'growth_formula_config',
      ...core,
    };
  };

  let useLowercaseCols = false;
  let nonNullProfileId = false;
  let explicitId = false;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const payload = buildPayload(useLowercaseCols, nonNullProfileId);

    if (existingId !== null) {
      const { data, error } = await supabase
        .from(tableName)
        .update(payload)
        .eq('id', existingId)
        .select('*');

      if (!error) {
        const row = Array.isArray(data)
          ? (data[0] as Record<string, unknown> | undefined)
          : undefined;
        return { record: row ? normalizeMilkFormulaRow(row) : null };
      }

      if (isMissingColumnError(error)) {
        if (!useLowercaseCols) {
          useLowercaseCols = true;
          continue;
        }
        return { record: null, columnsMissing: true };
      }

      return { record: null, error: formatSupabaseError(error, tableName) };
    }

    const rowInput = explicitId ? { id: nextFallbackId(), ...payload } : payload;
    const res = await supabase.from(tableName).insert([rowInput]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      return { record: normalizeMilkFormulaRow(row) };
    }

    if (isMissingColumnError(res.error)) {
      if (!useLowercaseCols) {
        useLowercaseCols = true;
        continue;
      }
      return { record: null, columnsMissing: true };
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    return { record: null, error: formatSupabaseError(res.error, tableName) };
  }

  return { record: null, error: `Unable to save growth formula config to "${tableName}".` };
}

// ============================================================================
// ALARMS TABLE CRUD + REALTIME (`public.alarms`)
// ============================================================================

function normalizeAlarmTimeForUi(rawTime: unknown): string | null {
  if (rawTime === null || rawTime === undefined) return null;
  const trimmed = String(rawTime).trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return trimmed;
  const hh = String(Math.max(0, Math.min(23, parseInt(match[1], 10)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, parseInt(match[2], 10)))).padStart(2, '0');
  return `${hh}:${mm}`;
}

function normalizeAlarmTimeForPg(rawTime: string | null | undefined): string | null {
  if (!rawTime) return null;
  const trimmed = rawTime.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return trimmed;
  const hh = String(Math.max(0, Math.min(23, parseInt(match[1], 10)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, parseInt(match[2], 10)))).padStart(2, '0');
  const ss = match[3] ? String(Math.max(0, Math.min(59, parseInt(match[3], 10)))).padStart(2, '0') : '00';
  return `${hh}:${mm}:${ss}`;
}

function normalizeIsoTimestamp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeAlarmVolume(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeAlarmRow(raw: Record<string, unknown>): AlarmRecord {
  const rawProfileId = raw.profile_id ?? raw.profileID;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  const rawVolume = raw.alarmVolume ?? raw.alarmvolume ?? raw.alarm_volume;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
    alarm_time: normalizeAlarmTimeForUi(raw.alarm_time),
    alarm_label:
      raw.alarm_label !== null && raw.alarm_label !== undefined ? String(raw.alarm_label) : null,
    alarm_sound:
      raw.alarm_sound !== null && raw.alarm_sound !== undefined ? String(raw.alarm_sound) : null,
    alarmVolume: normalizeAlarmVolume(rawVolume),
    status: raw.status !== null && raw.status !== undefined ? String(raw.status) : null,
    alarm_date:
      raw.alarm_date !== null && raw.alarm_date !== undefined
        ? String(raw.alarm_date).slice(0, 10)
        : null,
    repeat_rule:
      raw.repeat_rule !== null && raw.repeat_rule !== undefined ? String(raw.repeat_rule) : null,
    category:
      raw.category !== null && raw.category !== undefined ? String(raw.category) : null,
    snooze_minutes: toNullablePositiveOrFiniteFloat(raw.snooze_minutes),
    last_triggered_at:
      raw.last_triggered_at !== null && raw.last_triggered_at !== undefined
        ? String(raw.last_triggered_at)
        : null,
  };
}

export async function fetchAlarmRecords(): Promise<AlarmRecord[] | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(ALARMS_TABLE)
    .select('*')
    .order('alarm_date', { ascending: true, nullsFirst: true })
    .order('alarm_time', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    // Fallback ordering if alarm_date doesn't exist in an older environment
    if (isMissingColumnError(error)) {
      const retry = await supabase
        .from(ALARMS_TABLE)
        .select('*')
        .order('alarm_time', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });
      if (!retry.error) {
        return ((retry.data as Record<string, unknown>[]) ?? []).map(normalizeAlarmRow);
      }
    }
    console.error(
      'Failed to fetch "alarms" records from Supabase:',
      formatSupabaseError(error, ALARMS_TABLE)
    );
    return null;
  }

  return ((data as Record<string, unknown>[]) ?? []).map(normalizeAlarmRow);
}

export async function insertAlarmRecord(
  input: NewAlarmRecordInput
): Promise<{ record: AlarmRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const buildPayload = (
    nonNullProfileId = false,
    volumeColumn: 'alarmVolume' | 'alarmvolume' | null = 'alarmVolume'
  ): Record<string, unknown> => {
    const numericProfileId = resolveNumericProfileId(input.profile_id);
    const resolvedVolume =
      normalizeAlarmVolume(input.alarmVolume) ?? APP_CONFIG.alarms.defaultVolume;
    const base: Record<string, unknown> = {
      name: toNullableText(input.name),
      remark: toNullableText(input.remark),
      profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
      alarm_time: normalizeAlarmTimeForPg(input.alarm_time),
      alarm_label: toNullableText(input.alarm_label),
      alarm_sound: toNullableText(input.alarm_sound) ?? APP_CONFIG.alarms.defaultSound,
      status: toNullableText(input.status) ?? APP_CONFIG.alarms.defaultStatus,
      alarm_date: toNullableDate(input.alarm_date),
      repeat_rule: toNullableText(input.repeat_rule) ?? APP_CONFIG.alarms.defaultRepeatRule,
      category: toNullableText(input.category) ?? APP_CONFIG.alarms.defaultCategory,
      snooze_minutes: toNullableSmallInt(
        input.snooze_minutes ?? APP_CONFIG.alarms.defaultSnoozeMinutes
      ),
      last_triggered_at: normalizeIsoTimestamp(input.last_triggered_at),
    };
    if (volumeColumn) {
      base[volumeColumn] = resolvedVolume;
    }
    return base;
  };

  let activeVolumeCol: 'alarmVolume' | 'alarmvolume' | null = 'alarmVolume';
  let res = await supabase.from(ALARMS_TABLE).insert([buildPayload(false, activeVolumeCol)]).select('*');

  if (res.error && isMissingColumnError(res.error)) {
    activeVolumeCol = 'alarmvolume';
    res = await supabase.from(ALARMS_TABLE).insert([buildPayload(false, activeVolumeCol)]).select('*');
    if (res.error && isMissingColumnError(res.error)) {
      activeVolumeCol = null;
      res = await supabase.from(ALARMS_TABLE).insert([buildPayload(false, null)]).select('*');
    }
  }

  const row = Array.isArray(res.data)
    ? (res.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!res.error && row) {
    return { record: normalizeAlarmRow(row) };
  }

  if (res.error?.code === '23502') {
    const needsNonNullProfile = isNotNullColumnError(res.error, 'profile_id');
    const needsExplicitId = isNotNullColumnError(res.error, 'id') || !needsNonNullProfile;
    const retryPayload = buildPayload(needsNonNullProfile, activeVolumeCol);
    const retryRowInput = needsExplicitId
      ? { id: nextFallbackId(), ...retryPayload }
      : retryPayload;

    const retryRes = await supabase.from(ALARMS_TABLE).insert([retryRowInput]).select('*');
    const retryRow = Array.isArray(retryRes.data)
      ? (retryRes.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!retryRes.error && retryRow) {
      return { record: normalizeAlarmRow(retryRow) };
    }
    return {
      record: null,
      error: retryRes.error
        ? formatSupabaseError(retryRes.error, ALARMS_TABLE)
        : 'Saved to "alarms", but no row was returned. Run `select public.sync_app_table_access();` in Supabase SQL Editor.',
    };
  }

  if (!res.error && !row) {
    return {
      record: null,
      error:
        'Saved to "alarms", but no row was returned. Add SELECT/INSERT RLS policies on "alarms" in Supabase (run `select public.sync_app_table_access();`).',
    };
  }

  return { record: null, error: formatSupabaseError(res.error, ALARMS_TABLE) };
}

export async function updateAlarmRecord(
  id: number,
  updates: NewAlarmRecordInput
): Promise<{ record: AlarmRecord | null; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const buildUpdatePayload = (
    volumeColumn: 'alarmVolume' | 'alarmvolume' | null = 'alarmVolume'
  ): Record<string, unknown> => {
    const payload: Record<string, unknown> = {};
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
    if ('alarm_time' in updates) payload.alarm_time = normalizeAlarmTimeForPg(updates.alarm_time);
    if ('alarm_label' in updates) payload.alarm_label = toNullableText(updates.alarm_label);
    if ('alarm_sound' in updates) payload.alarm_sound = toNullableText(updates.alarm_sound);
    if ('alarmVolume' in updates && volumeColumn) {
      payload[volumeColumn] =
        normalizeAlarmVolume(updates.alarmVolume) ?? APP_CONFIG.alarms.defaultVolume;
    }
    if ('status' in updates) payload.status = toNullableText(updates.status);
    if ('alarm_date' in updates) payload.alarm_date = toNullableDate(updates.alarm_date);
    if ('repeat_rule' in updates) payload.repeat_rule = toNullableText(updates.repeat_rule);
    if ('category' in updates) payload.category = toNullableText(updates.category);
    if ('snooze_minutes' in updates) payload.snooze_minutes = toNullableSmallInt(updates.snooze_minutes);
    if ('last_triggered_at' in updates) {
      payload.last_triggered_at = normalizeIsoTimestamp(updates.last_triggered_at);
    }
    return payload;
  };

  let { data, error } = await supabase
    .from(ALARMS_TABLE)
    .update(buildUpdatePayload('alarmVolume'))
    .eq('id', id)
    .select('*');

  if (error && 'alarmVolume' in updates && isMissingColumnError(error)) {
    const retryLower = await supabase
      .from(ALARMS_TABLE)
      .update(buildUpdatePayload('alarmvolume'))
      .eq('id', id)
      .select('*');
    data = retryLower.data;
    error = retryLower.error;
    if (error && isMissingColumnError(error)) {
      const retryWithout = await supabase
        .from(ALARMS_TABLE)
        .update(buildUpdatePayload(null))
        .eq('id', id)
        .select('*');
      data = retryWithout.data;
      error = retryWithout.error;
    }
  }

  if (error) {
    const msg = formatSupabaseError(error, ALARMS_TABLE);
    console.error(`Failed to update "alarms" record ${id}:`, msg);
    return { record: null, error: msg };
  }

  const savedRow = Array.isArray(data)
    ? (data[0] as Record<string, unknown> | undefined)
    : undefined;
  return { record: savedRow ? normalizeAlarmRow(savedRow) : null };
}

export async function deleteAlarmRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(ALARMS_TABLE).delete().eq('id', id);
  if (error) {
    const msg = formatSupabaseError(error, ALARMS_TABLE);
    console.error(`Failed to delete "alarms" record ${id}:`, msg);
    return { error: msg };
  }
  return {};
}

export async function deleteAlarmRecordsByIds(ids: number[]): Promise<{ error?: string }> {
  if (ids.length === 0) return {};
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await supabase.from(ALARMS_TABLE).delete().in('id', ids);
  if (error) {
    const msg = formatSupabaseError(error, ALARMS_TABLE);
    console.error('Failed to bulk-delete "alarms" records:', msg);
    return { error: msg };
  }
  return {};
}

export function subscribeToAlarms(handlers: {
  onUpsert: (record: AlarmRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('alarms-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: ALARMS_TABLE,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeAlarmRow(payload.new));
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

