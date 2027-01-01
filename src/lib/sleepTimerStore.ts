import { APP_CONFIG } from '../appConfig';
import { announceStorageChange, sharedSlotChanged } from './sharedState';
import { timerDraftEnded, timerDraftProgress, type DraftEnd } from './timerDrafts';

/**
 * Running sleep timer per profile, kept in localStorage so it survives refresh and a locked phone,
 * and mirrored to the `active_timers` table so other devices see it (see sharedState.ts).
 */
export type SleepType = 'nap' | 'night';

export interface RunningSleep {
  startMs: number;
  type: SleepType;
  /** Where baby is sleeping, picked on the Sleep sub tab while the timer runs (owner ask Dec 19 2026). */
  place?: string;
  /** The saved sleep this timer carries on with (timerResume.ts): saving changes that record. */
  resumeOf?: number;
}

export function readTimers(): Record<string, RunningSleep> {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.sleep.timerStorageKey);
    const parsed = raw ? (JSON.parse(raw) as Record<string, RunningSleep>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readTimer(profileId: string | undefined): RunningSleep | null {
  return profileId ? readTimers()[profileId] ?? null : null;
}

export const sleepSlotId = (profileId: string) => `sleep:${profileId}`;

function storeTimer(profileId: string, value: RunningSleep | null) {
  const all = readTimers();
  if (value) all[profileId] = value;
  else delete all[profileId];
  try {
    window.localStorage.setItem(APP_CONFIG.sleep.timerStorageKey, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the timer still runs until the page reloads.
  }
}

/**
 * Starts, changes or clears the timer on this device. Also keeps the run's draft record
 * (timerDrafts.ts): `end` says why a cleared timer ended (saved, reset, finish later).
 */
export function writeTimer(profileId: string, value: RunningSleep | null, end: DraftEnd = { status: 'discarded' }) {
  const before = readTimer(profileId);
  storeTimer(profileId, value);
  sharedSlotChanged(sleepSlotId(profileId));
  // Same-page listeners (the floating Asleep pill, the Activity card) update at once.
  announceStorageChange(APP_CONFIG.sleep.timerStorageKey);
  if (value) {
    if (!before || before.startMs !== value.startMs || before.type !== value.type || before.place !== value.place) {
      const fields: Record<string, string> = { type: value.type };
      if (value.place !== undefined) fields.place = value.place;
      timerDraftProgress('sleep', profileId, { startedAtMs: value.startMs, state: value, fields });
    }
  } else if (before) {
    timerDraftEnded('sleep', profileId, end);
  }
}

/** Takes over the timer another device started, stopped or reset. */
export function adoptRemoteTimer(profileId: string, value: RunningSleep | null) {
  storeTimer(profileId, value);
  announceStorageChange(APP_CONFIG.sleep.timerStorageKey);
}
