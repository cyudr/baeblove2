import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';

/**
 * Keeps track of the tables whose last read for the screens got no answer from the database (weak
 * signal, or the phone paused the app halfway), and asks for just those again until they are in.
 * Without this, one lost read left its cards empty until the app was opened anew.
 *
 * offlineQueue.ts reports every read marked with SCREEN_READ_HEADER; useDataRefresh.ts reloads.
 */

/** Marks a read that fills the screens. Taken off again before the request leaves the device. */
export const SCREEN_READ_HEADER = 'x-bae-screen-read';

/** Asks useCareTable.ts to read its table again; `detail.tables` = only these (left out = all). */
export const RELOAD_TABLES_EVENT = 'bae:reload-tables';

const cfg = APP_CONFIG.storage.reads;
let unfinished: readonly string[] = [];
const listeners = new Set<() => void>();

function change(next: readonly string[]) {
  unfinished = next;
  listeners.forEach((fn) => fn());
}

export function markReadUnfinished(table: string): void {
  if (!unfinished.includes(table)) change([...unfinished, table]);
}

export function markReadFinished(table: string): void {
  if (unfinished.includes(table)) change(unfinished.filter((t) => t !== table));
}

export const getUnfinishedReads = (): readonly string[] => unfinished;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useUnfinishedReads(): readonly string[] {
  return useSyncExternalStore(subscribe, getUnfinishedReads, getUnfinishedReads);
}

/** Answers that may be different a moment later; any other refusal is the table's real answer. */
export const isPassingRefusal = (status: number): boolean =>
  status >= 500 || status === 401 || status === 408 || status === 429;

const canAsk = () =>
  (typeof navigator === 'undefined' || navigator.onLine !== false) &&
  (typeof document === 'undefined' || document.visibilityState !== 'hidden');

let tryNow: (() => void) | null = null;

/** Reads what is missing straight away ("Try now"). */
export function retryUnfinishedReads(): void {
  tryNow?.();
}

/** Calls `reload` with the unfinished tables, with longer and longer pauses, until none is left. */
export function startUnfinishedRetry(reload: (tables: ReadonlySet<string>) => Promise<unknown>): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let tries = 0;
  let busy = false;
  let stopped = false;

  const run = async () => {
    timer = null;
    // Hidden or offline: coming back (below) starts again.
    if (stopped || busy || unfinished.length === 0 || !canAsk()) return;
    busy = true;
    tries += 1;
    try {
      await reload(new Set(unfinished));
    } catch {
      /* still unfinished: the next try follows */
    } finally {
      busy = false;
      plan();
    }
  };
  const plan = () => {
    if (unfinished.length === 0) {
      tries = 0;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    } else if (!stopped && !busy && timer === null) {
      timer = setTimeout(() => void run(), cfg.retryDelaysMs[Math.min(tries, cfg.retryDelaysMs.length - 1)]);
    }
  };
  const restart = () => {
    if (!canAsk()) return;
    tries = 0;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    plan();
  };

  tryNow = () => {
    if (timer !== null) clearTimeout(timer);
    void run();
  };
  const unsubscribe = subscribe(plan);
  if (typeof window !== 'undefined') {
    window.addEventListener('online', restart);
    window.addEventListener('focus', restart);
    document.addEventListener('visibilitychange', restart);
  }
  plan();
  return () => {
    stopped = true;
    tryNow = null;
    unsubscribe();
    if (timer !== null) clearTimeout(timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', restart);
      window.removeEventListener('focus', restart);
      document.removeEventListener('visibilitychange', restart);
    }
  };
}
