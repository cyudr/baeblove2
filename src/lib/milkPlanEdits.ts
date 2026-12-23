import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';
import { withAddedFeed, withoutAddedFeed, type MilkPlanEdit, type NumberedSlot } from '../utils/milkPlan';
import { sharedSlotChanged } from './sharedState';

/**
 * Hand changes to the planned feeds on the Milk intake bar (today's remaining feeds and the
 * next-day forecast), per profile and day. Kept in localStorage (works offline) and shared with
 * the family's other devices through `active_timers` (timer_type 'milk_plan', one row per
 * profile, `state` = the days' changes), see hooks/useSharedStateSync.ts.
 */
type Stored = Record<string, Record<string, MilkPlanEdit[]>>;

const EMPTY: Record<string, MilkPlanEdit[]> = {};
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cache: Stored = {};

function key(): string {
  return APP_CONFIG.feeding.milkPlanEdits.storageKey;
}

function readAll(): Stored {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key());
  } catch {
    raw = null;
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Stored) : {};
    cache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    cache = {};
  }
  return cache;
}

/** Shared-state slot id of a profile's plan changes. */
export function milkPlanSlotId(profileId: string): string {
  return `milk-plan:${profileId}`;
}

type DayEdits = Record<string, MilkPlanEdit[]>;

/** A profile's changes as shared with other devices; null when there are none. */
export function readProfilePlan(profileId: string): DayEdits | null {
  const days = readAll()[profileId];
  return days && Object.keys(days).length > 0 ? days : null;
}

/** Checks a plan that came from the database. */
export function parseProfilePlan(raw: unknown): DayEdits | null {
  if (!raw || typeof raw !== 'object') return null;
  const days: DayEdits = {};
  for (const [d, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Array.isArray(list)) continue;
    const edits = list
      .map((e) => (e && typeof e === 'object' ? (e as Record<string, unknown>) : null))
      .filter((e): e is Record<string, unknown> => e !== null && typeof e.time === 'string' && Number.isFinite(Number(e.ml)))
      .map((e) => ({
        time: String(e.time).slice(0, 5),
        ml: Number(e.ml),
        ...(Number.isFinite(Number(e.savedAt)) && Number(e.savedAt) > 0 ? { savedAt: Number(e.savedAt) } : {}),
        ...(Number.isInteger(Number(e.seq)) && Number(e.seq) > 0 ? { seq: Number(e.seq) } : {}),
        ...(e.added === true ? { added: true } : {}),
      }));
    if (edits.length > 0) days[d] = edits;
  }
  return Object.keys(days).length > 0 ? days : null;
}

/** Takes over a profile's plan from another device (does not send it back). */
export function adoptRemotePlan(profileId: string, value: DayEdits | null) {
  const next: Stored = { ...readAll() };
  if (value) next[profileId] = value;
  else delete next[profileId];
  writeAll(next);
}

function writeAll(next: Stored) {
  try {
    window.localStorage.setItem(key(), JSON.stringify(next));
  } catch {
    // Storage full or blocked: the change lasts until the page reloads.
    cacheRaw = undefined;
    cache = next;
  }
  listeners.forEach((l) => l());
}

function todayMinus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Saves the day's changes for a profile (old days are dropped on the way). */
function setDayEdits(profileId: string, dateYmd: string, edits: MilkPlanEdit[]) {
  const all = readAll();
  const oldest = todayMinus(APP_CONFIG.feeding.milkPlanEdits.keepDays);
  const days: Record<string, MilkPlanEdit[]> = {};
  for (const [d, list] of Object.entries(all[profileId] ?? {})) {
    if (d >= oldest && d !== dateYmd && Array.isArray(list) && list.length > 0) days[d] = list;
  }
  if (edits.length > 0) days[dateYmd] = [...edits].sort((a, b) => a.time.localeCompare(b.time));
  const next: Stored = { ...all };
  if (Object.keys(days).length > 0) next[profileId] = days;
  else delete next[profileId];
  writeAll(next);
  sharedSlotChanged(milkPlanSlotId(profileId));
}

/**
 * Sets one planned feed. `replaceTime` is the time of the change being edited (null for a
 * suggested feed); a change already at the new time is replaced too.
 */
export function saveMilkPlanEdit(
  profileId: string,
  dateYmd: string,
  replaceTime: string | null,
  edit: MilkPlanEdit
) {
  const current = readAll()[profileId]?.[dateYmd] ?? [];
  const rest = current.filter(
    (e) => e.time !== edit.time && e.time !== replaceTime && (edit.seq === undefined || e.seq !== edit.seq)
  );
  setDayEdits(profileId, dateYmd, [...rest, { ...edit, savedAt: edit.savedAt ?? Date.now() }]);
}

/**
 * Adds an extra planned feed, or changes one added before (`replaceSeq` = its feed number).
 * `slots` are the day's planned feeds as shown, `nextNumber` the number of the day's next feed.
 */
export function saveAddedFeed(
  profileId: string,
  dateYmd: string,
  feed: { time: string; ml: number },
  slots: NumberedSlot[],
  nextNumber: number,
  replaceSeq: number | null = null
) {
  const current = readAll()[profileId]?.[dateYmd] ?? [];
  const edit = { ...feed, savedAt: Date.now() };
  setDayEdits(profileId, dateYmd, withAddedFeed(current, edit, dateYmd, slots, nextNumber, replaceSeq));
}

/** Takes an added feed out again. */
export function removeAddedFeed(profileId: string, dateYmd: string, seq: number) {
  setDayEdits(profileId, dateYmd, withoutAddedFeed(readAll()[profileId]?.[dateYmd] ?? [], seq));
}

/** Takes one change back, so the suggested feeds fill that time again. */
export function removeMilkPlanEdit(profileId: string, dateYmd: string, time: string) {
  const current = readAll()[profileId]?.[dateYmd] ?? [];
  setDayEdits(profileId, dateYmd, current.filter((e) => e.time !== time));
}

/** Takes back every change for the day. */
export function clearMilkPlanDay(profileId: string, dateYmd: string) {
  setDayEdits(profileId, dateYmd, []);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === key()) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The changes per day (YYYY-MM-DD) for one profile; follows other tabs on this device too. */
export function useMilkPlanEdits(profileId: string | null | undefined): Record<string, MilkPlanEdit[]> {
  const all = useSyncExternalStore(subscribe, readAll, () => cache);
  return (profileId ? all[profileId] : undefined) ?? EMPTY;
}
