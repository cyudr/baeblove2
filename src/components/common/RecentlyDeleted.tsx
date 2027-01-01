import React, { useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { describeDeleted, keptFor, ownerOf, sourceOf, type DeletedSource } from '../../lib/deletedRows';
import { getProfileNumericId } from '../../lib/entriesStorage';
import { restoreDeleted, useRecentlyDeleted, type DeletedRecord } from '../../lib/recentlyDeleted';
import { isRecentlyCancelled, reopenTimerDraft, requestDraftFinish, useTimerDrafts, type DraftForm, type TimerDraft } from '../../lib/timerDrafts';
import { canResumeDraft, resumeBlocked, resumeDraft, timerOfDeleted } from '../../lib/timerResume';
import { doesRecordMatchProfile } from '../../utils/care/growthRecords';
import { formatDayLabel, toYmd } from '../../utils/dayLabel';
import { draftTitle } from '../../utils/draftTitle';
import { useResumeNotice } from './ResumeRecord';

interface Item {
  key: string;
  goneAtMs: number;
  kind: DataKind;
  title: string;
  lines: string[];
  buttons: Array<{ label: string; run: () => void | Promise<void> }>;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
const NONE: DraftForm[] = [];

/**
 * Records deleted and timers cancelled in the last three days (owner, Jan 1 2027), under the list
 * they came from. Restore puts a record back as it was; Resume carries on with its timer.
 * Shows nothing while there is nothing to put back.
 */
export const RecentlyDeleted: React.FC<{
  /** Which records to list (sourceOf in deletedRows.ts); none given lists them all. */
  sources?: DeletedSource[];
  /** Cancelled timers to list. */
  forms?: DraftForm[];
  /** Names a built-in milestone by its id. */
  milestoneTitle?: (id: string) => string | undefined;
  /** On its own instead of at the bottom of a Records card. */
  card?: boolean;
}> = ({ sources, forms = NONE, milestoneTitle, card = false }) => {
  const { activeProfile } = useApp();
  const deleted = useRecentlyDeleted();
  const drafts = useTimerDrafts();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { notice, tell } = useResumeNotice();
  const bodyId = useId();
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const profileId = activeProfile?.id;
  const today = toYmd(new Date(now));

  const when = (date: string, time: string) => [date && formatDayLabel(date, today), time].filter(Boolean).join(' ');

  const restore = async (record: DeletedRecord, title: string) => {
    const res = await restoreDeleted(record);
    tell(res.error ? { ok: false, text: res.error } : { ok: true, text: `${title} is back in the list.` });
  };
  /** A deleted record comes back first; then its timer runs again. */
  const restoreAndResume = async (record: DeletedRecord) => {
    const timer = timerOfDeleted(record, profileId);
    if (!timer) return;
    const blocked = resumeBlocked(timer.form, profileId);
    if (blocked) {
      tell({ ok: false, text: blocked });
      return;
    }
    const res = await restoreDeleted(record);
    if (res.id === undefined) tell({ ok: false, text: res.error ?? 'Could not put this record back.' });
    else tell(timer.resume(res.id));
  };
  const finish = (d: TimerDraft) => {
    reopenTimerDraft(d.key, 'stopped');
    requestDraftFinish(d);
  };

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    for (const record of deleted) {
      if (sources && !sources.includes(sourceOf(record))) continue;
      const owner = ownerOf(record);
      if (owner && !doesRecordMatchProfile({ profile_id: owner }, activeProfile)) continue;
      if (now - record.deletedAtMs >= APP_CONFIG.recentlyDeleted.keepDays * 86_400_000) continue;
      const d = describeDeleted(record, milestoneTitle);
      list.push({
        key: record.key,
        goneAtMs: record.deletedAtMs,
        kind: d.kind,
        title: d.title,
        lines: [[when(d.date, d.time), d.detail].filter(Boolean).join(' · '), `Deleted, ${keptFor(record.deletedAtMs, now)}`],
        buttons: [
          ...(timerOfDeleted(record, profileId, now) ? [{ label: 'Resume', run: () => restoreAndResume(record) }] : []),
          { label: 'Restore', run: () => restore(record, d.title) },
        ],
      });
    }
    const pid = profileId ? getProfileNumericId(profileId) : null;
    for (const d of drafts) {
      if (!forms.includes(d.form) || !isRecentlyCancelled(d, now)) continue;
      const nursing = d.form === 'latch' || d.form === 'pump';
      if (!nursing && (pid === null || d.profileId !== pid)) continue;
      const goneAtMs = d.endedAtMs ?? d.updatedAtMs;
      list.push({
        key: d.key,
        goneAtMs,
        kind: d.form,
        title: draftTitle(d),
        lines: [
          `${when(toYmd(new Date(d.startedAtMs)), clock(d.startedAtMs))} to ${clock(goneAtMs)}`,
          `Cancelled timer, ${keptFor(goneAtMs, now)}`,
        ],
        buttons: [
          ...(canResumeDraft(d, now) ? [{ label: 'Resume', run: () => tell(resumeDraft(d, profileId)) }] : []),
          // Feed, latch and pump are finished from their own timer, so they only resume.
          ...(nursing || d.form === 'feed' ? [] : [{ label: 'Finish', run: () => finish(d) }]),
        ],
      });
    }
    return list.sort((a, b) => b.goneAtMs - a.goneAtMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleted, drafts, sources, forms, activeProfile, milestoneTitle, now]);

  if (items.length === 0 && !notice) return null;

  const run = async (action: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-recently-deleted
      aria-label="Recently deleted"
      className={
        card
          ? 'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden'
          : 'border-t border-stone-100 dark:border-stone-800'
      }
    >
      {items.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="w-full min-h-12 px-4 flex items-center gap-2 text-left text-xs font-bold text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer"
        >
          <History className="w-4 h-4 shrink-0 text-stone-400" aria-hidden="true" />
          <span className="flex-1 min-w-0">Recently deleted ({items.length})</span>
          <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
      {notice}
      {open && items.length > 0 && (
        <div id={bodyId}>
          <p className="px-4 pb-2 text-xs text-stone-500 dark:text-stone-400">
            Deleted records and cancelled timers stay here for {APP_CONFIG.recentlyDeleted.keepDays} days.
          </p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
            {items.map((it) => {
              const style = DATA_KINDS[it.kind];
              const Icon = style.icon;
              return (
                <li key={it.key} className="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
                    <Icon className={`w-4 h-4 ${style.text}`} />
                  </span>
                  <div className="flex-1 basis-40 min-w-0">
                    <div className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white break-words">{it.title}</div>
                    {it.lines.filter(Boolean).map((line) => (
                      <div key={line} className="text-xs text-stone-500 dark:text-stone-400 break-words">
                        {line}
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 ml-auto shrink-0">
                    {it.buttons.map((b) => (
                      <button
                        key={b.label}
                        type="button"
                        disabled={busy}
                        onClick={() => void run(b.run)}
                        aria-label={`${b.label} ${it.title} ${it.lines[0]}`}
                        className="min-h-11 px-3.5 rounded-full border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};
