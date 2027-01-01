import React, { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { getProfileNumericId } from '../../../lib/entriesStorage';
import { readFeedTimer, feedElapsedMs } from '../../../lib/feedTimerStore';
import { readTimer } from '../../../lib/sleepTimerStore';
import { readActivityTimer, TIMED_ACTIVITY_KINDS } from '../../../lib/activityTimerStore';
import { requestQuickLog } from '../../../lib/quickLogIntent';
import { closeTimerDraft, requestDraftFinish, useTimerDrafts, type DraftForm, type TimerDraft } from '../../../lib/timerDrafts';
import { isNursingDraftActive, isNursingDraftRunning, nursingDraftSeconds } from '../../../lib/nursingTimerStore';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { formatDayLabel, toYmd } from '../../../utils/dayLabel';
import { draftTitle } from '../../../utils/draftTitle';
import { canResumeDraft, resumeDraft } from '../../../lib/timerResume';
import { useResumeNotice } from '../../common/ResumeRecord';
import { formatSleepMinutes } from '../../../utils/sleepSummary';

/** Timers whose logs in progress show in the Routine Records card (per child). */
export const ROUTINE_DRAFT_FORMS: DraftForm[] = ['feed', 'sleep', ...TIMED_ACTIVITY_KINDS];
/** Nursing timers (one set for the family): shown in the Nursing Records card. */
export const NURSING_DRAFT_FORMS: DraftForm[] = ['latch', 'pump'];

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function timerHere(form: DraftForm, profileId: string | undefined): boolean {
  if (form === 'latch' || form === 'pump') return isNursingDraftActive(form);
  if (!profileId) return false;
  if (form === 'feed') return readFeedTimer(profileId) !== null;
  if (form === 'sleep') return readTimer(profileId) !== null;
  if (form === 'bath' || form === 'activity' || form === 'fussy') return readActivityTimer(profileId, form) !== null;
  return false;
}

/**
 * Open (unsaved) logs of the timers in the Routine Records card, above the saved records: a
 * running or paused timer, a "Finish later" log, or a timer that ended without a saved record.
 * Tapping one opens the form that completes it.
 */
export const DraftRecords: React.FC<{
  profileId: string | undefined;
  forms?: DraftForm[];
  /** Family timers (nursing): drafts without a profile. */
  family?: boolean;
}> = ({ profileId, forms = ROUTINE_DRAFT_FORMS, family = false }) => {
  const drafts = useTimerDrafts();
  const { notice, tell } = useResumeNotice();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const open = useMemo(() => {
    if (!family && !profileId) return [];
    const pid = family || !profileId ? null : getProfileNumericId(profileId);
    return drafts
      .filter((d) => d.profileId === pid && forms.includes(d.form) && (d.status === 'running' || d.status === 'stopped'))
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
  }, [drafts, profileId, forms, family]);

  if (open.length === 0) return notice;
  const today = toYmd(new Date(now));

  const describe = (d: TimerDraft): { line: string; action: string; live: boolean; tag: string } => {
    if (d.status === 'stopped') {
      const end = d.endedAtMs !== null ? `, ended ${clock(d.endedAtMs)}` : '';
      return { line: `Stopped${end}, not saved yet`, action: 'Finish', live: false, tag: 'Unfinished' };
    }
    if (timerHere(d.form, profileId)) {
      if (d.form === 'latch' || d.form === 'pump') {
        const min = Math.floor(nursingDraftSeconds(d.form) / 60);
        const state = isNursingDraftRunning(d.form) ? 'Timer running' : 'Timer paused';
        return { line: `${state} · ${formatSleepMinutes(min)}`, action: 'Open', live: true, tag: 'In progress' };
      }
      if (d.form === 'feed') {
        const t = readFeedTimer(profileId);
        const min = Math.floor(feedElapsedMs(t, now) / 60_000);
        return { line: `${t?.startedAt !== null ? 'Timer running' : 'Timer paused'} · ${formatSleepMinutes(min)}`, action: 'Open', live: true, tag: 'In progress' };
      }
      return { line: `Timer running · ${formatSleepMinutes(Math.floor((now - d.startedAtMs) / 60_000))}`, action: 'Open', live: true, tag: 'In progress' };
    }
    // Running in the database but no timer here: the timer is on another phone, or was reset there.
    const stale = now - d.updatedAtMs > APP_CONFIG.timerDrafts.orphanGraceMs;
    return {
      line: stale ? 'Timer stopped without a saved log' : 'Timer running on another phone',
      action: stale ? (d.form === 'latch' || d.form === 'pump' ? 'Clear' : 'Finish') : 'Open',
      live: !stale,
      tag: stale ? 'Unfinished' : 'In progress',
    };
  };

  const act = (d: TimerDraft, live: boolean) => {
    if (d.form === 'latch' || d.form === 'pump') {
      // The live timer holds the session; a timer gone elsewhere can only be cleared here.
      if (live) requestQuickLog(d.form);
      else
        void confirmDelete(`unfinished ${d.form} timer`, `Started ${clock(d.startedAtMs)}`).then((ok) => {
          if (ok) closeTimerDraft(d.key, { status: 'discarded' });
        });
      return;
    }
    if (d.form === 'feed') requestQuickLog('feed', { timer: false });
    else if (live) requestQuickLog(d.form);
    else requestDraftFinish(d);
  };

  return (
    <div className="border-t border-stone-100 dark:border-stone-800" aria-label="In progress">
      <div className="px-4 py-2 bg-amber-50/80 dark:bg-amber-950/30 text-xs font-bold text-amber-900 dark:text-amber-200">
        {open.length === 1 ? 'In progress' : `In progress (${open.length})`}
      </div>
      {notice}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {open.map((d) => {
          const style = DATA_KINDS[d.form];
          const Icon = style.icon;
          const info = describe(d);
          const day = toYmd(new Date(d.startedAtMs));
          return (
            <li
              key={d.key}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                act(d, info.live);
              }}
              className="px-4 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
            >
              <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                {clock(d.startedAtMs)}
              </span>
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
                <Icon className={`w-4 h-4 ${style.text}`} />
              </span>
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">
                  {draftTitle(d)} <span className="text-[0.6875rem] font-bold text-amber-700 dark:text-amber-300">{info.tag}</span>
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400 truncate">
                  {day !== today ? `${formatDayLabel(day, today)} · ` : ''}
                  {info.line}
                </span>
              </div>
              {/* A stopped timer can go on; a day-old one only has its log to finish. */}
              {!info.live && canResumeDraft(d, now) && (
                <button
                  type="button"
                  onClick={() => tell(resumeDraft(d, profileId))}
                  className="min-h-9 px-3 rounded-full text-[0.6875rem] font-bold cursor-pointer shrink-0 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200"
                >
                  Resume
                </button>
              )}
              <button
                type="button"
                onClick={() => act(d, info.live)}
                className={`min-h-9 px-3 rounded-full text-[0.6875rem] font-bold cursor-pointer shrink-0 ${style.solid}`}
              >
                {info.action}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
