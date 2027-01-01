import React, { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { getProfileNumericId } from '../../../lib/entriesStorage';
import { readTimer } from '../../../lib/sleepTimerStore';
import { readActivityTimer, TIMED_ACTIVITY_KINDS, type TimedActivityKind } from '../../../lib/activityTimerStore';
import { closeTimerDraft, useTimerDrafts, type TimerDraft } from '../../../lib/timerDrafts';
import { draftTitle } from '../../../utils/draftTitle';
import { canResumeDraft, resumeDraft } from '../../../lib/timerResume';
import { useResumeNotice } from '../../common/ResumeRecord';
import { formatDayLabel, toYmd } from '../../../utils/dayLabel';

export type ActivityDraftForm = 'sleep' | TimedActivityKind;
const FORMS: ActivityDraftForm[] = ['sleep', ...TIMED_ACTIVITY_KINDS];

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const timerRunsHere = (form: ActivityDraftForm, profileId: string) =>
  form === 'sleep' ? Boolean(readTimer(profileId)) : Boolean(readActivityTimer(profileId, form));

/**
 * Unfinished sleep, bath and activity logs of the open profile: timers stopped with "Finish later",
 * and timers that ended without a saved record (for example reset on an app version without drafts).
 */
export function useUnfinishedDrafts(profileId: string | undefined): TimerDraft[] {
  const drafts = useTimerDrafts();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return useMemo(() => {
    if (!profileId) return [];
    const pid = getProfileNumericId(profileId);
    return drafts
      .filter((d) => d.profileId === pid && FORMS.includes(d.form as ActivityDraftForm))
      .filter(
        (d) =>
          d.status === 'stopped' ||
          (d.status === 'running' &&
            now - d.updatedAtMs > APP_CONFIG.timerDrafts.orphanGraceMs &&
            !timerRunsHere(d.form as ActivityDraftForm, profileId))
      )
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
  }, [drafts, profileId, now]);
}

function draftWhen(d: TimerDraft): string {
  const day = formatDayLabel(toYmd(new Date(d.startedAtMs)));
  const end = d.endedAtMs !== null ? `to ${clock(d.endedAtMs)}` : 'timer stopped';
  return `${day} ${clock(d.startedAtMs)} ${end}`;
}

/** One row per unfinished log, with Discard, Resume (its timer runs again) and Finish (opens its form filled in). */
export const UnfinishedDrafts: React.FC<{
  drafts: TimerDraft[];
  profileId: string | undefined;
  onFinish: (draft: TimerDraft) => void;
}> = ({ drafts, profileId, onFinish }) => {
  const { notice, tell } = useResumeNotice();
  if (drafts.length === 0) return notice;
  const discard = async (d: TimerDraft) => {
    if (!(await confirmDelete(`unfinished ${draftTitle(d).toLowerCase()}`, draftWhen(d)))) return;
    closeTimerDraft(d.key, { status: 'discarded' });
  };
  return (
    <div className="space-y-1.5" aria-label="Unfinished logs">
      <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
        {drafts.length === 1 ? 'Unfinished log' : `${drafts.length} unfinished logs`}
      </div>
      {notice}
      {drafts.map((d) => {
        const style = DATA_KINDS[d.form as ActivityDraftForm];
        return (
          <div key={d.key} className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl ${style.soft}`}>
            <div className="min-w-0 flex-1">
              <div className={`text-xs font-bold truncate ${style.text}`}>{draftTitle(d)}</div>
              <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300 truncate">{draftWhen(d)}</div>
            </div>
            <button
              type="button"
              onClick={() => void discard(d)}
              className="min-h-9 px-2.5 rounded-full text-[0.6875rem] font-bold cursor-pointer bg-white/70 dark:bg-stone-900/60 text-stone-600 dark:text-stone-300"
            >
              Discard
            </button>
            {canResumeDraft(d) && (
              <button
                type="button"
                onClick={() => tell(resumeDraft(d, profileId))}
                className="min-h-9 px-2.5 rounded-full text-[0.6875rem] font-bold cursor-pointer bg-white/70 dark:bg-stone-900/60 text-stone-800 dark:text-stone-100"
              >
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => onFinish(d)}
              className={`min-h-9 px-3 rounded-full text-[0.6875rem] font-bold cursor-pointer ${style.solid}`}
            >
              Finish
            </button>
          </div>
        );
      })}
    </div>
  );
};
