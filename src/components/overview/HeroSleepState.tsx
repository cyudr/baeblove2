import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { readTimer } from '../../lib/sleepTimerStore';
import { formatSleepMinutes, getSleepSpans, noSleepSinceText, summariseSleep } from '../../utils/sleepSummary';
import { startQuickLog } from '../common/QuickLogButton';

/**
 * Asleep or awake, and for how long, in the green Overview card, beside the next feed. A tap does what every Sleep
 * button does: starts the timer, or opens "Woke up" while one runs. While this row is on screen the
 * floating Asleep pill steps aside (`data-sleep-state`, SleepTimerPill.tsx).
 */
export const HeroSleepState: React.FC<{ onNavigateTab: (tab: string) => void }> = ({ onNavigateTab }) => {
  const { activeProfile, sleep } = useApp();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('storage', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('storage', tick);
    };
  }, []);
  const spans = useMemo(() => getSleepSpans(sleep.activeRecords), [sleep.activeRecords]);
  const running = readTimer(activeProfile?.id);
  if (sleep.isMissing && !running) return null;

  const { awakeMs, noSleepSinceMs } = summariseSleep(spans, running, now);
  const title = running
    ? `Asleep ${formatSleepMinutes((now - running.startMs) / 60_000)}`
    : noSleepSinceMs !== null
      ? 'No sleep logged'
      : awakeMs !== null
        ? `Awake ${formatSleepMinutes(awakeMs / 60_000)}`
        : 'No sleep logged yet';
  const sinceMs = running ? running.startMs : awakeMs !== null ? now - awakeMs : null;

  const action = running ? 'Woke up' : 'Fell asleep';

  return (
    <button
      type="button"
      data-sleep-state={running ? 'asleep' : 'awake'}
      onClick={() => startQuickLog('sleep', onNavigateTab)}
      aria-label={`${title}${sinceMs !== null ? ` since ${noSleepSinceText(sinceMs)}` : ''}. ${action}`}
      className="min-w-0 flex-1 rounded-2xl bg-white/10 hover:bg-white/15 transition-colors px-2.5 py-2.5 flex flex-col justify-between gap-1 text-left cursor-pointer"
    >
      <span className="text-sm font-bold leading-snug">{title}</span>
      <span className="w-full flex items-center justify-between gap-1">
        {sinceMs !== null && (
          <span className="min-w-0 truncate text-xs font-medium font-mono tabular-nums tracking-tight text-emerald-200">
            <span className="hidden min-[380px]:inline">since </span>
            {noSleepSinceText(sinceMs)}
          </span>
        )}
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[0.6875rem] font-bold text-emerald-950">{action}</span>
      </span>
    </button>
  );
};
