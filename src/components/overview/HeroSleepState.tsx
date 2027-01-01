import React, { useEffect, useMemo, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { readTimer } from '../../lib/sleepTimerStore';
import { formatSleepMinutes, getSleepSpans, noSleepSinceText, summariseSleep } from '../../utils/sleepSummary';
import { startQuickLog } from '../common/QuickLogButton';

/**
 * Asleep or awake, and for how long, in the green Overview card. Its button does what every Sleep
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
  const Icon = running ? Moon : Sun;
  const title = running
    ? `Asleep ${formatSleepMinutes((now - running.startMs) / 60_000)}`
    : noSleepSinceMs !== null
      ? 'No sleep logged'
      : awakeMs !== null
        ? `Awake ${formatSleepMinutes(awakeMs / 60_000)}`
        : 'No sleep logged yet';
  const sinceMs = running ? running.startMs : awakeMs !== null ? now - awakeMs : null;

  return (
    <div data-sleep-state={running ? 'asleep' : 'awake'} className="w-full min-w-0 rounded-2xl bg-white/10 p-3.5 flex items-center gap-3">
      <Icon className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="text-base font-bold">{title}</div>
        {sinceMs !== null && (
          <div className="text-xs font-medium font-mono tabular-nums text-emerald-200">since {noSleepSinceText(sinceMs)}</div>
        )}
      </div>
      <button
        type="button"
        onClick={() => startQuickLog('sleep', onNavigateTab)}
        className="shrink-0 min-h-11 px-4 rounded-xl bg-white hover:bg-emerald-50 text-sm font-bold text-emerald-950 cursor-pointer transition-colors"
      >
        {running ? 'Woke up' : 'Fell asleep'}
      </button>
    </div>
  );
};
