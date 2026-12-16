import { APP_CONFIG } from '../appConfig';
import { announceStorageChange, sharedSlotChanged } from './sharedState';

/**
 * Running sleep timer per profile, kept in localStorage so it survives refresh and a locked phone,
 * and mirrored to the `active_timers` table so other devices see it (see sharedState.ts).
 */
export type SleepType = 'nap' | 'night';

export interface RunningSleep {
  startMs: number;
  type: SleepType;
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

export function writeTimer(profileId: string, value: RunningSleep | null) {
  storeTimer(profileId, value);
  sharedSlotChanged(sleepSlotId(profileId));
}

/** Takes over the timer another device started, stopped or reset. */
export function adoptRemoteTimer(profileId: string, value: RunningSleep | null) {
  storeTimer(profileId, value);
  announceStorageChange(APP_CONFIG.sleep.timerStorageKey);
}
