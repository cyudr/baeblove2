import { useEffect, useRef } from 'react';
import type { MealRecord, SleepRecord } from '../types';

/**
 * Lets a Records card open the form that owns a record (data organisation plan, Dec 2026):
 * the Routine Records list asks, and the Sleep or Meals card opens its own edit form.
 * The caller handles the edit lock first.
 */
export type RecordEditTarget = { kind: 'sleep'; record: SleepRecord } | { kind: 'meal'; record: MealRecord };

const listeners = new Set<(target: RecordEditTarget) => void>();

export function requestRecordEdit(target: RecordEditTarget) {
  listeners.forEach((l) => l(target));
}

export function useRecordEditIntent(kind: 'sleep', handler: (record: SleepRecord) => void): void;
export function useRecordEditIntent(kind: 'meal', handler: (record: MealRecord) => void): void;
export function useRecordEditIntent(kind: RecordEditTarget['kind'], handler: (record: never) => void): void {
  const handlerRef = useRef(handler as (record: SleepRecord | MealRecord) => void);
  handlerRef.current = handler as (record: SleepRecord | MealRecord) => void;
  useEffect(() => {
    const listener = (target: RecordEditTarget) => {
      if (target.kind === kind) handlerRef.current(target.record);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [kind]);
}
