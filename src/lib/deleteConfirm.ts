import { useSyncExternalStore } from 'react';

/**
 * One "Confirm delete" pop-up for the whole app (owner, Dec 17 2026: deleting a record must ask for
 * confirmation, the same way editing does). Call `confirmDelete(label)`; it resolves true only when
 * the person ticks the box and taps Delete. `DeleteConfirmModal` (mounted once in App) shows it.
 */
export interface DeleteConfirmRequest {
  /** What is being deleted, for example "feed 08:30" or "growth entry 2026-12-01". */
  label: string;
  /** Optional extra line, for example what else goes with it. */
  detail?: string;
  resolve: (ok: boolean) => void;
}

let current: DeleteConfirmRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function confirmDelete(label: string, detail?: string): Promise<boolean> {
  // A second request while one is open cancels the first (only one pop-up at a time).
  current?.resolve(false);
  return new Promise<boolean>((resolve) => {
    const req: DeleteConfirmRequest = {
      label,
      detail,
      resolve: (ok) => {
        if (current === req) {
          current = null;
          emit();
        }
        resolve(ok);
      },
    };
    current = req;
    emit();
  });
}

/** Runs `run` only after the person confirms the delete. */
export function withDeleteConfirm(label: string, run: () => void, detail?: string): void {
  void confirmDelete(label, detail).then((ok) => {
    if (ok) run();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDeleteConfirmRequest(): DeleteConfirmRequest | null {
  return useSyncExternalStore(subscribe, () => current, () => current);
}
