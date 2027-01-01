import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  supabase,
  ROUTINE_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import type {
  RoutineRecord,
  NewRoutineRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  fetchAllTableRowsPaginated,
  formatSupabaseError,
  isMissingColumnError,
  isNotNullColumnError,
  isWholeNumberColumnError,
  nextFallbackId,
  normalizeRoutineRow,
  resolveNumericProfileId,
  sortByDateTimeDesc,
  toNullableDate,
  toNullableDiaperLoadInt,
  toNullableInt,
  toNullableMl,
  toNullableText,
  toNullableTime,
} from './shared';

import { withTextureRemark } from '../../utils/stoolTexture';

// Moved out of careTablesStorage.ts with the code unchanged.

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

/**
 * `stool_texture` came later still. While that SQL has not been run the word is kept at the start of
 * the remark ("Watery stool"), so nothing picked in the form is lost. Found out on the first refused save.
 */
let textureColumnMissing = false;

function routineTexturePayload(input: NewRoutineRecordInput): Record<string, unknown> {
  if (!('stool_texture' in input)) return {};
  // An update that says nothing about the remark must not write over it.
  if (textureColumnMissing) return !('remark' in input) ? {} : { remark: toNullableText(withTextureRemark(input.remark, input.stool_texture)) };
  return { stool_texture: toNullableText(input.stool_texture) };
}

/** True once: the refused save named the texture column, so it is tried again without it. */
function isTextureColumnMissing(error: { message?: string; details?: string | null; code?: string | null } | null): boolean {
  if (textureColumnMissing || !isMissingColumnError(error)) return false;
  if (!`${error?.message ?? ''} ${error?.details ?? ''}`.includes('stool_texture')) return false;
  textureColumnMissing = true;
  return true;
}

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
    ...(input.stool_texture ? routineTexturePayload(input) : {}),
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
  if (isTextureColumnMissing(firstAttempt.error)) {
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
  if (isTextureColumnMissing(firstAttempt.error)) {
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
  Object.assign(payload, routineLinkPayload(updates), routineTexturePayload(updates));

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
  if (isTextureColumnMissing(error)) {
    delete payload.stool_texture;
    Object.assign(payload, routineTexturePayload(updates));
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

  const { error } = await deleteKeepingCopy(ROUTINE_TABLE, id);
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
