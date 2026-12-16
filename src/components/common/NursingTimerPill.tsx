import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import {
  useNursingTimerState,
  clockSec,
  exprClockSec,
  isClockRunning,
  powerPumpProgress,
} from '../../lib/nursingTimerStore';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

/**
 * Small "timer running" pill shown on every tab except Nursing while a nursing timer runs,
 * so a running latch or pump session is never out of sight. Tapping it opens the Nursing tab.
 */
export const NursingTimerPill: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const timer = useNursingTimerState();
  const latchRunning = isClockRunning(timer.latchLeft) || isClockRunning(timer.latchRight);
  const exprRunning = isClockRunning(timer.exprTotal) || timer.power !== null;
  const running = latchRunning || exprRunning;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [running]);

  const power = timer.power ? powerPumpProgress(timer.power, nowMs) : null;
  if (!running || (!latchRunning && !isClockRunning(timer.exprTotal) && power?.done)) return null;
  const label = latchRunning
    ? `Latch ${isClockRunning(timer.latchLeft) ? 'left' : 'right'}`
    : power && !power.done
      ? power.isPump
        ? `Power pump ${power.pumpRound}/${power.pumpRounds}`
        : 'Power pump rest'
      : 'Pump';
  const seconds = latchRunning
    ? clockSec(timer.latchLeft, nowMs) + clockSec(timer.latchRight, nowMs)
    : power && !power.done
      ? Math.ceil(power.stepRemainingMs / 1000)
      : exprClockSec(timer, 'total', nowMs);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${label} timer running, open Nursing`}
      className={`fixed z-40 left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 h-11 pl-3 pr-4 rounded-full shadow-lg flex items-center gap-2 text-sm font-bold text-white cursor-pointer ${
        latchRunning ? 'bg-amber-700' : 'bg-emerald-700'
      }`}
    >
      <Timer className="w-4 h-4 shrink-0 animate-pulse" />
      <span className="whitespace-nowrap">{label}</span>
      <span className="font-black font-mono tabular-nums">{formatClock(seconds)}</span>
    </button>
  );
};
