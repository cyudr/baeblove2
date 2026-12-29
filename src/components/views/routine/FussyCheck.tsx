import React, { useMemo } from 'react';
import { useApp } from '../../../context/AppContext';
import { fussyCheckLines, fussyPattern } from '../../../lib/fussy';
import { APP_CONFIG } from '../../../appConfig';
import { requestQuickLog } from '../../../lib/quickLogIntent';
import { readTimer } from '../../../lib/sleepTimerStore';
import type { ActivityRecord } from '../../../types';
import { doesRecordMatchProfile } from '../../../utils/careInterpreter';
import { getSleepSpans, summariseSleep } from '../../../utils/sleepSummary';

/** Shown while a fussy spell runs: when the baby last fed, slept and was changed, each one tap from its log form. */
export const FussyCheck: React.FC<{ now: number }> = ({ now }) => {
  const { activeProfile, routineRecords, activeBreastfeedingSessions, health, sleep } = useApp();
  const minute = Math.floor(now / 60_000);
  const running = readTimer(activeProfile?.id);
  const asleepSinceMs = running?.startMs ?? null;
  const lines = useMemo(() => {
    const at = Date.now();
    return fussyCheckLines({
      routine: routineRecords.filter((r) => !activeProfile || doesRecordMatchProfile(r, activeProfile)),
      nursing: activeBreastfeedingSessions,
      health: health.activeRecords,
      sleep: summariseSleep(getSleepSpans(sleep.activeRecords), null, at),
      asleepSinceMs,
      now: at,
    });
    // `minute` keeps the "ago" texts current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routineRecords, activeProfile, activeBreastfeedingSessions, health.activeRecords, sleep.activeRecords, asleepSinceMs, minute]);

  return (
    <div className="space-y-1">
      <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Quick check, from your records</div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {lines.map((l) => (
          <li key={l.key}>
            <button
              type="button"
              onClick={() => requestQuickLog(l.log)}
              className="w-full min-h-11 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="min-w-0 text-sm text-stone-900 dark:text-white">
                <span className="font-semibold">{l.label}</span>{' '}
                <span className="text-stone-600 dark:text-stone-300">{l.value}</span>
              </span>
              <span className="shrink-0 min-h-8 px-3 rounded-full inline-flex items-center text-xs font-bold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                {l.action}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** The usual time of day of fussy spells, once two weeks are logged. */
export const FussyPatternLine: React.FC<{ records: ActivityRecord[]; now: number }> = ({ records, now }) => {
  const minute = Math.floor(now / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pattern = useMemo(() => fussyPattern(records, Date.now()), [records, minute]);
  if (records.length === 0) return null;
  const weeks = APP_CONFIG.activities.fussyPattern.lookBackDays / 7;
  return (
    <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
      {pattern.state === 'collecting'
        ? 'The usual time of day shows here after two weeks of logs.'
        : pattern.state === 'none'
          ? `No usual time of day in the last ${weeks} weeks (${pattern.total} logged).`
          : `Mostly starts between ${hour(pattern.fromHour)} and ${hour(pattern.toHour)}: ${pattern.count} of ${pattern.total} in the last ${weeks} weeks.`}
    </p>
  );
};
