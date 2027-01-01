import React, { useEffect, useState } from 'react';
import { CalendarClock, Droplets, X } from 'lucide-react';
import type { RoutineRecord } from '../../types';
import { SliderNumberField, feedAmountRange } from '../common/SliderNumberField';
import { formatDateWords } from '../../utils/formatDate';
import { formatMl, parseMl } from '../../utils/mlAmount';
import {
  clearMilkPlanDay,
  removeAddedFeed,
  removeMilkPlanEdit,
  saveAddedFeed,
  saveMilkPlanEdit,
} from '../../lib/milkPlanEdits';
import { planTimeMs, plannedFeedNear } from '../../utils/milkPlan';
import { normalizeFeedingMethod } from '../../utils/care/routineValues';
import type { PlannedFeedPick } from './RoutineTrendCharts';

const OVERLAY =
  'fixed inset-0 z-[70] bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs';
const PANEL =
  'bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative';
const CLOSE =
  'bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer';

/** The feed's number in the day, kept with the change so a logged feed can use it up. */
const seqOf = (pick: PlannedFeedPick) => (pick.feedNumber && pick.feedNumber > 0 ? { seq: pick.feedNumber } : {});

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

/**
 * Change one planned feed on the Milk intake bar (today's remaining feeds or the next-day
 * forecast): its time and amount, skip it, or go back to the suggestion. With `pick.adding` it
 * adds a new planned feed on top of them; an added feed can be changed or removed again.
 */
