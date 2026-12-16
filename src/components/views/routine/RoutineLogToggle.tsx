import React from 'react';
import { KindToggle } from '../../common/KindToggle';
import type { DataKind } from '../../../lib/dataKinds';
import type { QuickLogKind } from '../../../lib/quickLogIntent';

/** Kinds logged from the Routine tab, in the order of its log form, Rhythms and Records. */
export type RoutineLogKind = Extract<DataKind, 'milk' | 'meal' | 'diaper' | 'sleep' | 'medicine'>;

export const ROUTINE_LOG_KINDS: RoutineLogKind[] = ['milk', 'meal', 'diaper', 'sleep', 'medicine'];

/** The quick log request that opens each kind's own form. */
export const ROUTINE_LOG_OPENS: Record<RoutineLogKind, QuickLogKind> = {
  milk: 'feed',
  meal: 'meal',
  diaper: 'diaper',
  sleep: 'sleep-past',
  medicine: 'medicine',
};

interface RoutineLogToggleProps {
  selected: RoutineLogKind[];
  /** Meals are offered from about six months, or once one has been logged. */
  mealsOffered: boolean;
  onToggle: (kind: RoutineLogKind) => void;
}

/**
 * "What to log" at the top of every Routine form (milk, meal and diaper sheet, sleep, medicine):
 * the same chips in the same order, so tapping another kind hands over to that kind's form.
 */
export const RoutineLogToggle: React.FC<RoutineLogToggleProps> = ({ selected, mealsOffered, onToggle }) => (
  <KindToggle
    label="What to log"
    className="flex-wrap"
    dense
    items={ROUTINE_LOG_KINDS.filter((k) => k !== 'meal' || mealsOffered).map((kind) => ({ kind }))}
    selected={selected}
    onToggle={(kind) => onToggle(kind as RoutineLogKind)}
  />
);
