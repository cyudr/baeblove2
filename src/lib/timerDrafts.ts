/**
 * Timer drafts (Dec 2026). Every time a timer starts (sleep, bath, activity, fussy, feed, latch, pump)
 * an incomplete "draft" record is made in the `timer_drafts` table and kept up to date with the
 * timer's progress (start, pauses, clocks). It is closed when the real record is saved
 * (status 'completed', with the saved row's table and id) or when the timer is reset
 * ('discarded'). "Finish later" stops a timer and keeps its draft ('stopped'), so the log can be
 * completed afterwards from the Activity card. Rows are never deleted. A cancelled timer
 * ('discarded') can be taken up again for three days from Recently deleted (reopenTimerDraft).
 *
 * One draft per form and profile runs at a time (the slot), so different forms never mix.
 * Drafts live in localStorage first (instant, offline) and are sent to the database shortly after
 * each change. If the table is missing in Supabase, drafts stay on this device and nothing else
 * changes.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import { supabase } from './supabase';
import { getProfileNumericId } from './entriesStorage';

export type DraftForm = 'sleep' | 'bath' | 'activity' | 'fussy' | 'feed' | 'latch' | 'pump';
export type DraftStatus = 'running' | 'stopped' | 'completed' | 'discarded';

export interface TimerDraft {
  /** Made on the device that started the timer; unique in the table (`draft_key`). */
  key: string;
  form: DraftForm;
  /** bigint profile id, or null for the family's nursing timers. */
  profileId: number | null;
  status: DraftStatus;
  startedAtMs: number;
  endedAtMs: number | null;
  /** Time counted so far (for paused clocks, the counted time, not the wall-clock span). */
  durationSec: number | null;
  /** The timer's own state, exactly as its store keeps it. */
  state: unknown;
  /** Form fields known so far (sleep type, activity name, place ...). */
  fields: Record<string, unknown>;
  recordTable: string | null;
  /** Saved row's id, as text (tables use numbers or uuids). */
  recordId: string | null;
  name: string | null;
  updatedAtMs: number;
}

interface LocalDraft extends TimerDraft {
  /** Changed here and not yet in the database. */
  pending: boolean;
  /** For a draft this device never saw: close whatever draft runs in this slot in the database. */
  bySlot?: boolean;
}

export type DraftEnd =
  | { status: 'completed'; recordTable: string; recordId: string | number | null }
  | { status: 'discarded' }
  | { status: 'stopped'; endedAtMs: number; fields?: Record<string, unknown> };

export interface DraftProgress {
  startedAtMs: number;
  state: unknown;
  durationSec?: number | null;
  fields?: Record<string, unknown>;
}

const cfg = APP_CONFIG.timerDrafts;
/** Two drafts whose timers started this close together are the same run seen from two devices. */
const SAME_RUN_MS = 60_000;
const TABLE = APP_CONFIG.storage.tables.timerDrafts;

type Row = Record<string, unknown>;
type DbError = { code?: string | null; message?: string } | null;

let drafts: Record<string, LocalDraft> = load();
let snapshot: TimerDraft[] = Object.values(drafts);
const listeners = new Set<() => void>();
let tableMissing = false;
/** Last database refusal, as a short sentence (null after the next success). */
let lastError: string | null = null;
let pushTimer: number | null = null;
let pushing = false;
let channel: RealtimeChannel | null = null;
let listening = false;

function load(): Record<string, LocalDraft> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(cfg.storageKey);
    const parsed = raw ? (JSON.parse(raw) as Record<string, LocalDraft>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function save() {
  try {
    window.localStorage.setItem(cfg.storageKey, JSON.stringify(drafts));
  } catch {
    /* storage full or blocked: drafts still reach the database */
  }
  snapshot = Object.values(drafts);
  listeners.forEach((l) => l());
}

function newKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const numericProfile = (profileId: string | null): number | null =>
  profileId ? getProfileNumericId(profileId) : null;

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

function isMissing(error: DbError): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  return /could not find the table|does not exist/i.test(error.message ?? '');
}

