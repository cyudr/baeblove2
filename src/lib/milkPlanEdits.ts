import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';
import type { MilkPlanEdit } from '../utils/milkPlan';

/**
 * Hand changes to the planned feeds on the Milk intake bar (today's remaining feeds and the
 * next-day forecast), per profile and day. Kept in localStorage on this device only.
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
  const rest = current.filter((e) => e.time !== edit.time && e.time !== replaceTime);
  setDayEdits(profileId, dateYmd, [...rest, edit]);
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
