import { APP_CONFIG } from '../appConfig';

/** Running sleep timer per profile, kept in localStorage so it survives refresh and a locked phone. */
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

export function writeTimer(profileId: string, value: RunningSleep | null) {
  const all = readTimers();
  if (value) all[profileId] = value;
  else delete all[profileId];
  try {
    window.localStorage.setItem(APP_CONFIG.sleep.timerStorageKey, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the timer still runs until the page reloads.
  }
}