export const PlannedFeedModal: React.FC<{
  pick: PlannedFeedPick;
  profileId: string;
  /** The day has hand changes (offers "Undo all changes for this day"). */
  dayHasEdits: boolean;
  recommendedFeedMl: number | null;
  /** The feed was given: opens the feed form with the time and amount in this pop-up. */
  onLogGiven?: (given: { atMs: number | null; ml: number | null }) => void;
  onClose: () => void;
}> = ({ pick, profileId, dayHasEdits, recommendedFeedMl, onLogGiven, onClose }) => {
  const [time, setTime] = useState(pick.time);
  const [amount, setAmount] = useState(pick.volumeMl > 0 ? String(Math.round(pick.volumeMl)) : '');
  const [error, setError] = useState<string | null>(null);
  useEscape(onClose);

  const adding = pick.adding === true;
  const added = pick.added === true;
  const dayWords = pick.forecast ? `tomorrow, ${formatDateWords(pick.date)}` : 'today';
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const ml = parseMl(amount);
    if (!/^\d{2}:\d{2}$/.test(time)) {
      setError('Pick a time.');
      return;
    }
    const chosenMs = planTimeMs(pick.date, time);
    const afterMs = pick.afterTime ? planTimeMs(pick.date, pick.afterTime) : null;
    if (chosenMs !== null && afterMs !== null && chosenMs <= afterMs) {
      setError(`Pick a time after ${pick.afterTime}. A planned feed any closer to the last feed logged counts as that feed.`);
      return;
    }
    if (ml === null || ml <= 0) {
      setError(adding || added ? 'Enter an amount above 0 mL.' : 'Enter an amount above 0 mL, or tap "Skip this feed".');
      return;
    }
    if (adding || added) {
      const atMs = planTimeMs(pick.date, time);
      const slots = pick.slots ?? [];
      const near = atMs !== null ? plannedFeedNear(atMs, slots, added ? planTimeMs(pick.date, pick.time) : null) : null;
      if (near) {
        const d = new Date(near.atMs);
        const at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        setError(`Too close to the planned feed at ${at}: the two would count as one feed. Pick another time.`);
        return;
      }
      saveAddedFeed(profileId, pick.date, { time, ml }, slots, pick.nextNumber ?? 1, added ? pick.time : null);
      onClose();
      return;
    }
    saveMilkPlanEdit(profileId, pick.date, pick.edited ? pick.time : null, { time, ml, ...seqOf(pick) });
    onClose();
  };
  const skip = () => {
    saveMilkPlanEdit(profileId, pick.date, pick.edited ? pick.time : null, { time: pick.time, ml: 0, ...seqOf(pick) });
    onClose();
  };
  const backToSuggested = () => {
    removeMilkPlanEdit(profileId, pick.date, pick.time);
    onClose();
  };
  const removeAdded = () => {
    removeAddedFeed(profileId, pick.date, pick.time);
    onClose();
  };
  const logGiven = () => {
    onClose();
    onLogGiven?.({ atMs: planTimeMs(pick.date, time), ml: parseMl(amount) });
  };
  const undoDay = () => {
    clearMilkPlanDay(profileId, pick.date);
    onClose();
  };

  return (
    <div
      className={OVERLAY}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="bae-planned-feed-title" className={PANEL}>
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="bae-planned-feed-title" className="text-sm font-bold text-stone-900 dark:text-white">
                {adding ? 'Add a planned feed' : 'Planned feed'}
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                {adding ? `For ${dayWords}` : `${added ? 'Added' : pick.edited ? 'Changed' : 'Suggested'}${added || pick.edited ? ' by hand' : ''} for ${dayWords}`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={CLOSE}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={save} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="bae-planned-feed-time"
              className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1"
            >
              Time
            </label>
            <input
              id="bae-planned-feed-time"
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value);
                setError(null);
              }}
              className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
            />
          </div>

          <SliderNumberField
            label="Amount"
            unit="mL"
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError(null);
            }}
            range={feedAmountRange(recommendedFeedMl)}
            labelClassName="text-sky-700 dark:text-sky-300"
            accentClassName="accent-sky-600"
            emptyIsZero
          />

          <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-relaxed">
            The other planned feeds move around it and share what is left of the day's total. Changes also show on your other devices.
          </p>

          {error && <p className="text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400">{error}</p>}

          <button
            type="submit"
            className="w-full py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            {adding ? 'Add planned feed' : 'Save planned feed'}
          </button>
          {onLogGiven && (
            <button
              type="button"
              onClick={logGiven}
              className="w-full py-2.5 rounded-2xl border border-emerald-600 dark:border-emerald-500 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              Already given? Log the feed
            </button>
          )}
          <div className={adding ? 'grid' : 'grid grid-cols-2 gap-2'}>
            {!adding && <button
              type="button"
              onClick={added ? removeAdded : skip}
              className="py-2 rounded-2xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-[0.6875rem] font-semibold cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              {added ? 'Remove this feed' : 'Skip this feed'}
            </button>}
            {pick.edited && !added ? (
              <button
                type="button"
                onClick={backToSuggested}
                className="py-2 rounded-2xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-[0.6875rem] font-semibold cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Back to suggested
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="py-2 rounded-2xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-[0.6875rem] font-semibold cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
            )}
          </div>
          {dayHasEdits && !adding && (
            <button
              type="button"
              onClick={undoDay}
              className="w-full text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400 underline underline-offset-2 cursor-pointer"
            >
              Undo all changes for {pick.forecast ? 'tomorrow' : 'today'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};

/** A tapped bar slice that holds several logs (merged into one feed): pick the one to edit. */
export const LoggedFeedPicker: React.FC<{
  rows: RoutineRecord[];
  onPick: (row: RoutineRecord) => void;
  onClose: () => void;
}> = ({ rows, onPick, onClose }) => {
  useEscape(onClose);
  return (
    <div
      className={OVERLAY}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="bae-feed-pick-title" className={PANEL}>
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Droplets className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="bae-feed-pick-title" className="text-sm font-bold text-stone-900 dark:text-white">
                Which log to edit?
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                These logs count as one feed on the bar.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={CLOSE}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-4 space-y-2">
          {rows.map((r) => {
            const parts = [
              normalizeFeedingMethod(r.feeding_method) === 'latch' ? 'Breastfeed' : '',
              r.emb_mL ? `EBM ${formatMl(r.emb_mL)} mL` : '',
              r.formula_mL ? `Formula ${formatMl(r.formula_mL)} mL` : '',
              r.feed_duration_min ? `${r.feed_duration_min} min` : '',
            ].filter(Boolean);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onPick(r)}
                className="w-full flex items-baseline justify-between gap-3 px-3.5 py-2.5 rounded-2xl border border-stone-200 dark:border-stone-700 hover:border-emerald-400 dark:hover:border-emerald-600 text-left cursor-pointer"
              >
                <span className="font-mono text-xs font-bold text-stone-900 dark:text-white">
                  {(r.time ?? '').slice(0, 5) || 'No time'}
                </span>
                <span className="text-[0.6875rem] text-stone-600 dark:text-stone-300 text-right">
                  {parts.join(' · ') || 'Feed'}
                  {r.name ? <span className="text-stone-400"> · {r.name}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
