import React from 'react';
import { KindToggle } from '../../common/KindToggle';
import type { DataKind } from '../../../lib/dataKinds';
import type { QuickLogKind } from '../../../lib/quickLogIntent';

/**
 * Kinds logged from the Routine tab, in the order of its log form, Rhythms and Records.
 * Feed holds milk and meals (its Milk / Meal / Both switch sits under this toggle).
 */
export type RoutineLogKind = Extract<DataKind, 'feed' | 'diaper' | 'sleep' | 'medicine'>;

export const ROUTINE_LOG_KINDS: RoutineLogKind[] = ['feed', 'diaper', 'sleep', 'medicine'];

/**
 * The quick log request that opens each kind's own form. Sleep starts the sleep timer (or opens
 * "Woke up" while one runs), like the Routine Sleep tile (owner, Dec 20 2026); a past sleep is
 * logged from the Activity card's "Log an activity" button.
 */
export const ROUTINE_LOG_OPENS: Record<RoutineLogKind, QuickLogKind> = {
  feed: 'feed',
  diaper: 'diaper',
  sleep: 'sleep',
  medicine: 'medicine',
};

interface RoutineLogToggleProps {
  selected: RoutineLogKind[];
  onToggle: (kind: RoutineLogKind) => void;
}

/**
 * "What to log" at the top of every Routine form (feed and diaper sheet, sleep, medicine):
 * the same chips in the same order, so tapping another kind hands over to that kind's form.
 */
export const RoutineLogToggle: React.FC<RoutineLogToggleProps> = ({ selected, onToggle }) => (
  <KindToggle
    label="What to log"
    className="flex-wrap"
    dense
    items={ROUTINE_LOG_KINDS.map((kind) => ({ kind }))}
    selected={selected}
    onToggle={(kind) => onToggle(kind as RoutineLogKind)}
  />
);
