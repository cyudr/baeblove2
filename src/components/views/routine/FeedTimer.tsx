import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { feedElapsedMs, readFeedTimer, writeFeedTimer, type FeedTimerState } from '../../../lib/feedTimerStore';
import { useTimerDraftStatus, type DraftEnd } from '../../../lib/timerDrafts';

/**
 * Minutes for the feed duration field. Empty in the first minute: the Feed button starts the timer,
 * so a feed typed in and saved straight away must not be saved as a 1-minute feed.
 */
export function timerMinutes(elapsedMs: number): string {
  if (elapsedMs < 60_000) return '';
  return String(Math.round(elapsedMs / 60_000));
}

/**
 * The start in the form is so far before the timer's that the timed minutes belong to another time:
 * a past feed is being logged. Minutes set by hand or a resumed timer (`baseMs`) are always kept.
 */
export function isBeforeTimer(timer: FeedTimerState | null, startMs: number | null, elapsedMs: number): boolean {
  if (!timer || startMs === null || timer.baseMs > 0 || timer.resumeOf !== undefined) return false;
  const gap = timer.firstStartMs - startMs;
  return gap >= APP_CONFIG.feedTimer.pastFeedGapMin * 60_000 && gap > elapsedMs;
}

export interface FeedTimer {
  profileId: string | undefined;
  /** A feed is being timed (running or paused). */
  active: boolean;
  elapsedMs: number;
  running: boolean;
  /** When the timed feed started (ms), or null when no feed is timed. */
  firstStartMs: number | null;
  /** The saved feed this timer carries on with (Resume, timerResume.ts): saving changes that feed. */
  resumeOf: number | undefined;
  start: () => void;
  /** The Feed button: times a new feed from now, whatever minutes the form still held. */
  startNew: () => void;
  /** The form logs a feed from before the timer started, so the timer leaves its minutes alone. */
  pastFeed: boolean;
  pause: () => void;
  /** Clears the timer. `end` says why: the feed was saved (draft completed) or it was reset. */
  reset: (end?: DraftEnd) => void;
  /** Another record's minutes go into the duration field: a timer that is not timing a feed lets go of it. */
  takeOver: () => void;
  /**
   * The person set the duration by hand while a feed is timed: the timer jumps to those minutes and
   * keeps going (or stays paused), so the feed stays in progress. Without a timed feed it does nothing.
   */
  setMinutes: (value: string) => void;
}

/**
 * Stopwatch for the feed form. While it runs it writes the whole minutes into the duration
 * field every second. Its state is kept per profile in feedTimerStore.ts (localStorage, shared
 * through active_timers, with a draft record), so closing the pop-up, a refresh or another
 * device does not lose it.
 *
 * `formOpen`: the feed form is open on a new feed, or on the saved feed the timer carries on with. Only then does the timer write into the
 * duration field, so editing another record or logging a diaper meanwhile leaves the timer
 * running without touching those forms. `formStartMs`: the start time in that form.
 */
