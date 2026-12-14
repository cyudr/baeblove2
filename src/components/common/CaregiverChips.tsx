import React from 'react';
import { APP_CONFIG } from '../../appConfig';

interface CaregiverChipsProps {
  value: string;
  onChange: (value: string) => void;
  /** Names already used in past entries; shown after the default presets. */
  knownNames?: string[];
  placeholder?: string;
  disabled?: boolean;
}

/**
 * One-tap caregiver picker: default presets (Mum, Dad) plus names from past
 * entries as chips, and a text box for any other name.
 */
export const CaregiverChips: React.FC<CaregiverChipsProps> = ({
  value,
  onChange,
  knownNames = [],
  placeholder = 'Other…',
  disabled = false,
}) => {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...APP_CONFIG.ui.caregiverPresets, ...knownNames]) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  const selected = names.find((n) => n.toLowerCase() === value.trim().toLowerCase()) ?? null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {names.map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange(selected === n ? '' : n)}
          aria-pressed={selected === n}
          className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            selected === n
              ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
          }`}
        >
          {n}
        </button>
      ))}
      <input
        type="text"
        value={selected ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label="Caregiver name"
        className="flex-1 min-w-[100px] px-3 h-9 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-full focus:outline-hidden focus:border-emerald-500 disabled:opacity-50"
      />
    </div>
  );
};
