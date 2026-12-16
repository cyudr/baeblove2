import React from 'react';
import { APP_CONFIG } from '../../appConfig';
import { splitCaregivers } from '../../utils/caregiver';
import { useApp } from '../../context/AppContext';

interface CaregiverChipsProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * One-tap caregiver picker: the family's caregiver list (Settings, Family) as chips,
 * and a text box for any other name. Several chips can be on at once; the
 * saved name then joins them, e.g. "Mum & Dad".
 */
export const CaregiverChips: React.FC<CaregiverChipsProps> = ({
  value,
  onChange,
  placeholder = 'Other…',
  disabled = false,
}) => {
  const { caregivers } = useApp();
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of caregivers) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  // Chips are on only when the whole value is made of presets.
  const parts = splitCaregivers(value).map((p) => p.toLowerCase());
  const allPresets = parts.length > 0 && parts.every((p) => names.some((n) => n.toLowerCase() === p));
  const selected = new Set(allPresets ? names.filter((n) => parts.includes(n.toLowerCase())) : []);
  const toggle = (n: string) => {
    const next = new Set(selected);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    onChange(names.filter((x) => next.has(x)).join(APP_CONFIG.ui.caregiverJoiner));
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {names.map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => toggle(n)}
          aria-pressed={selected.has(n)}
          className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            selected.has(n)
              ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
          }`}
        >
          {n}
        </button>
      ))}
      <input
        type="text"
        value={allPresets ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label="Caregiver name"
        className="flex-1 min-w-[6.25rem] px-3 h-9 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-full focus:outline-hidden focus:border-emerald-500 disabled:opacity-50"
      />
    </div>
  );
};
