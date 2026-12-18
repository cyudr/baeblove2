import React from 'react';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';

export interface KindToggleItem {
  kind: DataKind;
  /** Overrides the kind's own name, for example "All". */
  label?: string;
  count?: number;
}

interface KindToggleProps {
  items: KindToggleItem[];
  /** Kinds switched on. One for a single choice, several where kinds combine (milk and meal). */
  selected: DataKind[];
  onToggle: (kind: DataKind) => void;
  /** Name for screen readers, for example "What to log". */
  label: string;
  className?: string;
  /** Adds an "All" chip in front, for record lists. */
  all?: { selected: boolean; onSelect: () => void; count?: number };
  /** Slightly tighter chips, so four kinds fit one row in a phone-width sheet. */
  dense?: boolean;
}

/**
 * The kind toggle used at the top of log forms, chart cards and record cards: the same names,
 * order, icons and colours wherever a tab switches between kinds of data. Chips are 2rem tall
 * (Dec 2026, owner: sub tab toggles took too much space).
 */
export const KindToggle: React.FC<KindToggleProps> = ({ items, selected, onToggle, label, className = '', all, dense = false }) => (
  <div role="group" aria-label={label} className={`flex ${dense ? 'gap-1' : 'gap-1.5'} overflow-x-auto scrollbar-none ${className}`}>
    {all && (
      <button
        type="button"
        aria-pressed={all.selected}
        onClick={all.onSelect}
        className={`shrink-0 min-h-8 ${dense ? 'px-2.5' : 'px-3'} rounded-full text-xs font-bold border flex items-center ${dense ? 'gap-1' : 'gap-1.5'} transition-colors cursor-pointer ${
          all.selected
            ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
            : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
        }`}
      >
        <span>All</span>
        {all.count !== undefined && <span className="font-mono opacity-80">{all.count}</span>}
      </button>
    )}
    {items.map((item) => {
      const style = DATA_KINDS[item.kind];
      const Icon = style.icon;
      const on = selected.includes(item.kind);
      return (
        <button
          key={item.kind}
          type="button"
          aria-pressed={on}
          onClick={() => onToggle(item.kind)}
          className={`shrink-0 min-h-8 ${dense ? 'px-2.5' : 'px-3'} rounded-full text-xs font-bold border flex items-center ${dense ? 'gap-1' : 'gap-1.5'} transition-colors cursor-pointer ${
            on
              ? style.solid
              : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
          }`}
        >
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{item.label ?? style.label}</span>
          {item.count !== undefined && <span className="font-mono opacity-80">{item.count}</span>}
        </button>
      );
    })}
  </div>
);
