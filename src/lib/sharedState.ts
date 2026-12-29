/**
 * Shares small pieces of "live" state between devices: the running sleep timer, the nursing
 * timers and the milk stash bottle plan. Each piece stays in localStorage exactly as before
 * (so it works instantly and offline) and is mirrored to one database row. The newest change
 * wins; a timer saved or reset on one phone disappears on the others.
 *
 * Tables: `active_timers` (one row per profile and timer kind) and `bottle_plans`.
 * If a table is missing in Supabase the sharing is skipped quietly and nothing else changes.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import { supabase } from './supabase';

type Row = Record<string, unknown>;

export interface SharedSlot<T> {
  /** Unique name on this device, for example `sleep:<profile id>`. */
  id: string;
  table: string;
  /** bigint profile id of the row, or null for state that belongs to the whole family. */
  profileId: number | null;
  /** `active_timers.timer_type`; leave out for tables with one row per profile. */
  timerType?: string;
  /** Current value on this device; null when there is nothing (no timer running). */
  read: () => T | null;
  /** Take over a value from another device. Must not call `sharedSlotChanged`. */
  write: (value: T | null) => void;
  toRow: (value: T) => Row;
  fromRow: (row: Row) => T | null;
  /** Send a value that was already here before sharing existed (timers yes, default plans no). */
  pushUntracked: boolean;
}

interface Meta {
  /** When the value last changed on this device (ms). */
  stamp: number;
  /** True once that change is in the database (or came from it). */
  pushed: boolean;
}

const cfg = APP_CONFIG.storage.sharedState;
const slots = new Map<string, SharedSlot<unknown>>();
const unavailableTables = new Set<string>();
const channels = new Map<string, RealtimeChannel>();
const pushTimers = new Map<string, number>();
let listening = false;

