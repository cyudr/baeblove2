import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Minus, Plus } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';

/** Slider range for one number. Typed values outside it stay valid; the slider moves to fit them. */
export interface SliderRange {
  /** Lowest and highest the slider reaches when there is no centre. */
  min: number;
  max: number;
  /** Slider step; the −/+ buttons use `buttonStep` or this. */
  step: number;
  buttonStep?: number;
  /** Centre the slider on this value (for example the last recorded weight), ± halfRange. */
  centre?: number | null;
  halfRange?: number;
}

interface SliderNumberFieldProps {
  label: string;
  unit: string;
  /** Typed text, '' = nothing entered (same as the form state it replaces). */
  value: string;
  onChange: (value: string) => void;
  range: SliderRange;
  /** Tailwind classes for the label colour and the slider accent. */
  labelClassName?: string;
  accentClassName?: string;
  /** Show '' as 0 (feed amounts) rather than a dash (measurements). */
  emptyIsZero?: boolean;
  /** Quick values shown as chips under the slider (for example common feed amounts). */
  suggestions?: readonly number[];
  /** One of the suggestions to mark as the suggested next amount (shown first, outlined). */
  highlight?: number | null;
  /** Words on that chip; default "suggested". */
  highlightLabel?: string;
  /** Extra content under the label row, above the slider (for example a timer). */
  children?: React.ReactNode;
  /** Called when the person changes the value themselves (slider, −/+, keyboard or chip). */
  onUserChange?: () => void;
  /**
   * Two rows instead of three: smaller boxes, no min/max row; "last …" moves into the label row.
   * Default since the owner asked for shorter forms (Dec 2026); pass false for the old layout.
   */
  compact?: boolean;
  /** Extra content at the right end of the label row (compact layouts). */
  labelExtra?: React.ReactNode;
}

