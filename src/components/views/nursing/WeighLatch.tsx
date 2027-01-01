import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { weigh, weighingOf, withWeighing } from '../../../lib/weighedLatch';

const cfg = APP_CONFIG.breastfeeding.weighedLatch;

/** The weight before is typed before the latch, and the form may be closed in between: kept on this phone for a while. */
function readBefore(): string {
  try {
    const saved = JSON.parse(window.localStorage.getItem(cfg.storageKey) ?? 'null') as { kg?: unknown; at?: unknown } | null;
    return saved && typeof saved.kg === 'string' && Date.now() - Number(saved.at) < cfg.keepBeforeHours * 3_600_000 ? saved.kg : '';
  } catch {
    return '';
  }
}

function keepBefore(kg: string | null): void {
  try {
    if (kg) window.localStorage.setItem(cfg.storageKey, JSON.stringify({ kg, at: Date.now() }));
    else window.localStorage.removeItem(cfg.storageKey);
  } catch {
    /* no storage: type it again after the latch */
  }
}

/** Optional weights before and after a latch, on the latch form. Writes its line into the remark. */
export const WeighLatch: React.FC<{ notes: string; onNotes: (notes: string) => void; editing: boolean; inRoutine: boolean; onEstimate: () => void }> = ({
  notes,
  onNotes,
  editing,
  inRoutine,
  onEstimate,
}) => {
  const [saved] = useState(() => weighingOf(notes));
  const [before, setBefore] = useState(() => (saved ? saved.beforeKg.toFixed(3) : editing ? '' : readBefore()));
  const [after, setAfter] = useState(() => (saved ? saved.afterKg.toFixed(3) : ''));
  const [open, setOpen] = useState(() => before !== '');
  const result = weigh(before, after);
  const estimate = result && !('error' in result) ? result : null;

  const change = (nextBefore: string, nextAfter: string) => {
    setBefore(nextBefore);
    setAfter(nextAfter);
    const next = weigh(nextBefore, nextAfter);
    const ok = next && !('error' in next) ? next : null;
    if (!editing) keepBefore(ok ? null : nextBefore);
    onNotes(withWeighing(notes, ok));
    // First estimate: tick "Also log in Routine", so the milk is counted. It can be unticked again.
    if (ok && !estimate) onEstimate();
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="w-full min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 flex items-center justify-between gap-2 cursor-pointer"
      >
        <span>Weigh before and after (optional)</span>
        <ChevronDown className="w-4 h-4" />
      </button>
    );
  }

  const field = (label: string, value: string, set: (v: string) => void) => (
    <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
      {label} (kg)
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder="0.000"
        className="mt-1 w-full min-w-0 px-3 h-11 text-base font-bold font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-violet-500"
      />
    </label>
  );

  return (
    <div className="rounded-2xl border border-violet-200 dark:border-violet-900/60 bg-violet-50 dark:bg-violet-950/30 p-3 space-y-2">
      <div className="text-xs font-bold text-stone-900 dark:text-white">Weigh before and after (optional)</div>
      <div className="grid grid-cols-2 gap-2">
        {field('Before', before, (v) => change(v, after))}
        {field('After', after, (v) => change(before, v))}
      </div>
      {estimate && (
        <p className="text-sm text-stone-900 dark:text-white">
          Milk taken: <b className="text-violet-700 dark:text-violet-300">about {estimate.ml} mL</b>
        </p>
      )}
      {result && 'error' in result && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
          {result.error} The weights are not saved like this.
        </p>
      )}
      <p className="text-[0.6875rem] leading-relaxed text-stone-600 dark:text-stone-300">
        {estimate
          ? inRoutine
            ? 'An estimate. Saved in the remark and counted in the day’s milk.'
            : 'An estimate. Saved in the remark. Tick “Also log in Rhythms” to count it in the day’s milk.'
          : 'Same clothes and same diaper both times. A scale that steps by 5 g or more only gives a rough amount.'}
        {!estimate && !editing && before && !after ? ' The weight before is kept here until after the latch.' : ''}
      </p>
    </div>
  );
};
