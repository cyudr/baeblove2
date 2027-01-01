import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  supabase,
  NURSING_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import { toActiveZone } from '../gmtTimes';
import type {
  NursingRecord,
  NewNursingRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  fetchAllTableRowsPaginated,
  formatSupabaseError,
  isNotNullColumnError,
  isWholeNumberColumnError,
  nextFallbackId,
  resolveNumericProfileId,
  sortByDateTimeDesc,
  toNullableDate,
  toNullableMl,
  toNullablePositiveOrFiniteFloat,
  toNullableSmallInt,
  toNullableText,
  toNullableTime,
} from './shared';

// Moved out of careTablesStorage.ts with the code unchanged.

// ============================================================================
// NURSING TABLE CRUD + REALTIME (`public.nursing`)
// ============================================================================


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

export function normalizeNursingRow(saved: Record<string, unknown>): NursingRecord {
  const raw = toActiveZone('nursing', saved);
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

  const { error } = await deleteKeepingCopy(NURSING_TABLE, id);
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