/** The draft running in a slot on this device's list (null when none). */
function runningInSlot(form: DraftForm, profileId: number | null): LocalDraft | null {
  return (
    Object.values(drafts).find(
      (d) => d.form === form && d.profileId === profileId && d.status === 'running' && !d.bySlot
    ) ?? null
  );
}

function put(d: LocalDraft) {
  drafts = { ...drafts, [d.key]: d };
  save();
  schedulePush();
}

/**
 * A timer started, or changed while it runs (pause, resume, start moved, side switched).
 * Creates the slot's draft when there is none yet, else updates its progress.
 */
export function timerDraftProgress(form: DraftForm, profileId: string | null, progress: DraftProgress): void {
  if (typeof window === 'undefined') return;
  const pid = numericProfile(profileId);
  const now = Date.now();
  const current = runningInSlot(form, pid);
  put({
    key: current?.key ?? newKey(),
    form,
    profileId: pid,
    status: 'running',
    startedAtMs: progress.startedAtMs,
    endedAtMs: null,
    durationSec: progress.durationSec ?? current?.durationSec ?? null,
    state: progress.state,
    fields: { ...(current?.fields ?? {}), ...(progress.fields ?? {}) },
    recordTable: null,
    recordId: null,
    name: current?.name ?? null,
    updatedAtMs: now,
    pending: true,
  });
}

/** The timer in a slot ended: its record was saved, it was reset, or it was stopped to finish later. */
export function timerDraftEnded(form: DraftForm, profileId: string | null, end: DraftEnd): void {
  if (typeof window === 'undefined') return;
  const pid = numericProfile(profileId);
  const now = Date.now();
  const current = runningInSlot(form, pid);
  const base: LocalDraft = current ?? {
    // Started on a device whose draft never reached this one: close it in the database by slot.
    key: `slot-${newKey()}`,
    form,
    profileId: pid,
    status: 'running',
    startedAtMs: now,
    endedAtMs: null,
    durationSec: null,
    state: null,
    fields: {},
    recordTable: null,
    recordId: null,
    name: null,
    updatedAtMs: now,
    pending: true,
    bySlot: true,
  };
  put(applyEnd(base, end, now));
}

function applyEnd(d: LocalDraft, end: DraftEnd, now: number): LocalDraft {
  const next: LocalDraft = { ...d, status: end.status, updatedAtMs: now, pending: true };
  if (end.status === 'completed') {
    next.recordTable = end.recordTable;
    next.recordId = end.recordId === null || end.recordId === undefined ? null : String(end.recordId);
    next.endedAtMs = d.endedAtMs ?? now;
  } else if (end.status === 'stopped') {
    next.endedAtMs = end.endedAtMs;
    next.durationSec = Math.max(0, Math.round((end.endedAtMs - d.startedAtMs) / 1000));
    next.fields = { ...d.fields, ...(end.fields ?? {}) };
  } else {
    next.endedAtMs = d.endedAtMs ?? now;
  }
  return next;
}

/** Close a stopped (or orphaned) draft by its key: completed with the saved record, or discarded. */
export function closeTimerDraft(key: string, end: Exclude<DraftEnd, { status: 'stopped' }>): void {
  const d = drafts[key];
  if (!d) return;
  put(applyEnd(d, end, Date.now()));
}

/**
 * Takes a stopped or cancelled draft up again: 'running' just before its timer is started again
 * (timerResume.ts), so the timer keeps this draft, or 'stopped' to finish its log by hand.
 */
export function reopenTimerDraft(key: string, status: 'running' | 'stopped'): void {
  const d = drafts[key];
  if (!d) return;
  put({ ...d, status, endedAtMs: status === 'running' ? null : d.endedAtMs, updatedAtMs: Date.now(), pending: true });
}

/** A cancelled timer that Recently deleted still offers. */
export const isRecentlyCancelled = (d: TimerDraft, nowMs: number = Date.now()): boolean =>
  d.status === 'discarded' && nowMs - (d.endedAtMs ?? d.updatedAtMs) < APP_CONFIG.recentlyDeleted.keepDays * 86_400_000;