export function useFeedTimer(
  profileId: string | undefined,
  durationMin: string,
  setDurationMin: (v: string) => void,
  formOpen = true,
  formStartMs: number | null = null
): FeedTimer {
  const [timer, setTimer] = useState<FeedTimerState | null>(() => readFeedTimer(profileId));
  const [now, setNow] = useState(() => Date.now());
  const lastWritten = useRef<string | null>(null);

  // Reload when the profile changes or another tab / device changes the timer.
  useEffect(() => {
    setTimer(readFeedTimer(profileId));
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_CONFIG.feedTimer.storageKey) setTimer(readFeedTimer(profileId));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  const running = timer !== null && timer.startedAt !== null;
  const elapsedMs = feedElapsedMs(timer, now);
  const pastFeed = formOpen && isBeforeTimer(timer, formStartMs, elapsedMs);
  const attached = formOpen && !pastFeed;

  // The start was moved to before the timer: the minutes timed so far are not that feed's.
  useEffect(() => {
    if (pastFeed) setDurationMin('');
  }, [pastFeed, setDurationMin]);

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  // The feed form opens on a new feed while a feed is timed (also paused, or after a refresh):
  // its minutes go back in the field, so Resume and Save continue from them.
  useEffect(() => {
    if (!attached || !timer) return;
    const v = timerMinutes(feedElapsedMs(timer));
    lastWritten.current = v;
    setDurationMin(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attached, timer === null]);

  useEffect(() => {
    if (!running || !attached) return;
    const v = timerMinutes(elapsedMs);
    if (v !== durationMin) {
      lastWritten.current = v;
      setDurationMin(v);
    }
  }, [running, attached, elapsedMs, durationMin, setDurationMin]);

  const write = useCallback(
    (value: FeedTimerState | null, end?: DraftEnd) => {
      setTimer(value);
      if (profileId) writeFeedTimer(profileId, value, end);
    },
    [profileId]
  );

  const start = useCallback(() => {
    if (running) return;
    // Continue from a duration typed or slid by hand, else from where the timer paused.
    const typed = parseInt(durationMin, 10);
    const fromField = Number.isFinite(typed) && typed > 0 ? typed * 60000 : 0;
    // The field counts only while it shows this feed, or Resume on the header card would lose the minutes.
    const baseMs = (attached || !timer) && durationMin !== lastWritten.current ? fromField : timer?.baseMs ?? 0;
    const t = Date.now();
    setNow(t);
    write({ ...(timer ?? { firstStartMs: t - baseMs }), startedAt: t, baseMs });
  }, [running, durationMin, timer, attached, write]);

  const startNew = useCallback(() => {
    const t = Date.now();
    setNow(t);
    lastWritten.current = '';
    setDurationMin('');
    write({ startedAt: t, baseMs: 0, firstStartMs: t });
  }, [setDurationMin, write]);

  const pause = useCallback(() => {
    if (!timer || timer.startedAt === null) return;
    write({ ...timer, baseMs: feedElapsedMs(timer), startedAt: null });
  }, [timer, write]);

  const reset = useCallback(
    (end?: DraftEnd) => {
      lastWritten.current = null;
      if (timer) write(null, end);
    },
    [timer, write]
  );

  const takeOver = useCallback(() => {
    lastWritten.current = null;
    if (timer) write(null);
  }, [timer, write]);

  const setMinutes = useCallback(
    (value: string) => {
      if (!timer) return;
      const typed = parseFloat(value);
      const baseMs = Number.isFinite(typed) && typed > 0 ? Math.round(typed * 60000) : 0;
      lastWritten.current = value;
      if (timer.startedAt !== null) {
        const t = Date.now();
        setNow(t);
        // Running: carries on from the minutes set, so the feed started that long ago.
        write(timer.resumeOf !== undefined ? { ...timer, startedAt: t, baseMs } : { startedAt: t, baseMs, firstStartMs: t - baseMs });
      } else if (baseMs > 0) {
        write({ ...timer, baseMs });
      } else {
        // Paused at zero is the same as never started: the timer is cleared.
        lastWritten.current = null;
        write(null);
      }
    },
    [timer, write]
  );

  return { profileId, active: timer !== null, elapsedMs, running, firstStartMs: timer?.firstStartMs ?? null, resumeOf: timer?.resumeOf, start, startNew, pastFeed, pause, reset, takeOver, setMinutes };
}

/** Stopwatch text: 4:05, or 1:04:05 past an hour. */
export function clock(ms: number): string {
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
  const draft = useTimerDraftStatus('feed', timer.profileId);
  return (
    <div className="mb-1.5">
      <div className="flex items-center gap-2">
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
      {timer.pastFeed && (
        <div className="mt-1 text-[0.6875rem] text-stone-500 dark:text-stone-400" role="status">
          This feed started before the timer, so the timer does not fill the minutes. Set them here if you know them.
        </div>
      )}
      {started && !timer.pastFeed && draft.state !== 'none' && (
        <div
          className={`mt-1 text-[0.6875rem] ${
            draft.state === 'device' ? 'text-amber-700 dark:text-amber-300' : 'text-stone-500 dark:text-stone-400'
          }`}
          aria-live="polite"
        >
          {draft.state === 'saved'
            ? 'In progress, saved. The timer carries on after a refresh or on another phone.'
            : draft.state === 'saving'
              ? 'Saving…'
              : `Not saved to the database yet. ${draft.message ?? ''}`}
        </div>
      )}
    </div>
  );
};