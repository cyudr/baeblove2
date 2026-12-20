import React, { useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface StepperNumberFieldProps {
  label: string;
  unit: string;
  /** Typed text, '' = nothing entered. */
  value: string;
  onChange: (value: string) => void;
  /** −/+ step, also sets the decimals shown. */
  step: number;
  /** Value the first −/+ tap starts from when empty (for example the last one logged). */
  start?: number | null;
  /** Shown at the right end of the row (for example a result). */
  trailing?: React.ReactNode;
  /** When given, the unit is a button that switches units (for example g ⇄ kg). */
  onUnitToggle?: () => void;
  /** Name of the other unit, for the switch button's label. */
  otherUnit?: string;
}

function decimalsOf(step: number): number {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

/**
 * One-row number entry for small values (for example clothes weight): label, −, the number
 * (tap to type), +. No slider, so it takes a single row in a form.
 */
export const StepperNumberField: React.FC<StepperNumberFieldProps> = ({
  label,
  unit,
  value,
  onChange,
  step,
  start,
  trailing,
  onUnitToggle,
  otherUnit,
}) => {
  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const decimals = decimalsOf(step);
  const parsed = parseFloat(value);
  const current = Number.isFinite(parsed) ? parsed : null;
  const bump = (dir: 1 | -1) => {
    if (current === null) {
      // First tap starts at the last value logged, or one step up from 0.
      onChange(String(start && start > 0 ? start : dir > 0 ? step : 0));
      return;
    }
    const next = Math.max(0, Number((current + dir * step).toFixed(Math.max(decimals, 3))));
    onChange(String(next));
  };
  const btn =
    'w-9 h-9 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer';

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 shrink-0">
        {onUnitToggle ? label : `${label} (${unit})`}
      </span>
      <button type="button" onClick={() => bump(-1)} aria-label={`Less ${label}`} className={btn}>
        <Minus className="w-4 h-4" />
      </button>
      {typing ? (
        <input
          ref={inputRef}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setTyping(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              inputRef.current?.blur();
            }
          }}
          aria-label={`${label} (${unit})`}
          className="w-16 h-9 px-1 text-center text-sm font-bold font-mono bg-stone-50 dark:bg-stone-800 border border-emerald-500 text-stone-900 dark:text-white rounded-xl focus:outline-hidden"
        />
      ) : (
        <button
          type="button"
          onClick={() => setTyping(true)}
          aria-label={`Type ${label} with the keyboard`}
          className="w-16 h-9 px-1 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white cursor-pointer"
        >
          {current !== null ? value : <span className="text-stone-400 font-normal">0</span>}
        </button>
      )}
      <button type="button" onClick={() => bump(1)} aria-label={`More ${label}`} className={btn}>
        <Plus className="w-4 h-4" />
      </button>
      {onUnitToggle && (
        <button
          type="button"
          onClick={onUnitToggle}
          aria-label={`${label} in ${unit}, switch to ${otherUnit ?? 'other unit'}`}
          className="h-9 px-2 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer"
        >
          {unit}
          <span className="ml-0.5 text-stone-400 font-normal" aria-hidden>
            ⇄
          </span>
        </button>
      )}
      {trailing && <span className="ml-auto min-w-0 text-right">{trailing}</span>}
    </div>
  );
};