/** One draft by its key, as this device knows it. */
export function getTimerDraft(key: string): TimerDraft | null {
  return drafts[key] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------------------------

function toRow(d: LocalDraft): Row {
  return {
    draft_key: d.key,
    profile_id: d.profileId,
    form: d.form,
    status: d.status,
    started_at: new Date(d.startedAtMs).toISOString(),
    ended_at: d.endedAtMs !== null ? new Date(d.endedAtMs).toISOString() : null,
    duration_sec: d.durationSec !== null ? Math.round(d.durationSec) : null,
    state: d.state ?? null,
    fields: d.fields,
    record_table: d.recordTable,
    record_id: d.recordId,
    name: d.name,
    updated_at: new Date(d.updatedAtMs).toISOString(),
  };
}

const FORMS: DraftForm[] = ['sleep', 'bath', 'activity', 'fussy', 'feed', 'latch', 'pump'];
const STATUSES: DraftStatus[] = ['running', 'stopped', 'completed', 'discarded'];

function fromRow(row: Row): TimerDraft | null {
  const form = row.form as DraftForm;
  const status = row.status as DraftStatus;
  const startedAtMs = Date.parse(String(row.started_at ?? ''));
  if (!FORMS.includes(form) || !STATUSES.includes(status) || !Number.isFinite(startedAtMs)) return null;
  const ended = Date.parse(String(row.ended_at ?? ''));
  const profile = row.profile_id === null || row.profile_id === undefined ? null : Number(row.profile_id);
  return {
    key: String(row.draft_key ?? ''),
    form,
    profileId: profile !== null && Number.isFinite(profile) ? profile : null,
    status,
    startedAtMs,
    endedAtMs: Number.isFinite(ended) ? ended : null,
    durationSec: row.duration_sec === null || row.duration_sec === undefined ? null : Number(row.duration_sec),
    state: row.state ?? null,
    fields: row.fields && typeof row.fields === 'object' ? (row.fields as Record<string, unknown>) : {},
    recordTable: typeof row.record_table === 'string' ? row.record_table : null,
    recordId: row.record_id === null || row.record_id === undefined ? null : String(row.record_id),
    name: typeof row.name === 'string' ? row.name : null,
    updatedAtMs: Date.parse(String(row.updated_at ?? '')) || startedAtMs,
  };
}

function schedulePush() {
  if (typeof window === 'undefined') return;
  if (pushTimer !== null) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    pushTimer = null;
    void pushPending().catch(() => {});
  }, cfg.pushDelayMs);
}

function fail(error: DbError): false {
  lastError = tableMissing
    ? 'The timer_drafts table is not in the database yet.'
    : `The database refused the draft${error?.message ? `: ${error.message}` : '.'}`;
  console.warn('[timer drafts]', error);
  save();
  return false;
}

function noteSuccess() {
  if (lastError === null) return;
  lastError = null;
  save();
}

