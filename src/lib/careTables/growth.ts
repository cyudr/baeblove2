import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  supabase,
  GROWTH_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import type {
  GrowthRecord,
  NewGrowthRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  fetchAllTableRowsPaginated,
  formatSupabaseError,
  isMissingColumnError,
  isNotNullColumnError,
  nextFallbackId,
  normalizeGrowthRow,
  resolveNumericProfileId,
  sortByDateTimeDesc,
  toNullableDate,
  toNullableFloat,
  toNullableText,
  toNullableTime,
} from './shared';

// Moved out of careTablesStorage.ts with the code unchanged.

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

  const { error } = await deleteKeepingCopy(GROWTH_TABLE, id);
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