function readMeta(): Record<string, Meta> {
  try {
    const raw = window.localStorage.getItem(cfg.syncStorageKey);
    const parsed = raw ? (JSON.parse(raw) as Record<string, Meta>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setMeta(id: string, meta: Meta | null) {
  const all = readMeta();
  if (meta) all[id] = meta;
  else delete all[id];
  try {
    window.localStorage.setItem(cfg.syncStorageKey, JSON.stringify(all));
  } catch {
    /* storage blocked: sharing simply retries later */
  }
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

function tableMissing(error: { code?: string | null; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  return /could not find the table|does not exist/i.test(error.message ?? '');
}

/** Narrows a query to the slot's row(s). Typed loosely: the Supabase builder types are too deep to pass through a generic. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function scoped(q: any, slot: SharedSlot<unknown>): any {
  let out = slot.profileId === null ? q.is('profile_id', null) : q.eq('profile_id', slot.profileId);
  if (slot.timerType) out = out.eq('timer_type', slot.timerType);
  return out;
}

async function fetchRow(slot: SharedSlot<unknown>): Promise<{ row: Row | null } | null> {
  if (!supabase) return null;
  const { data, error } = (await scoped(supabase.from(slot.table).select('*'), slot)
    .order('updated_at', { ascending: false })
    .limit(1)) as { data: Row[] | null; error: { code?: string | null; message?: string } | null };
  if (error) {
    if (tableMissing(error)) unavailableTables.add(slot.table);
    return null;
  }
  return { row: ((data ?? [])[0] as Row | undefined) ?? null };
}

/** Checks of the same table that start together share one read of the table (it holds a handful of rows). */
const tableReads = new Map<string, Promise<Row[] | null>>();

function readTableOnce(table: string): Promise<Row[] | null> {
  const waiting = tableReads.get(table);
  if (waiting) return waiting;
  const read = (async (): Promise<Row[] | null> => {
    // Let every check that starts in this turn join before the request leaves.
    await Promise.resolve();
    tableReads.delete(table);
    if (!supabase) return null;
    const { data, error } = (await supabase
      .from(table)
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(cfg.tableReadLimit)) as { data: Row[] | null; error: { code?: string | null; message?: string } | null };
    if (error) {
      if (tableMissing(error)) unavailableTables.add(table);
      return null;
    }
    const rows = data ?? [];
    // More rows than expected: the answer may be cut short, so each slot asks for its own row.
    return rows.length >= cfg.tableReadLimit ? null : rows;
  })();
  tableReads.set(table, read);
  return read;
}

function rowMatchesSlot(row: Row, slot: SharedSlot<unknown>): boolean {
  const rowProfile = row.profile_id === null || row.profile_id === undefined ? null : Number(row.profile_id);
  if (rowProfile !== slot.profileId) return false;
  return !slot.timerType || row.timer_type === slot.timerType;
}

/** The slot's newest row, read together with the other slots of its table when possible. */
async function fetchRowShared(slot: SharedSlot<unknown>): Promise<{ row: Row | null } | null> {
  const rows = await readTableOnce(slot.table);
  if (unavailableTables.has(slot.table)) return null;
  if (!rows) return fetchRow(slot);
  return { row: rows.find((row) => rowMatchesSlot(row, slot)) ?? null };
}

/** One push at a time per slot: a change to one timer can start a check of every other timer, and two
 * pushes of the same slot at once could both find no row and insert it twice. */
const pushing = new Map<string, Promise<void>>();

function pushSlot(slot: SharedSlot<unknown>, knownRow?: Row | null): Promise<void> {
  const before = pushing.get(slot.id);
  // A push that waited for another one reads the row again: the earlier push may have made it.
  const run = before ? before.then(() => pushSlotNow(slot)) : pushSlotNow(slot, knownRow);
  const done = run.catch(() => {}).finally(() => {
    if (pushing.get(slot.id) === done) pushing.delete(slot.id);
  });
  pushing.set(slot.id, done);
  return run;
}

async function pushSlotNow(slot: SharedSlot<unknown>, knownRow?: Row | null): Promise<void> {
  if (!supabase || !isOnline() || unavailableTables.has(slot.table)) return;
  const meta = readMeta()[slot.id] ?? { stamp: Date.now(), pushed: false };
  const value = slot.read();
  if (value === null) {
    const { error } = (await scoped(supabase.from(slot.table).delete(), slot)) as {
      error: { code?: string | null; message?: string } | null;
    };
    if (tableMissing(error)) unavailableTables.add(slot.table);
    if (!error) setMeta(slot.id, { stamp: meta.stamp, pushed: true });
    return;
  }
  let existing = knownRow;
  if (existing === undefined) {
    const found = await fetchRow(slot);
    if (!found) return;
    existing = found.row;
  }
  const body: Row = { ...slot.toRow(value), updated_at: new Date(meta.stamp).toISOString() };
  const { error } = existing
    ? await supabase.from(slot.table).update(body).eq('id', existing.id as number)
    : await supabase
        .from(slot.table)
        .insert({ ...body, profile_id: slot.profileId, ...(slot.timerType ? { timer_type: slot.timerType } : {}) });
  if (tableMissing(error)) unavailableTables.add(slot.table);
  // Only mark as sent if nothing changed here while the request was on its way.
  if (!error && (readMeta()[slot.id]?.stamp ?? meta.stamp) === meta.stamp) {
    setMeta(slot.id, { stamp: meta.stamp, pushed: true });
  }
}

async function reconcile(slot: SharedSlot<unknown>): Promise<void> {
  if (!supabase || !isOnline() || unavailableTables.has(slot.table)) return;
  const found = await fetchRowShared(slot);
  if (!found || slots.get(slot.id) !== slot) return;
  const row = found.row;
  const local = slot.read();
  const meta = readMeta()[slot.id];

  if (row) {
    const remoteStamp = Date.parse(String(row.updated_at ?? '')) || 0;
    const localIsNewer = Boolean(meta) && !meta.pushed && meta.stamp > remoteStamp;
    if (localIsNewer) return pushSlot(slot, row);
    if (meta && meta.pushed && meta.stamp === remoteStamp && local !== null) return;
    const remote = slot.fromRow(row);
    if (remote === null) return;
    setMeta(slot.id, { stamp: remoteStamp, pushed: true });
    if (JSON.stringify(remote) !== JSON.stringify(local)) slot.write(remote);
    return;
  }

  // Nothing in the database for this slot.
  if (local === null) return;
  if (meta?.pushed) {
    // It was shared before and is gone now: another device saved or reset it.
    setMeta(slot.id, { stamp: Date.now(), pushed: true });
    slot.write(null);
    return;
  }
  if (meta || slot.pushUntracked) {
    if (!meta) setMeta(slot.id, { stamp: Date.now(), pushed: false });
    await pushSlot(slot, null);
  }
}

/** Fetches the state shared by the other devices now, and is done when it has arrived. */
export async function refreshSharedState(): Promise<void> {
  await Promise.allSettled([...slots.values()].map((slot) => reconcile(slot)));
}

function reconcileAll() {
  slots.forEach((slot) => void reconcile(slot).catch(() => {}));
}

function ensureListening(table: string) {
  if (typeof window === 'undefined') return;
  if (!listening) {
    listening = true;
    window.addEventListener('online', reconcileAll);
    window.addEventListener('focus', reconcileAll);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reconcileAll();
    });
  }
  if (supabase && !channels.has(table)) {
    const channel = supabase
      .channel(`${table}-shared-state`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        slots.forEach((slot) => {
          if (slot.table === table) void reconcile(slot).catch(() => {});
        });
      })
      .subscribe();
    channels.set(table, channel);
  }
}

/** Starts sharing one piece of state. Returns a function that stops it. */
export function registerSharedSlot<T>(slot: SharedSlot<T>): () => void {
  const entry = slot as unknown as SharedSlot<unknown>;
  slots.set(slot.id, entry);
  ensureListening(slot.table);
  void reconcile(entry).catch(() => {});
  return () => {
    if (slots.get(slot.id) === entry) slots.delete(slot.id);
  };
}

/** Call after the value changed on this device (timer started, paused, reset, plan edited). */
export function sharedSlotChanged(id: string): void {
  if (typeof window === 'undefined') return;
  setMeta(id, { stamp: Date.now(), pushed: false });
  const pending = pushTimers.get(id);
  if (pending) window.clearTimeout(pending);
  pushTimers.set(
    id,
    window.setTimeout(() => {
      pushTimers.delete(id);
      const slot = slots.get(id);
      if (slot) void pushSlot(slot).catch(() => {});
    }, cfg.pushDelayMs)
  );
}

/** Tells listeners on this page that a localStorage key was changed by the sharing code. */
export function announceStorageChange(key: string): void {
  try {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  } catch {
    /* very old browsers: the next reload shows it */
  }
}
