import React from 'react';
import { KindToggle } from '../../common/KindToggle';
import { QUICK_LOG_TAB, requestQuickLog, type QuickLogKind } from '../../../lib/quickLogIntent';

/** The forms behind Growth's Log button. Each one is its own sheet; this toggle switches between them. */
export type GrowthLogKind = 'growth' | 'visit' | 'medicine' | 'immunisation';

const ITEMS: { kind: GrowthLogKind; label?: string }[] = [
  { kind: 'growth', label: 'Weight' },
  { kind: 'visit' },
  { kind: 'medicine' },
  { kind: 'immunisation', label: 'Vaccine' },
];

const OPENS: Record<GrowthLogKind, QuickLogKind> = {
  growth: 'weight',
  visit: 'visit',
  medicine: 'medicine',
  immunisation: 'immunisation',
};

interface GrowthLogToggleProps {
  current: GrowthLogKind;
  /** Closes the sheet this toggle sits in, before the next form opens. */
  onLeave: () => void;
  /** Needed where the sheet can be open outside the Growth tab (the visit form). */
  onNavigateTab?: (tab: string) => void;
}

/**
 * "What to log" at the top of every Growth form, like the Routine log sheet: tapping another kind
 * swaps the form in place, so the Log button needs no menu.
 */
export const GrowthLogToggle: React.FC<GrowthLogToggleProps> = ({ current, onLeave, onNavigateTab }) => (
  <KindToggle
    label="What to log"
    className="flex-wrap"
    dense
    items={ITEMS}
    selected={[current]}
    onToggle={(kind) => {
      const next = kind as GrowthLogKind;
      if (next === current) return;
      onLeave();
      onNavigateTab?.(QUICK_LOG_TAB[OPENS[next]]);
      requestQuickLog(OPENS[next]);
    }}
  />
);
