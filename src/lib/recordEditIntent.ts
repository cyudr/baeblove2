import { useEffect, useRef } from 'react';
import type { ActivityRecord, BreastfeedingSession, HealthRecord, ImmunisationRecord, MealRecord, SleepRecord } from '../types';

/**
 * Lets a Records list (or Settings History) open the form that owns a record (data organisation
 * plan, Dec 2026): the list asks, and the card that owns the record (Sleep, Meals, Medicine,
 * Immunisations, Nursing) opens its own edit form. The caller handles the edit lock first.
 * A request made before the owning tab is open waits until that tab mounts.
 */
export type RecordEditTarget =
  | { kind: 'sleep'; record: SleepRecord }
  | { kind: 'activity'; record: ActivityRecord }
  | { kind: 'meal'; record: MealRecord }
  | { kind: 'medicine'; record: HealthRecord }
  | { kind: 'immunisation'; record: ImmunisationRecord }
  | { kind: 'nursing'; record: BreastfeedingSession };

type AnyRecord = RecordEditTarget['record'];

/** Tab id (as App's navigateToTab understands it) that owns each kind's edit form. */
export const RECORD_EDIT_TAB: Record<RecordEditTarget['kind'], string> = {
  sleep: 'routine',
  activity: 'routine',
  meal: 'routine',
  medicine: 'routine',
  immunisation: 'growth-health',
  nursing: 'breastfeeding',
};

let pending: RecordEditTarget | null = null;
const listeners = new Set<(target: RecordEditTarget) => boolean>();

export function requestRecordEdit(target: RecordEditTarget) {
  let handled = false;
  listeners.forEach((l) => {
    if (l(target)) handled = true;
  });
  // No form open for this kind yet: keep the request for the tab that is about to mount.
  pending = handled ? null : target;
}

export function useRecordEditIntent(kind: 'sleep', handler: (record: SleepRecord) => void): void;
export function useRecordEditIntent(kind: 'activity', handler: (record: ActivityRecord) => void): void;
export function useRecordEditIntent(kind: 'meal', handler: (record: MealRecord) => void): void;
export function useRecordEditIntent(kind: 'medicine', handler: (record: HealthRecord) => void): void;
export function useRecordEditIntent(kind: 'immunisation', handler: (record: ImmunisationRecord) => void): void;
export function useRecordEditIntent(kind: 'nursing', handler: (record: BreastfeedingSession) => void): void;
export function useRecordEditIntent(kind: RecordEditTarget['kind'], handler: (record: never) => void): void {
  const handlerRef = useRef(handler as (record: AnyRecord) => void);
  handlerRef.current = handler as (record: AnyRecord) => void;
  useEffect(() => {
    const listener = (target: RecordEditTarget) => {
      if (target.kind !== kind) return false;
      handlerRef.current(target.record);
      return true;
    };
    listeners.add(listener);
    if (pending && pending.kind === kind) {
      const target = pending;
      pending = null;
      // Let the tab finish its first render before opening the form.
      window.requestAnimationFrame(() => handlerRef.current(target.record));
    }
    return () => {
      listeners.delete(listener);
    };
  }, [kind]);
}
