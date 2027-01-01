import React from 'react';
import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import type { SubTab } from './tabGroups';

/** The sub tabs of a main tab, in one row under its title. */
export const SubTabRow: React.FC<{
  label: string;
  tabs: SubTab[];
  current: string;
  onSelect: (id: string) => void;
}> = ({ label, tabs, current, onSelect }) => (
  <div role="tablist" aria-label={label} className={SUB_TAB_TRACK.replace('bg-stone-100', 'bg-stone-200/80')}>
    {tabs.map((t) => (
      <button
        key={t.id}
        type="button"
        role="tab"
        aria-selected={current === t.id}
        onClick={() => onSelect(t.id)}
        className={subTabButton(current === t.id)}
      >
        {t.label}
      </button>
    ))}
  </div>
);