function decimalsOf(step: number): number {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

function windowAround(range: SliderRange, centre: number | null): [number, number] {
  if (centre === null || range.halfRange === undefined) return [range.min, range.max];
  // Snap the ends to whole steps so every slider value is a round number.
  const steps = Math.round(range.halfRange / range.step);
  const mid = Math.round(centre / range.step);
  const lo = Math.max(0, mid - steps) * range.step;
  const d = decimalsOf(range.step);
  return [Number(lo.toFixed(d)), Number((lo + 2 * steps * range.step).toFixed(d))];
}

/**
 * A number set with a slider (one thumb drag on a phone) and −/+ buttons for fine steps.
 * Tapping the number opens the keyboard to type any value, also outside the slider's range.
 * Inside pop-ups the slider drag works because popupScrollLock lets range inputs through.
 */
export const SliderNumberField: React.FC<SliderNumberFieldProps> = ({
  label,
  unit,
  value,
  onChange,
  range,
  labelClassName = 'text-stone-700 dark:text-stone-300',
  accentClassName = 'accent-emerald-600',
  emptyIsZero = false,
  suggestions,
  highlight,
  highlightLabel,
  children,
  onUserChange,
  compact = true,
  labelExtra,
}) => {
  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const decimals = Math.max(decimalsOf(range.step), decimalsOf(range.buttonStep ?? range.step));
  const parsed = parseFloat(value);
  const has = Number.isFinite(parsed);
  const current = has ? parsed : null;

  // The slider window sits on the centre; a value outside it (typed, or −/+ past the end)
  // moves the window to that value, so a drag never makes the window jump.
  const [anchor, setAnchor] = useState<number | null>(range.centre ?? null);
  useEffect(() => setAnchor(range.centre ?? null), [range.centre]);
  let [lo, hi] = windowAround(range, anchor);
  if (anchor !== null && anchor > hi) hi = Math.ceil(anchor / range.step) * range.step;
  if (current !== null && (current < lo || current > hi)) {
    if (range.halfRange !== undefined) [lo, hi] = windowAround(range, current);
    else {
      lo = Math.min(lo, Math.floor(current / range.step) * range.step);
      hi = Math.max(hi, Math.ceil(current / range.step) * range.step);
    }
  }
  useEffect(() => {
    if (range.halfRange === undefined || current === null) return;
    const [a, b] = windowAround(range, anchor);
    if (current < a || current > b) setAnchor(current);
  }, [current, anchor, range]);

  const round = (n: number) => Number(n.toFixed(decimals));
  const emit = (n: number) => {
    const r = Math.max(0, round(n));
    onUserChange?.();
    onChange(emptyIsZero && r === 0 ? '' : String(r));
  };
  // Empty field: the thumb waits at the last logged value (anchor); the first touch sets it.
  const waiting = current === null && (anchor !== null || !emptyIsZero);
  const sliderValue = current ?? anchor ?? (emptyIsZero ? 0 : (lo + hi) / 2);
  const buttonStep = range.buttonStep ?? range.step;
  const fmt = (n: number) => n.toFixed(decimals);
  const waitingHint = waiting && anchor !== null ? `last ${fmt(anchor)}` : null;

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className={`text-xs font-semibold ${labelClassName}`}>
          {label} ({unit})
          {compact && waitingHint && (
            <span className="ml-1.5 font-normal text-[0.625rem] text-stone-400 font-mono">{waitingHint}</span>
          )}
        </span>
        {labelExtra && <span className="ml-auto min-w-0">{labelExtra}</span>}
        {typing ? (
          <input
            ref={inputRef}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            autoFocus
            value={value}
            onChange={(e) => {
              onUserChange?.();
              onChange(e.target.value);
            }}
            onBlur={() => {
              setTyping(false);
              // Keep typed values to the field's decimals (feed mL: one decimal, 92.46 -> 92.5).
              const n = parseFloat(value);
              if (Number.isFinite(n) && n !== round(n)) onChange(String(round(n)));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                inputRef.current?.blur();
              }
            }}
            placeholder={emptyIsZero ? '0' : ''}
            aria-label={`${label} (${unit})`}
            className={`${compact ? 'w-28 h-9' : 'w-32 h-11'} px-2 text-center text-lg font-bold font-mono bg-stone-50 dark:bg-stone-800 border border-emerald-500 text-stone-900 dark:text-white rounded-xl focus:outline-hidden`}
          />
        ) : (
          <button
            type="button"
            onClick={() => setTyping(true)}
            aria-label={`Type ${label} with the keyboard`}
            className={`${compact ? 'h-9 min-w-[6rem]' : 'h-11 min-w-[7rem]'} px-3 flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white cursor-pointer`}
          >
            <span className="text-lg font-bold font-mono tabular-nums">
              {current !== null ? value : waiting ? '–' : '0'}
            </span>
            <span className="text-xs text-stone-500 dark:text-stone-400">{unit}</span>
            <Keyboard className="w-4 h-4 ml-1 text-stone-400" aria-hidden />
          </button>
        )}
      </div>
      {children}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => emit(waiting ? sliderValue : (current ?? 0) - buttonStep)}
          aria-label={`Less ${label}`}
          className={`${compact ? 'w-9 h-9' : 'w-11 h-11'} shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <input
          type="range"
          min={lo}
          max={hi}
          step={range.step}
          value={sliderValue}
          onChange={(e) => emit(Number(e.target.value))}
          onPointerUp={(e) => {
            if (waiting) emit(Number(e.currentTarget.value));
          }}
          aria-label={label}
          aria-valuetext={current !== null ? `${value} ${unit}` : 'not entered'}
          className={`flex-1 min-w-0 ${compact ? 'h-9' : 'h-11'} cursor-pointer ${accentClassName} ${waiting ? 'opacity-60' : ''}`}
        />
        <button
          type="button"
          onClick={() => emit(waiting ? sliderValue : (current ?? 0) + buttonStep)}
          aria-label={`More ${label}`}
          className={`${compact ? 'w-9 h-9' : 'w-11 h-11'} shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      {!compact && (
      <div className="flex justify-between px-[3.25rem] text-[0.625rem] font-mono text-stone-400 tabular-nums">
        <span>{fmt(lo)}</span>
        {waiting && anchor !== null && (
          <span>
            last {fmt(anchor)} {unit}, tap to use
          </span>
        )}
        <span>{fmt(hi)}</span>
      </div>
      )}
      {suggestions && suggestions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={`Quick ${label} amounts`}>
          {(highlight != null && suggestions.includes(highlight)
            ? [highlight, ...suggestions.filter((n) => n !== highlight)]
            : suggestions
          ).map((n) => {
            const on = current !== null && Math.abs(current - n) < 1e-9;
            const marked = highlight != null && n === highlight;
            return (
              <button
                key={n}
                type="button"
                onClick={() => emit(n)}
                aria-pressed={on}
                className={`min-h-[2.25rem] min-w-[3rem] px-3 rounded-full border text-xs font-semibold font-mono tabular-nums cursor-pointer ${
                  on
                    ? 'bg-stone-900 text-white border-stone-900 dark:bg-white dark:text-stone-900 dark:border-white'
                    : marked
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-400 dark:border-emerald-600'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                }`}
                aria-label={marked ? `${fmt(n)}, ${highlightLabel ?? 'suggested next feed'}` : undefined}
              >
                {fmt(n)}
                {marked && <span className="ml-1 font-sans font-bold">{highlightLabel ?? 'suggested'}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** EBM / Formula slider: 0 to past the recommended feed (APP_CONFIG.feeding.amountSlider). */
export function feedAmountRange(recommendedMl?: number | null): SliderRange {
  const cfg = APP_CONFIG.feeding.amountSlider;
  const fromRecommended = recommendedMl ? Math.ceil((recommendedMl * cfg.recommendedFactor) / 10) * 10 : 0;
  return {
    min: 0,
    max: Math.min(cfg.upperMaxMl, Math.max(cfg.defaultMaxMl, fromRecommended)),
    step: cfg.stepMl,
    buttonStep: APP_CONFIG.feeding.quickStepMl,
  };
}

/** Feed duration slider: 0 to APP_CONFIG.feeding.durationSlider.maxMin, grows to fit longer feeds. */
export function feedDurationRange(): SliderRange {
  const cfg = APP_CONFIG.feeding.durationSlider;
  return { min: 0, max: cfg.maxMin, step: cfg.stepMin };
}
