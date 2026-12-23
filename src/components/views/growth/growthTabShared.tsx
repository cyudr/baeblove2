import React from 'react';
import type { BabyMeasurement, GrowthRecord, ImmunisationRecord } from '../../../types';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';

// Moved out of GrowthTabView.tsx with the code unchanged.

/** Kinds in the Growth Records toggle; several can be picked at once. */
export type HistoryKind = 'daily' | 'visits' | 'immunisation';

export type HistoryRow =
  | { kind: 'daily'; key: string; sortKey: string; row: GrowthRecord }
  | { kind: 'visit'; key: string; sortKey: string; m: BabyMeasurement }
  | { kind: 'immunisation'; key: string; sortKey: string; record: ImmunisationRecord };

/** Records toggle: each filter shown with its data kind's name, icon and colour. */
export const HISTORY_TOGGLE: Array<{ id: HistoryKind; kind: DataKind; label: string }> = [
  { id: 'daily', kind: 'growth', label: 'Measures' },
  { id: 'visits', kind: 'visit', label: 'Visits' },
  { id: 'immunisation', kind: 'immunisation', label: 'Vaccines' },
];

/** On baby profiles the weigh-in form is a bottom sheet like the other Growth forms; fetal profiles keep the card. */
export const GrowthSheetFrame: React.FC<{ sheet: boolean; onClose: () => void; children: React.ReactNode }> = ({
  sheet,
  onClose,
  children,
}) =>
  sheet ? (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Log measure"
    >
      {children}
    </div>
  ) : (
    <>{children}</>
  );

export const KindTile: React.FC<{ kind: DataKind }> = ({ kind }) => {
  const style = DATA_KINDS[kind];
  const Icon = style.icon;
  return (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
      <Icon className={`w-4 h-4 ${style.text}`} />
    </span>
  );
};

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function tempBadgeClasses(severity: 'low' | 'normal' | 'elevated' | 'fever'): string {
  switch (severity) {
    case 'normal':
      return 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'elevated':
      return 'bg-amber-100/80 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'fever':
      return 'bg-rose-100/80 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'low':
      return 'bg-sky-100/80 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
  }
}
