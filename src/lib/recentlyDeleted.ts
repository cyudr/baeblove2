import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';
import { isMissingIdentity, restoredRow } from './deletedRows';
import { OFFLINE_SYNCED_EVENT } from './offlineQueue';
import { supabase } from './supabase';

/**
 * Recently deleted (owner, Jan 1 2027): a deleted record can be put back for three days.
 *
 * Just before a row is deleted, a copy of it, exactly as the database holds it, is saved as a row of
 * `entries` (entry type `deleted_record`), so every phone sees it and no new table is needed. Putting
 * it back inserts the same row with the same id, so what was linked to it is linked again. Copies
 * older than `APP_CONFIG.recentlyDeleted.keepDays` are removed when the list is read.
 *
 * Cancelled timers are not here: they are the `discarded` rows of timer_drafts (timerDrafts.ts).
 */
type Row = Record<string, unknown>;
type DbError = { message: string; details?: string | null; hint?: string | null; code?: string | null } | null;

export interface DeletedRecord {
  /** Unique name of this copy (`__entry_key`). */
  key: string;
  table: string;
  /** The row's id, as text. */
  id: string;
  deletedAtMs: number;
  /** The row as it was. */
  row: Row;
}

const cfg = APP_CONFIG.recentlyDeleted;
const ENTRIES = APP_CONFIG.storage.tables.entries;
const TYPE_PATH = 'payload->>__entry_type';
const KEY_PATH = 'payload->>__entry_key';
export const KEEP_MS = cfg.keepDays * 86_400_000;

let records: DeletedRecord[] = [];
const listeners = new Set<() => void>();
let started = false;

function set(next: DeletedRecord[]) {
  records = next;
  listeners.forEach((l) => l());
}

function fromEntry(raw: Row): DeletedRecord | null {
  let payload = raw.payload;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  const p = payload as { __entry_key?: unknown; data?: Partial<DeletedRecord> } | null;
  const d = p?.data;
  if (!p || !d || typeof d.table !== 'string' || !d.row || typeof d.row !== 'object') return null;
  const deletedAtMs = Number(d.deletedAtMs);
  return Number.isFinite(deletedAtMs)
    ? { key: String(p.__entry_key), table: d.table, id: String(d.id), deletedAtMs, row: d.row }
    : null;
}

/** Reads the kept copies, and removes the ones whose three days are over. */
export async function refreshRecentlyDeleted(): Promise<void> {
  if (!supabase) return;
  const { data, error } = (await supabase
    .from(ENTRIES)
    .select('payload')
    .eq(TYPE_PATH, cfg.entryType)
    .order('created_at', { ascending: false })
    .limit(cfg.loadLimit)) as { data: Row[] | null; error: DbError };
  if (error || !data) return;
  const all = data.map(fromEntry).filter((r): r is DeletedRecord => r !== null);
  const now = Date.now();
  set(all.filter((r) => now - r.deletedAtMs < KEEP_MS).sort((a, b) => b.deletedAtMs - a.deletedAtMs));
  const over = all.filter((r) => now - r.deletedAtMs >= KEEP_MS).map((r) => r.key);
  for (const key of over) await dropCopy(key);
}

async function dropCopy(key: string): Promise<DbError> {
  if (!supabase) return null;
  const { error } = (await supabase.from(ENTRIES).delete().eq(TYPE_PATH, cfg.entryType).eq(KEY_PATH, key)) as { error: DbError };
  return error;
}

/**
 * Deletes one row and keeps a copy for three days. When the copy cannot be saved the row is not
 * deleted, so a record is never lost. `error` is the database's own refusal.
 */
export async function deleteKeepingCopy(table: string, id: number): Promise<{ error: DbError }> {
  if (!supabase) return { error: { message: 'Supabase is not configured.' } };
  // Saved offline and still waiting to be sent: the queue drops it, there is no row to copy yet.
  if (id < 0) return (await supabase.from(table).delete().eq('id', id)) as { error: DbError };
  const found = (await supabase.from(table).select('*').eq('id', id).limit(1)) as { data: Row[] | null; error: DbError };
  if (found.error) return { error: found.error };
  const row = found.data?.[0];
  let copy: DeletedRecord | null = null;
  if (row) {
    const deletedAtMs = Date.now();
    copy = { key: `${cfg.entryType}:${table}:${id}:${deletedAtMs}`, table, id: String(id), deletedAtMs, row };
    const { error } = (await supabase.from(ENTRIES).insert({
      profile_id: '',
      payload: { __entry_key: copy.key, __entry_type: cfg.entryType, data: { table, id: copy.id, deletedAtMs, row } },
    })) as { error: DbError };
    if (error) return { error };
  }
  const { error } = (await supabase.from(table).delete().eq('id', id)) as { error: DbError };
  if (copy) {
    if (error) await dropCopy(copy.key);
    else set([copy, ...records.filter((r) => r.key !== copy.key)]);
  }
  return { error };
}

/** What was deleted together with a record because it belongs to it, for example the feed of a latch. */
function deletedWith(record: DeletedRecord): DeletedRecord[] {
  return records.filter(
    (r) =>
      r.key !== record.key &&
      Math.abs(r.deletedAtMs - record.deletedAtMs) <= cfg.togetherMs &&
      ((r.row.linked_table === record.table && String(r.row.linked_id) === record.id) ||
        (r.row.feed_table === record.table && String(r.row.feed_id) === record.id))
  );
}

async function putBack(record: DeletedRecord): Promise<{ id?: number; error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const row = restoredRow(record.row);
  let res = (await supabase.from(record.table).insert(row).select('id')) as { data: Row[] | null; error: DbError };
  if (isMissingIdentity(res.error)) {
    // This table gives every row its own number: the record comes back under a new one.
    const { id: _old, ...rest } = row;
    res = (await supabase.from(record.table).insert(rest).select('id')) as typeof res;
  }
  // 23505: the row is there already (put back on another phone).
  if (res.error && res.error.code !== '23505') return { error: res.error.message };
  await dropCopy(record.key);
  set(records.filter((r) => r.key !== record.key));
  return { id: Number(res.data?.[0]?.id ?? record.id) };
}

/** Puts a deleted record back, with what was deleted together with it, and reloads the lists. */
export async function restoreDeleted(record: DeletedRecord): Promise<{ id?: number; error?: string }> {
  const along = deletedWith(record);
  const res = await putBack(record);
  if (res.error) return res;
  let error: string | undefined;
  // Under a new number the old links would point at nothing, so those stay in the list.
  if (String(res.id) === record.id) for (const r of along) error = (await putBack(r)).error ?? error;
  window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT));
  return error ? { id: res.id, error: `Put back, but not what belongs to it: ${error}` } : res;
}

const refreshQuietly = () => void refreshRecentlyDeleted().catch(() => {});

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  refreshQuietly();
  window.addEventListener('focus', refreshQuietly);
  window.addEventListener('online', refreshQuietly);
  supabase
    ?.channel('recently-deleted')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: ENTRIES }, (change: { new: Row }) => {
      const type = (change.new.payload as { __entry_type?: unknown } | null)?.__entry_type;
      if (type === cfg.entryType) refreshQuietly();
    })
    .subscribe();
}

function subscribe(l: () => void) {
  listeners.add(l);
  start();
  return () => {
    listeners.delete(l);
  };
}

/** Every deleted record still kept, newest first (all profiles). */
export function useRecentlyDeleted(): DeletedRecord[] {
  return useSyncExternalStore(subscribe, () => records, () => records);
}
