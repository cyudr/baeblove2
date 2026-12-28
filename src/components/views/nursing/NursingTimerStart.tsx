import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { moveNursingStart, type NursingTimerForm, type TimerStart } from '../../../lib/nursingTimerStore';
import { formatDateWords } from '../../../utils/formatDate';
import { getLocalTodayDateStr } from '../../../utils/ageCalculator';

/**
 * "Started 09:12" under the live timer; a tap opens a field to set when the latch or pump really
 * began, for a timer started late. Applied with Set, because the minutes change with it and a time
 * picker passes through other times on its way.
 */
export const NursingTimerStart: React.FC<{ form: NursingTimerForm; startedAt: TimerStart; powerPump: boolean }> = ({
  form,
  startedAt,
  powerPump,
}) => {
  /** The time being typed, or null while the field is closed. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const time = startedAt.time.slice(0, 5);
  const day = startedAt.date === getLocalTodayDateStr() ? '' : `${formatDateWords(startedAt.date)} `;
  const word = form === 'latch' ? 'latch' : 'pump';

  const close = () => {
    setDraft(null);
    setError(null);
  };
  const apply = () => {
    const problem = moveNursingStart(form, draft ?? '');
    if (problem) setError(problem);
    else close();
  };

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(time)}
        aria-label={`Started ${day}${time}. Change the start time of this ${word}`}
        className="w-full min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 flex items-center justify-between gap-2 cursor-pointer"
      >
        <span>
          Started{' '}
          <strong className="font-mono tabular-nums text-stone-900 dark:text-white">
            {day}
            {time}
          </strong>
        </span>
        <span className="font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
          <Pencil className="w-3.5 h-3.5" />
          Change
        </span>
      </button>
    );
  }
  return (
    <div className="px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor="nursing-timer-start" className="text-xs font-semibold text-stone-700 dark:text-stone-200">
          Started at
        </label>
        <input
          id="nursing-timer-start"
          type="time"
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') apply();
          }}
          className="h-11 min-w-0 flex-1 px-3 text-sm font-mono tabular-nums bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
        />
        <button
          type="button"
          onClick={close}
          className="min-h-11 px-2 text-xs font-bold text-stone-600 dark:text-stone-300 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={apply}
          className="min-h-11 px-4 rounded-xl text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
        >
          Set
        </button>
      </div>
      <p
        role={error ? 'alert' : undefined}
        className={`text-[0.6875rem] ${error ? 'text-rose-700 dark:text-rose-300' : 'text-stone-500 dark:text-stone-400'}`}
      >
        {error ??
          (powerPump
            ? 'Changes the start time only. The power pump steps keep their own time.'
            : 'The minutes change with it, and the timer carries on.')}
      </p>
    </div>
  );
};