async function pushOne(d: LocalDraft): Promise<boolean> {
  if (!supabase) return false;
  // Close by slot: a draft started elsewhere that this device never loaded.
  if (d.bySlot) {
    let q = supabase.from(TABLE).update({
      status: d.status,
      ended_at: d.endedAtMs !== null ? new Date(d.endedAtMs).toISOString() : null,
      record_table: d.recordTable,
      record_id: d.recordId,
      updated_at: new Date(d.updatedAtMs).toISOString(),
    });
    q = d.profileId === null ? q.is('profile_id', null) : q.eq('profile_id', d.profileId);
    const { error } = (await q.eq('form', d.form).eq('status', 'running')) as { error: DbError };
    if (isMissing(error)) tableMissing = true;
    if (error) return fail(error);
    const rest = { ...drafts };
    delete rest[d.key];
    drafts = rest;
    save();
    return true;
  }

  let draft = d;
  // A running draft: if another device already keeps a draft for this same run (same start),
  // carry on with that one instead of making a second.
  if (d.status === 'running') {
    let q = supabase.from(TABLE).select('draft_key, started_at').eq('form', d.form).eq('status', 'running');
    q = d.profileId === null ? q.is('profile_id', null) : q.eq('profile_id', d.profileId);
    const { data, error } = (await q.order('started_at', { ascending: false }).limit(1)) as {
      data: Row[] | null;
      error: DbError;
    };
    if (isMissing(error)) tableMissing = true;
    if (error) return fail(error);
    const other = data?.[0];
    const otherKey = other?.draft_key ? String(other.draft_key) : null;
    const otherStart = Date.parse(String(other?.started_at ?? ''));
    const sameRun = Number.isFinite(otherStart) && Math.abs(otherStart - d.startedAtMs) <= SAME_RUN_MS;
    if (otherKey && otherKey !== d.key && sameRun && !drafts[otherKey]) {
      draft = { ...d, key: otherKey };
      const rest = { ...drafts };
      delete rest[d.key];
      drafts = { ...rest, [otherKey]: draft };
      save();
    }
  }

  const { error } = (await supabase.from(TABLE).upsert(toRow(draft), { onConflict: 'draft_key' })) as {
    error: DbError;
  };
  if (isMissing(error)) tableMissing = true;
  if (error) return fail(error);
  noteSuccess();
  const now = drafts[draft.key];
  // Only mark as sent when nothing changed here while the request was on its way.
  if (now && now.updatedAtMs === draft.updatedAtMs && now.status === draft.status) {
    drafts = { ...drafts, [draft.key]: { ...now, pending: false } };
    save();
  }
  return true;
}

async function pushPending(): Promise<void> {
  if (pushing || !supabase || tableMissing || !isOnline()) return;
  pushing = true;
  try {
    const queue = Object.values(drafts)
      .filter((d) => d.pending)
      .sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    for (const d of queue) {
      const ok = await pushOne(d);
      if (!ok) break;
    }
  } finally {
    pushing = false;
  }
  if (Object.values(drafts).some((d) => d.pending) && !tableMissing && isOnline()) {
    // Something changed while sending: send again after the usual pause.
    if (pushTimer === null) schedulePush();
  }
}

/** Loads the open (running or stopped) and recently cancelled drafts of a profile and the family's nursing drafts. */
async function refresh(profileId: number | null): Promise<void> {
  if (!supabase || tableMissing || !isOnline()) return;
  const read = async (statuses: DraftStatus[], changedSince?: string) => {
    let q = supabase!.from(TABLE).select('*').in('status', statuses);
    q = profileId === null ? q.is('profile_id', null) : q.or(`profile_id.eq.${profileId},profile_id.is.null`);
    if (changedSince) q = q.gte('updated_at', changedSince);
    return (await q.order('started_at', { ascending: false }).limit(cfg.loadLimit)) as { data: Row[] | null; error: DbError };
  };
  const since = new Date(Date.now() - APP_CONFIG.recentlyDeleted.keepDays * 86_400_000).toISOString();
  const [{ data, error }, cancelled] = await Promise.all([read(['running', 'stopped']), read(['discarded'], since)]);
  if (isMissing(error)) tableMissing = true;
  if (error || !data) return;
  const remote = new Map<string, TimerDraft>();
  [...data, ...(cancelled.data ?? [])].forEach((row) => {
    const d = fromRow(row);
    if (d && d.key) remote.set(d.key, d);
  });
  const next: Record<string, LocalDraft> = {};
  // Keep every change not yet sent; take the database's version of the rest.
  Object.values(drafts).forEach((d) => {
    if (d.pending) next[d.key] = d;
    else if (d.profileId !== null && d.profileId !== profileId) next[d.key] = d; // another profile's: not loaded now
    else if (cancelled.error && isRecentlyCancelled(d)) next[d.key] = d; // could not be read just now
  });
  remote.forEach((d, key) => {
    const mine = drafts[key];
    // Keep this device's copy when it is newer: the list may have been read before our last change
    // (for example a timer just saved) reached the database.
    if (next[key]?.pending || (mine && mine.updatedAtMs > d.updatedAtMs)) {
      if (mine) next[key] = mine;
      return;
    }
    next[key] = { ...d, pending: false };
  });
  // Closed drafts that are already sent need no local copy, apart from the ones just cancelled.
  Object.values(next).forEach((d) => {
    if (!d.pending && (d.status === 'completed' || (d.status === 'discarded' && !isRecentlyCancelled(d)))) delete next[d.key];
  });
  drafts = next;
  save();
}

