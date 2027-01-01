import React, { useEffect, useState } from 'react';
import { Blocks, Frown, Moon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { readTimer } from '../../lib/sleepTimerStore';
import { readActivityTimer } from '../../lib/activityTimerStore';
import { useNursingTimerState, isClockRunning } from '../../lib/nursingTimerStore';
import { formatSleepMinutes } from '../../utils/sleepSummary';
import { startQuickLog } from './QuickLogButton';
import { isInsideSleep, useBabyUp } from '../../lib/wakePrompt';
import { WakePrompt } from './WakePrompt';
import { useOnScreen } from '../../hooks/useOnScreen';

/**
 * "Asleep" pill on every tab, Routine included, while a sleep timer runs, like the nursing timer
 * pill (round 3 review, P7). One tap opens Routine's "Woke up" form (on Routine it unfolds the
 * Activity card on Sleep and scrolls to it). With no sleep running, a running fussy timer, then an
 * activity timer, shows here the same way.
 */
export const SleepTimerPill: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { activeProfile } = useApp();
  const nursing = useNursingTimerState();
  const nursingShown =
    isClockRunning(nursing.latchLeft) || isClockRunning(nursing.latchRight) || isClockRunning(nursing.exprTotal) || nursing.power !== null;
  const up = useBabyUp();
  // The green Overview card shows the same sleep with its own Woke up button.
  const sleepShownOnPage = useOnScreen('[data-sleep-state]');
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

  const running = activeProfile ? readTimer(activeProfile.id) : null;
  const positionClass = nursingShown
    ? 'bottom-[calc(8rem+env(safe-area-inset-bottom))] md:bottom-20'
    : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6';
  if (!running) {
    const fussy = activeProfile ? readActivityTimer(activeProfile.id, 'fussy') : null;
    if (!fussy) {
      const activity = activeProfile ? readActivityTimer(activeProfile.id, 'activity') : null;
      if (!activity) return null;
      const name = activity.activity || 'Activity';
      const spent = formatSleepMinutes(Math.max(0, (now - activity.startMs) / 60_000));
      return (
        <button
          type="button"
          onClick={() => startQuickLog('activity', onNavigate)}
          aria-label={`${name} for ${spent}. Tap when done`}
          className={`fixed z-40 left-1/2 -translate-x-1/2 ${positionClass} h-11 max-w-[70vw] pl-3 pr-4 rounded-full shadow-lg flex items-center gap-2 text-sm font-bold text-white bg-yellow-800 cursor-pointer`}
        >
          <Blocks className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {name} {spent}
          </span>
          <span className="text-xs font-semibold text-yellow-100 whitespace-nowrap">Done</span>
        </button>
      );
    }
    const spell = formatSleepMinutes(Math.max(0, (now - fussy.startMs) / 60_000));
    return (
      <button
        type="button"
        onClick={() => startQuickLog('fussy', onNavigate)}
        aria-label={`Fussy for ${spell}. Tap to open`}
        className={`fixed z-40 left-1/2 -translate-x-1/2 ${positionClass} h-11 pl-3 pr-4 rounded-full shadow-lg flex items-center gap-2 text-sm font-bold text-white bg-fuchsia-600 cursor-pointer`}
      >
        <Frown className="w-4 h-4 shrink-0" />
        <span className="whitespace-nowrap">Fussy {spell}</span>
        <span className="text-xs font-semibold text-fuchsia-200 whitespace-nowrap">Open</span>
      </button>
    );
  }
  const minutes = Math.max(0, (now - running.startMs) / 60_000);
  if (up && up.profileId === activeProfile?.id && isInsideSleep(up, running, Date.now())) {
    return <WakePrompt event={up} running={running} positionClass={positionClass} onNavigate={onNavigate} />;
  }
  if (sleepShownOnPage) return null;

  return (
    <button
      type="button"
      onClick={() => startQuickLog('sleep', onNavigate)}
      aria-label={`Asleep for ${formatSleepMinutes(minutes)}. Tap when baby wakes up`}
      className={`fixed z-40 left-1/2 -translate-x-1/2 ${positionClass} h-11 pl-3 pr-4 rounded-full shadow-lg flex items-center gap-2 text-sm font-bold text-white bg-indigo-700 cursor-pointer`}
    >
      <Moon className="w-4 h-4 shrink-0" />
      <span className="whitespace-nowrap">Asleep {formatSleepMinutes(minutes)}</span>
      <span className="text-xs font-semibold text-indigo-200 whitespace-nowrap">Woke up</span>
    </button>
  );
};
