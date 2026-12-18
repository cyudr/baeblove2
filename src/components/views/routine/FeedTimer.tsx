import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

/** Whole minutes for the feed duration field: any started minute counts as 1. */
export function timerMinutes(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Math.max(1, Math.round(elapsedMs / 60000));
}

export interface FeedTimer {
  elapsedMs: number;
  running: boolean;
  start: () => void;
  pause: () => void;
  reset: () => void;
  /** The person set the duration by hand: stop the timer there (Start continues from it). */
  takeOver: () => void;
}

/**
 * Stopwatch for the feed form. While it runs it writes the whole minutes into the duration
 * field every second. It lives in the Routine view (not the pop-up) so closing the pop-up
 * mid-feed does not lose it.
 */
export function useFeedTimer(durationMin: string, setDurationMin: (v: string) => void): FeedTimer {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [baseMs, setBaseMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const lastWritten = useRef<string | null>(null);

  const running = startedAt !== null;
  const elapsedMs = baseMs + (running ? Math.max(0, now - startedAt) : 0);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running) return;
    const v = String(timerMinutes(elapsedMs));
    if (v !== durationMin) {
      lastWritten.current = v;
      setDurationMin(v);
    }
  }, [running, elapsedMs, durationMin, setDurationMin]);

  const start = useCallback(() => {
    if (startedAt !== null) return;
    // Continue from a duration typed or slid by hand, else from where the timer paused.
    const typed = parseInt(durationMin, 10);
    const fromField = Number.isFinite(typed) && typed > 0 ? typed * 60000 : 0;
    if (durationMin !== lastWritten.current) setBaseMs(fromField);
    const t = Date.now();
    setNow(t);
    setStartedAt(t);
  }, [startedAt, durationMin]);

  const pause = useCallback(() => {
    if (startedAt === null) return;
    setBaseMs((b) => b + Math.max(0, Date.now() - startedAt));
    setStartedAt(null);
  }, [startedAt]);

  const reset = useCallback(() => {
    setStartedAt(null);
    setBaseMs(0);
    lastWritten.current = null;
  }, []);

  const takeOver = useCallback(() => {
    setStartedAt(null);
    setBaseMs(0);
    lastWritten.current = null;
  }, []);

  return { elapsedMs, running, start, pause, reset, takeOver };
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** Start / Pause / Reset row with the running clock, shown above the duration slider. */
export const FeedTimerControls: React.FC<{ timer: FeedTimer; onReset: () => void }> = ({ timer, onReset }) => {
  const { elapsedMs, running } = timer;
  const started = running || elapsedMs > 0;
  return (
    <div className="mb-1.5 flex items-center gap-2">
      <button
        type="button"
        onClick={running ? timer.pause : timer.start}
        aria-label={running ? 'Pause the feed timer' : started ? 'Resume the feed timer' : 'Start the feed timer'}
        className={`h-11 px-4 flex items-center gap-1.5 rounded-xl text-sm font-semibold cursor-pointer ${
          running ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
        }`}
      >
        {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        {running ? 'Pause' : started ? 'Resume' : 'Start timer'}
      </button>
      <span
        className={`flex-1 min-w-0 text-lg font-bold font-mono tabular-nums ${
          running ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'
        }`}
        aria-live="off"
      >
        {started ? clock(elapsedMs) : <span className="text-xs font-medium">Times the feed and fills the minutes</span>}
      </span>
      {started && (
        <button
          type="button"
          onClick={() => {
            timer.reset();
            onReset();
          }}
          aria-label="Reset the feed timer"
          className="w-11 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
