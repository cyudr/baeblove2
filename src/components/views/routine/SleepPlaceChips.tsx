import React, { useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { chipClass, inputClass } from './sleepStyles';

/**
 * Sleep place chips (APP_CONFIG.sleep.places) plus "Other" with a typed place.
 * Used in the sleep form and on the Sleep panel (timer). Tapping the picked chip clears it.
 */
export const SleepPlaceChips: React.FC<{ value: string; onChange: (place: string) => void }> = ({ value, onChange }) => {
  /** "Other" picked: the typed box shows even while it is empty. */
  const [otherOpen, setOtherOpen] = useState(false);
  const showOther = otherOpen || (!!value && !APP_CONFIG.sleep.places.includes(value));
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {APP_CONFIG.sleep.places.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={!showOther && value === p}
            onClick={() => {
              setOtherOpen(false);
              onChange(value === p ? '' : p);
            }}
            className={chipClass(!showOther && value === p)}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={showOther}
          onClick={() => {
            setOtherOpen(!showOther);
            onChange('');
          }}
          className={chipClass(showOther)}
        >
          Other
        </button>
      </div>
      {showOther && (
        <input
          type="text"
          value={value}
          autoFocus
          maxLength={APP_CONFIG.sleep.placeMaxLength}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Where did baby sleep"
          aria-label="Other sleep place"
          className={`${inputClass} mt-2`.replace('mt-1 ', '')}
        />
      )}
    </>
  );
};