let syncedProfile: number | null = null;

function syncNow() {
  void pushPending()
    .catch(() => {})
    .then(() => refresh(syncedProfile))
    .catch(() => {});
}

/** Starts sending and loading drafts for the open profile. Mounted once (useSharedStateSync). */
export function startTimerDraftSync(profileId: string | undefined): () => void {
  if (typeof window === 'undefined') return () => {};
  syncedProfile = profileId ? getProfileNumericId(profileId) : null;
  if (!listening) {
    listening = true;
    window.addEventListener('online', syncNow);
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncNow();
    });
    window.addEventListener('storage', (e) => {
      if (e.key !== cfg.storageKey) return;
      drafts = load();
      snapshot = Object.values(drafts);
      listeners.forEach((l) => l());
    });
  }
  if (supabase && !channel) {
    channel = supabase
      .channel(`${TABLE}-drafts`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, () => {
        void refresh(syncedProfile).catch(() => {});
      })
      .subscribe();
  }
  syncNow();
  return () => {};
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

export interface TimerDraftSlotStatus {
  /** 'saved': in the database; 'saving': waiting to be sent; 'device': kept on this device only. */
  state: 'saved' | 'saving' | 'device' | 'none';
  message: string | null;
}

/** Where the running draft of one timer stands, for a small line under the timer. */
export function useTimerDraftStatus(form: DraftForm, profileId: string | null | undefined): TimerDraftSlotStatus {
  const all = useTimerDrafts();
  const pid = profileId ? getProfileNumericId(profileId) : null;
  const d = all.find((x) => x.form === form && x.profileId === pid && x.status === 'running');
  if (!d) return { state: 'none', message: null };
  const local = d as LocalDraft;
  if (!local.pending) return { state: 'saved', message: null };
  if (!supabase || tableMissing || lastError || !isOnline()) {
    return {
      state: 'device',
      message: !isOnline() ? 'Offline: kept on this device until the connection is back.' : lastError ?? 'No database connection.',
    };
  }
  return { state: 'saving', message: null };
}

/** Every draft known on this device (running, stopped, and closed ones not yet sent). */
export function useTimerDrafts(): TimerDraft[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** For tests: every draft held here, with its local flags. */
export function __allTimerDraftsForTests(): Array<TimerDraft & { pending: boolean; bySlot?: boolean }> {
  return Object.values(drafts);
}

/** For tests: forget everything held in memory. */
export function __resetTimerDraftsForTests(): void {
  drafts = {};
  snapshot = [];
  tableMissing = false;
}

// ---------------------------------------------------------------------------------------------
// "Finish" a stopped draft from anywhere (Records card): the Activity card opens its form.
// ---------------------------------------------------------------------------------------------

let finishRequest: TimerDraft | null = null;
const finishListeners = new Set<() => void>();

export function requestDraftFinish(draft: TimerDraft): void {
  finishRequest = draft;
  finishListeners.forEach((l) => l());
}

/** The Activity card: runs `handler` for each Finish request, also one made before it mounted. */
export function useDraftFinishRequest(handler: (draft: TimerDraft) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const take = () => {
      if (!finishRequest) return;
      const d = finishRequest;
      finishRequest = null;
      ref.current(d);
    };
    take();
    finishListeners.add(take);
    return () => {
      finishListeners.delete(take);
    };
  }, []);
}
