import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../../appConfig';
import {
  supabase,
  SONGS_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import { SCREEN_READ_HEADER } from '../unfinishedReads';
import type {
  SongRecord,
  NewSongRecordInput,
  SongSaveResult,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  formatSupabaseError,
  isNotNullColumnError,
  nextFallbackId,
  resolveNumericProfileId,
  toNullableText,
} from './shared';
import { normalizeSongLabels } from '../songLabels';

// Moved out of careTablesStorage.ts with the code unchanged.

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
    labels: normalizeSongLabels(raw.labels),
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

/** The `labels` column is added by schema.sql part 8; until the owner runs it, songs save without. */
function isMissingSongsLabelsColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code !== 'PGRST204' && error.code !== '42703') return false;
  return `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase().includes('labels');
}

const LABELS_NOT_SAVED =
  'Song saved, but not its labels: the database needs the new "labels" column first (supabase/schema.sql, part 8).';

export async function fetchSongRecords(): Promise<SongRecord[] | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(SONGS_TABLE)
    .select('*')
    .setHeader(SCREEN_READ_HEADER, '1')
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
): Promise<SongSaveResult> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const resolvedVolume =
    normalizeSongVolume(input.volume) ?? APP_CONFIG.songs.defaultPlayerSettings.volume;
  let includeVolume = true;
  const labels = normalizeSongLabels(input.labels);
  let includeLabels = labels.length > 0;
  const savedResult = (row: Record<string, unknown>): SongSaveResult => ({
    record: normalizeSongRow(row),
    ...(labels.length > 0 && !includeLabels ? { warning: LABELS_NOT_SAVED } : {}),
  });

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
    if (includeLabels) payload.labels = labels;
    return payload;
  };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const payload = buildPayload(false);
    const res = await supabase.from(SONGS_TABLE).insert([payload]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      return savedResult(row);
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptSongsColumnFromError(res.error)) {
        continue;
      }
      if (includeVolume && isMissingSongsVolumeColumnError(res.error)) {
        includeVolume = false;
        continue;
      }
      if (includeLabels && isMissingSongsLabelsColumnError(res.error)) {
        includeLabels = false;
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
        return savedResult(retryRow);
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
): Promise<SongSaveResult> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  let includeVolume = 'volume' in updates;
  let includeLabels = 'labels' in updates;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const payload: Record<string, unknown> = {};
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('songName' in updates) payload.songName = toNullableText(updates.songName);
    if ('songURL' in updates) payload.songURL = toNullableText(updates.songURL);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if (includeVolume) {
      payload.volume =
        normalizeSongVolume(updates.volume) ?? APP_CONFIG.songs.defaultPlayerSettings.volume;
    }
    if (includeLabels) payload.labels = normalizeSongLabels(updates.labels);
    if ('profile_id' in updates) {
      payload[songsColumnMap.profileCol] = resolveNumericProfileId(updates.profile_id);
    }

    const warning = 'labels' in updates && !includeLabels ? { warning: LABELS_NOT_SAVED } : {};
    if (Object.keys(payload).length === 0) {
      return { record: null, ...warning };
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
      if (includeLabels && isMissingSongsLabelsColumnError(error)) {
        includeLabels = false;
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
    return { record: savedRow ? normalizeSongRow(savedRow) : null, ...warning };
  }

  return { record: null, error: `Unable to update "${SONGS_TABLE}" record ${id}.` };
}

export async function deleteSongRecord(id: number): Promise<{ error?: string }> {
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const { error } = await deleteKeepingCopy(SONGS_TABLE, id);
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
