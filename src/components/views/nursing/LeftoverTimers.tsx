import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import {
  isNursingDraftRunning,
  nursingDraftSeconds,
  useNursingTimerState,
  type NursingTimerForm,
} from '../../../lib/nursingTimerStore';
import type { BreastfeedingSession } from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';
import { parseLocalDateTimeMs } from '../../../utils/stashFreshness';
import { savedNear } from '../../../utils/leftoverTimer';

/**
 * A latch or pump timer paused long ago and never saved. It stayed out of sight when the card showed
 * the other timer (Dec 27 2026: a pump timer had been open for 11 days), and the next session would
 * have been added to its minutes.
 */
export const LeftoverTimers: React.FC<{
  sessions: BreastfeedingSession[];
  onFinish: (form: NursingTimerForm) => void;
  onClear: (form: NursingTimerForm) => void;
}> = ({ sessions, onFinish, onClear }) => {
  const state = useNursingTimerState();
  return (
    <>
      {(['latch', 'pump'] as const).map((form) => {
        const at = form === 'latch' ? state.latchStartedAt : state.exprStartedAt;
        const startMs = at ? parseLocalDateTimeMs(at.date, at.time) : null;
        const seconds = nursingDraftSeconds(form, state);
        const old = startMs !== null && Date.now() - startMs > APP_CONFIG.breastfeeding.leftoverTimerHours * 3_600_000;
        if (!at || startMs === null || !old || seconds <= 0 || isNursingDraftRunning(form, state)) return null;
        const saved = savedNear(sessions, form, startMs);
        const word = form === 'latch' ? 'latch' : 'pump';
        return (
          <div
            key={form}
            role="note"
            className="px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 space-y-2"
          >
            <p className="tabular-nums">
              A {word} timer from {formatDateWords(at.date)} {at.time.slice(0, 5)} was never saved (
              {Math.max(1, Math.round(seconds / 60))} min).
              {saved ? ` A ${word} at ${saved.time.slice(0, 5)} that day is already in your records.` : ''}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onClear(form)}
                className="flex-1 min-h-11 rounded-xl border border-amber-300 dark:border-amber-800 font-bold cursor-pointer"
              >
                Clear it
              </button>
              <button
                type="button"
                onClick={() => onFinish(form)}
                className="flex-1 min-h-11 rounded-xl bg-amber-700 text-white font-bold cursor-pointer"
              >
                Save it
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
};
