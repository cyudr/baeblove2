import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  supabase,
  NOTES_TABLE,
} from '../supabase';
import { deleteKeepingCopy } from '../recentlyDeleted';
import type {
  NoteRecord,
  NewNoteRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  fetchAllTableRowsPaginated,
  formatSupabaseError,
  nextFallbackId,
  normalizeNoteRow,
  toNullableInt,
  toNullableText,
} from './shared';

// Moved out of careTablesStorage.ts with the code unchanged.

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

  const { error } = await deleteKeepingCopy(NOTES_TABLE, id);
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
