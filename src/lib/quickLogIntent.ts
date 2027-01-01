import { useEffect, useRef } from 'react';

/**
 * Quick log from anywhere: the + button (or the Overview quick log row) asks for a form,
 * the app switches to the tab that owns it, and that tab opens its own form.
 * One form per thing, wherever the button was tapped.
 */
/** 'sleep' starts the timer, or opens "Woke up" while it runs. A past sleep is logged from the Activity card. */
/** 'feed' starts the feed timer with no form (Finish opens it); with `timer: false` (the + menu) it opens the form. */
/** 'fussy' starts its timer at once, or shows it while it runs. */
/** 'bath' and 'activity' open that sub tab of the Routine Activity card (and its Done form while a timer runs). */
export type QuickLogKind = 'feed' | 'diaper' | 'sleep' | 'bath' | 'activity' | 'fussy' | 'latch' | 'pump' | 'weight' | 'temperature' | 'visit' | 'medicine' | 'immunisation' | 'meal' | 'note';

/** Tab id (as App's navigateToTab understands it) that owns each kind. */
export const QUICK_LOG_TAB: Record<QuickLogKind, string> = {
  feed: 'routine',
  diaper: 'routine',
  sleep: 'routine',
  bath: 'routine',
  activity: 'routine',
  fussy: 'routine',
  latch: 'breastfeeding',
  pump: 'breastfeeding',
  weight: 'charts',
  temperature: 'charts',
  visit: 'charts',
  medicine: 'routine',
  immunisation: 'growth-health',
  meal: 'routine',
  note: 'journal',
};

let pending: QuickLogKind | null = null;
const listeners = new Set<() => void>();

let repeatRequested = false;
let timerRequested = true;

/**
 * Ask for a form. The caller also switches to QUICK_LOG_TAB[kind]. With `repeat`, the form opens
 * filled in from the last entry (long press on a log tile, round 3 review P3). `timer: false` opens
 * the feed form without starting its timer (the + menu, and finishing a feed that was timed earlier).
 */
export function requestQuickLog(kind: QuickLogKind, opts: { repeat?: boolean; timer?: boolean } = {}) {
  pending = kind;
  repeatRequested = Boolean(opts.repeat);
  timerRequested = opts.timer !== false;
  listeners.forEach((l) => l());
}

/** True once after a long-press request; the form owner then fills in the last entry. */
export function takeRepeatRequest(): boolean {
  const r = repeatRequested;
  repeatRequested = false;
  return r;
}

/** False once after a request that must not start a timer. */
export function takeTimerRequest(): boolean {
  const r = timerRequested;
  timerRequested = true;
  return r;
}

/**
 * Used by the tab that owns the forms: runs `handler` once for each request of one of `kinds`,
 * whether the request came before this tab mounted or while it is open.
 */
export function useQuickLogIntent(kinds: QuickLogKind[], handler: (kind: QuickLogKind) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = kinds.join(',');

  useEffect(() => {
    const own = key.split(',') as QuickLogKind[];
    const check = () => {
      if (pending && own.includes(pending)) {
        const kind = pending;
        pending = null;
        // Let the tab finish its first render before opening the form.
        window.requestAnimationFrame(() => handlerRef.current(kind));
      }
    };
    check();
    listeners.add(check);
    return () => {
      listeners.delete(check);
    };
  }, [key]);
}
