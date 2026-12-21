import { APP_CONFIG } from '../../../appConfig';
import {
  Minus,
  Plus,
} from 'lucide-react';



// Moved out of SettingsAndProfilesView.tsx with the code unchanged.

export type ReportRange = 'last-visit' | '30d' | 'all';

export const DAY_MS = 86_400_000;

/* ---------- small shared pieces ---------- */

export const cardCls =
  'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 transition-colors';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-2xl"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={`h-10 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              on
                ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const { minPct, maxPct, stepPct } = APP_CONFIG.ui.zoom;
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onChange(value - stepPct)}
        disabled={value <= minPct}
        aria-label={`Smaller ${label}`}
        className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Minus className="w-4 h-4" />
      </button>
      <input
        type="range"
        min={minPct}
        max={maxPct}
        step={stepPct}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
      />
      <button
        type="button"
        onClick={() => onChange(value + stepPct)}
        disabled={value >= maxPct}
        aria-label={`Larger ${label}`}
        className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}

export function formatAgo(ts: number | null): string {
  if (!ts) return 'on open';
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs} h ago`;
}

/* ---------- main view ---------- */
