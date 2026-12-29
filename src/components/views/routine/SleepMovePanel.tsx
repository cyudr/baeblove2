import React, { useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { resolveSleepMove } from '../../../utils/sleepMove';
import type { RunningSleep } from '../../../lib/sleepTimerStore';
import { chipClass } from './sleepStyles';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

interface SleepMovePanelProps {
  running: RunningSleep;
  /** The card's ticking clock. */
  now: number;
  isMoving: boolean;
  /** Problem from the last save. */
  saveError: string | null;
  /** `time` is the picked HH:MM, or null for right now. */
  onConfirm: (place: string, time: string | null) => void;
  onCancel: () => void;
}

/** "Moved" on the running sleep: pick the new place and when it happened, then confirm. */
export const SleepMovePanel: React.FC<SleepMovePanelProps> = ({ running, now, isMoving, saveError, onConfirm, onCancel }) => {
  const [place, setPlace] = useState('');
  /** Null: follows the clock until a time is picked. */
  const [time, setTime] = useState<string | null>(null);

  const move = resolveSleepMove(running.startMs, time, now);
  const from = running.place || 'the first place';
  const problem = saveError ?? move.error ?? null;
  const hint =
    move.error !== undefined
      ? ''
      : !place
        ? 'Pick the new place and check the time, then confirm.'
        : move.minutes < 1
          ? `The whole sleep is saved in ${place}.`
          : `${from} ${clock(running.startMs)} to ${clock(move.atMs)}, then ${place}. The timer keeps running.`;

  return (
    <div
      role="group"
      aria-label="Moved to"
      className="px-3 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 space-y-2"
    >
      <div className="text-xs font-semibold text-stone-700 dark:text-stone-200">Still asleep, moved to</div>
      <div className="flex flex-wrap gap-1.5">
        {APP_CONFIG.sleep.places
          .filter((p) => p !== running.place)
          .map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={place === p}
              disabled={isMoving}
              onClick={() => setPlace(p)}
              className={`${chipClass(place === p)} disabled:opacity-50`}
            >
              {p}
            </button>
          ))}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="sleep-moved-at" className="text-xs font-semibold text-stone-700 dark:text-stone-200">
          Moved at
        </label>
        <input
          id="sleep-moved-at"
          type="time"
          value={time ?? clock(now)}
          disabled={isMoving}
          // Holds the shown time still while it is being changed.
          onFocus={() => setTime((t) => t ?? clock(now))}
          onChange={(e) => setTime(e.target.value)}
          className="h-11 min-w-0 flex-1 px-3 text-sm font-mono tabular-nums bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-indigo-500"
        />
        <button
          type="button"
          aria-pressed={time === null}
          disabled={isMoving}
          onClick={() => setTime(null)}
          className={`${chipClass(time === null)} min-h-11 disabled:opacity-50`}
        >
          Now
        </button>
      </div>
      <div
        aria-live="polite"
        className={`text-[0.6875rem] ${problem ? 'text-rose-700 dark:text-rose-300' : 'text-stone-500 dark:text-stone-400'}`}
      >
        {problem ?? hint}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isMoving}
          className="min-h-11 px-4 rounded-xl text-sm font-bold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 cursor-pointer disabled:opacity-50"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => onConfirm(place, time)}
          disabled={isMoving || !place || move.error !== undefined}
          className="flex-1 min-h-11 px-4 rounded-xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 cursor-pointer disabled:opacity-50"
        >
          {isMoving ? 'Saving…' : 'Confirm move'}
        </button>
      </div>
    </div>
  );
};
