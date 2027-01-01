import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../../appConfig';
import {
  supabase,
  ALARMS_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import { SCREEN_READ_HEADER } from '../unfinishedReads';
import type {
  AlarmRecord,
  NewAlarmRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  formatSupabaseError,
  isMissingColumnError,
  isNotNullColumnError,
  nextFallbackId,
  normalizeAlarmTimeForPg,
  normalizeAlarmTimeForUi,
  resolveNumericProfileId,
  toNullableDate,
  toNullablePositiveOrFiniteFloat,
  toNullableSmallInt,
  toNullableText,
} from './shared';

// Moved out of careTablesStorage.ts with the code unchanged.

// ============================================================================
// ALARMS TABLE CRUD + REALTIME (`public.alarms`)
// ============================================================================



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
    .setHeader(SCREEN_READ_HEADER, '1')
    .order('alarm_date', { ascending: true, nullsFirst: true })
    .order('alarm_time', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    // Fallback ordering if alarm_date doesn't exist in an older environment
    if (isMissingColumnError(error)) {
      const retry = await supabase
        .from(ALARMS_TABLE)
        .select('*')
        .setHeader(SCREEN_READ_HEADER, '1')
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

  const { error } = await deleteKeepingCopy(ALARMS_TABLE, id);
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
