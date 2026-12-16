import React, { useState } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { isPresetUnit } from '../../lib/doseUnits';

const chip = (active: boolean) =>
  `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-rose-700 border-rose-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;

/**
 * Medicine unit chips (mL, µL, mg, drops, tablets) plus "Others", where the parent types the
 * unit from the label. A saved unit that is not a chip opens under "Others" as it was saved.
 */
export const DoseUnitPicker: React.FC<{ value: string; onChange: (unit: string) => void }> = ({ value, onChange }) => {
  const [otherOpen, setOtherOpen] = useState(() => !isPresetUnit(value));
  const showOther = otherOpen || !isPresetUnit(value);
  return (
    <div>
      <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Unit</div>
      <div className="flex flex-wrap gap-1.5">
        {APP_CONFIG.medicine.doseUnits.map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => {
              setOtherOpen(false);
              onChange(u);
            }}
            className={chip(!showOther && value === u)}
          >
            {u}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setOtherOpen(true);
            if (isPresetUnit(value)) onChange('');
          }}
          className={chip(showOther)}
        >
          Others
        </button>
      </div>
      {showOther && (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Unit on the label, for example sachets"
          aria-label="Other unit"
          maxLength={20}
          className="mt-1.5 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-rose-500"
        />
      )}
    </div>
  );
};
