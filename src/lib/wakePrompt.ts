import { useSyncExternalStore } from 'react';
import type { RunningSleep } from './sleepTimerStore';

/**
 * A feed or diaper logged while a sleep timer runs usually means baby woke up and the timer was
 * forgotten (owner, Dec 27 2026). The form tells this store, and the Asleep pill asks about it.
 */
export type UpEventKind = 'feed' | 'diaper';

export interface UpEvent {
  profileId: string;
  kind: UpEventKind;
  atMs: number;
  caregiver: string;
}

/** Events can be typed a little ahead of the clock: the form's time has no seconds. */
const AHEAD_MS = 60_000;

/** The event to ask about: it lies inside the running sleep. */
export const isInsideSleep = (event: UpEvent, running: RunningSleep | null, nowMs: number): boolean =>
  running !== null && event.atMs > running.startMs && event.atMs <= nowMs + AHEAD_MS;

/** Of two events in the same sleep the earlier one is when baby was up first. */
export const earlierEvent = (a: UpEvent | null, b: UpEvent): UpEvent =>
  a && a.profileId === b.profileId && a.atMs <= b.atMs ? a : b;

let pending: UpEvent | null = null;
const listeners = new Set<() => void>();
const set = (next: UpEvent | null) => {
  pending = next;
  listeners.forEach((l) => l());
};

/** Called after a feed or diaper is saved; does nothing unless it falls inside the running sleep. */
export function noteBabyUp(event: UpEvent, running: RunningSleep | null) {
  const now = Date.now();
  if (!isInsideSleep(event, running, now)) return;
  // An event left over from an earlier sleep is not compared with.
  const earlier = pending && isInsideSleep(pending, running, now) ? pending : null;
  set(earlierEvent(earlier, event));
}

export const clearBabyUp = () => set(null);

export function useBabyUp(): UpEvent | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
    () => pending
  );
}
