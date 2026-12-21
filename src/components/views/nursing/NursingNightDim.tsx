import React from 'react';
import {
  formatTimerClock,
} from './nursingHelpers';

export interface NursingNightDimProps {
  exprLeftOn: boolean;
  exprLeftSec: number;
  exprRightOn: boolean;
  exprRightSec: number;
  exprRunning: boolean;
  isDimMode: boolean;
  latchActiveSide: "left" | "right" | null;
  latchLeftSec: number;
  latchRightSec: number;
  powerProgress: import("../../../lib/nursingTimerStore").PowerPumpProgress | null;
  powerRun: import("../../../lib/nursingTimerStore").PowerPumpRun | null;
  setIsDimMode: React.Dispatch<React.SetStateAction<boolean>>;
  toggleExprSide: (side: 'left' | 'right') => void;
  toggleLatchSide: (side: 'left' | 'right') => void;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingNightDim: React.FC<NursingNightDimProps> = ({
  exprLeftOn,
  exprLeftSec,
  exprRightOn,
  exprRightSec,
  exprRunning,
  isDimMode,
  latchActiveSide,
  latchLeftSec,
  latchRightSec,
  powerProgress,
  powerRun,
  setIsDimMode,
  toggleExprSide,
  toggleLatchSide,
}) => {
  return (
    <>
      {isDimMode && (
        <div
          className="fixed inset-0 z-[70] bg-black flex flex-col items-center justify-center gap-6 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Dimmed timer"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-stone-600">
            {latchActiveSide !== null || (latchLeftSec + latchRightSec > 0 && !exprRunning)
              ? 'Latch'
              : powerRun !== null && powerProgress
                ? powerProgress.isPump
                  ? `Power pump ${powerProgress.pumpRound} of ${powerProgress.pumpRounds} · ${formatTimerClock(Math.ceil(powerProgress.stepRemainingMs / 1000))} left`
                  : `Rest · ${formatTimerClock(Math.ceil(powerProgress.stepRemainingMs / 1000))} left`
                : 'Pump'}
          </div>
          <div className="grid grid-cols-2 gap-4 w-full max-w-sm">
            {(['left', 'right'] as const).map((side) => {
              const latchShown = latchActiveSide !== null || (latchLeftSec + latchRightSec > 0 && !exprRunning);
              const isOn = latchShown ? latchActiveSide === side : side === 'left' ? exprLeftOn : exprRightOn;
              const sec = latchShown
                ? side === 'left'
                  ? latchLeftSec
                  : latchRightSec
                : side === 'left'
                  ? exprLeftSec
                  : exprRightSec;
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  disabled={!latchShown && powerRun !== null}
                  onClick={() => (latchShown ? toggleLatchSide(side) : toggleExprSide(side))}
                  className={`h-32 rounded-3xl border flex flex-col items-center justify-center gap-1 cursor-pointer disabled:cursor-default ${
                    isOn ? 'border-stone-600 text-stone-400' : 'border-stone-800 text-stone-600'
                  }`}
                >
                  <span className="text-xs font-bold">{side === 'left' ? 'Left' : 'Right'}</span>
                  <span className="text-3xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold">{isOn ? 'Running' : 'Paused'}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setIsDimMode(false)}
            className="h-12 px-6 rounded-2xl border border-stone-800 text-sm font-bold text-stone-500 cursor-pointer"
          >
            Back to full screen
          </button>
        </div>
      )}
    </>
  );
};
