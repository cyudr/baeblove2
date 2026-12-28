import { useSyncExternalStore } from 'react';
import { confirmDelete } from './deleteConfirm';

/**
 * Delete with Undo instead of "Are you sure?" (round 3 review, P1). The row disappears at once;
 * the real delete runs after a few seconds unless Undo is tapped. If the app is closed before
 * then, nothing is deleted (the safe side: no data is ever lost by accident).
 */
export interface PendingAction {
  key: string;
  label: string;
  expiresAt: number;
  /** Word shown before the label in the Undo bar; "Deleted" when left out. */
  verb?: string;
}

const UNDO_MS = 6000;
let pending: PendingAction[] = [];
const timers = new Map<string, { id: number; run: () => void }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function finish(key: string) {
  timers.delete(key);
  pending = pending.filter((p) => p.key !== key);
  emit();
}

/**
 * Hides `key` now and runs `run` after the undo window. A second call for the same key is ignored.
 * A real delete (no `verb`) first asks for confirmation (owner, Dec 17 2026); Undo still works after.
 * `detail`: extra line in that confirmation, for example what else is deleted with it.
 */
export function deleteWithUndo(key: string, label: string, run: () => void, verb?: string, detail?: string) {
  if (timers.has(key)) return;
  if (!verb) {
    void confirmDelete(label, detail).then((ok) => {
      if (ok) scheduleWithUndo(key, label, run);
    });
    return;
  }
  scheduleWithUndo(key, label, run, verb);
}

function scheduleWithUndo(key: string, label: string, run: () => void, verb?: string) {
  if (timers.has(key)) return;
  const id = window.setTimeout(() => {
    const t = timers.get(key);
    finish(key);
    t?.run();
  }, UNDO_MS);
  timers.set(key, { id, run });
  pending = [...pending.filter((p) => p.key !== key), { key, label, expiresAt: Date.now() + UNDO_MS, verb }];
  emit();
}

export function undo(key: string) {
  const t = timers.get(key);
  if (t) window.clearTimeout(t.id);
  finish(key);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** True while a delete waits in the undo window (closing or reloading the app now would drop it). */
export function hasPendingDeletes(): boolean {
  return timers.size > 0;
}

export function usePendingDeletes(): PendingAction[] {
  return useSyncExternalStore(subscribe, () => pending, () => pending);
}

/** True while `key` waits in the undo window (hide that row). */
export function useIsPendingDelete(): (key: string) => boolean {
  const list = usePendingDeletes();
  return (key: string) => list.some((p) => p.key === key);
}
