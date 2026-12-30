import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useAnsweredChecks } from '../../../lib/answeredChecks';
import { doesRecordMatchProfile } from '../../../utils/careInterpreter';
import { activityKindOf, activitySpan } from '../../../utils/activitySummary';
import { findSleepGaps, type AnsweredTime, type AwakeEvent, type QuietTime, type SleepGap } from '../../../utils/sleepGaps';
import { formatSleepMinutes, noSleepSinceText, parseLocal, type SleepSpan } from '../../../utils/sleepSummary';
import { sleepTypeAt } from '../../../utils/sleepType';
import { chipClass, inputClass } from './sleepStyles';

const MINUTE = 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;

/** Long stretches without a logged sleep, with the quiet times in them that were not answered yet. */
export function useSleepGaps(spans: SleepSpan[], now: number) {
  const { activeProfile, routineRecords, activities, activeBreastfeedingSessions } = useApp();
  const [saved, save] = useAnsweredChecks<[...AnsweredTime, string]>('answered_sleep_gaps');
  const profileId = activeProfile?.id ?? '';
  const answered = useMemo<AnsweredTime[]>(() => saved.filter((a) => a[2] === profileId).map((a) => [a[0], a[1]]), [saved, profileId]);
  const addAnswered = (times: AnsweredTime[]) => save(times.map((t) => [...t, profileId]));
  const events = useMemo(() => {
    const out: AwakeEvent[] = [];
    for (const r of routineRecords) {
      const start = activeProfile && doesRecordMatchProfile(r, activeProfile) ? parseLocal(r.date, r.time) : null;
      if (start === null || !r.time) continue;
      const fed = (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
      out.push({ what: fed ? 'feed' : 'diaper', start, end: start + (r.feed_duration_min ?? 0) * MINUTE });
    }
    for (const s of activeBreastfeedingSessions) {
      const start = s.sessionType === 'latch' ? parseLocal(s.date, s.time) : null;
      if (start !== null) out.push({ what: 'latch', start, end: start + s.durationMin * MINUTE });
    }
    for (const a of activities.activeRecords) {
      const span = activitySpan(a);
      if (span) out.push({ what: activityKindOf(a) === 'fussy' ? 'fussy spell' : activityKindOf(a), ...span });
    }
    return out;
  }, [routineRecords, activeBreastfeedingSessions, activities.activeRecords, activeProfile]);
  // Changes with the records and the hour, not with every tick.
  const hour = Math.floor(now / (60 * MINUTE)) + 1;
  const gaps = useMemo(() => findSleepGaps(spans, events, answered, hour * 60 * MINUTE), [spans, events, answered, hour]);
  return { gaps, addAnswered };
}

type Answer = 'asleep' | 'awake' | 'unknown';
interface Choice {
  answer: Answer | null;
  start: string;
  end: string;
  editing: boolean;
}

const newChoice = (q: QuietTime): Choice => ({ answer: null, start: clock(q.start), end: clock(q.end), editing: false });

/** The typed times on the days of the quiet time; null when they do not fit in the gap. */
function choiceSpan(gap: SleepGap, q: QuietTime, c: Choice): { start: number; end: number } | null {
  const near = (hhmm: string, at: number) =>
    [-1, 0, 1]
      .map((d) => {
        const day = new Date(at);
        day.setDate(day.getDate() + d);
        return parseLocal(ymd(day.getTime()), hhmm);
      })
      .filter((ms): ms is number => ms !== null)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? null;
  const start = c.start ? near(c.start, q.start) : null;
  const end = c.end ? near(c.end, q.end) : null;
  if (start === null || end === null || end <= start) return null;
  // The gap's own times can have lost their seconds.
  return start >= gap.start - MINUTE && end <= gap.end + MINUTE ? { start, end } : null;
}

/** "Was baby asleep?": one gap at a time, newest first. Nothing is saved before Save. */
export const SleepGapsSheet: React.FC<{
  gaps: SleepGap[];
  addAnswered: (times: AnsweredTime[]) => void;
  caregiver: string | null;
  onClose: () => void;
}> = ({ gaps, addAnswered, caregiver, onClose }) => {
  const { activeProfile, sleep } = useApp();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [skipped, setSkipped] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = gaps.filter((g) => !skipped.includes(g.start));
  const gap = left[0];
  const name = activeProfile?.name ?? 'baby';

  const at = (q: QuietTime) => choices[q.start] ?? newChoice(q);
  const set = (q: QuietTime, next: Partial<Choice>) => {
    setError(null);
    setChoices((all) => ({ ...all, [q.start]: { ...(all[q.start] ?? newChoice(q)), ...next } }));
  };
  const picked = gap ? gap.quiet.filter((q) => at(q).answer !== null) : [];
  const asleep = picked.filter((q) => at(q).answer === 'asleep');

  const save = async () => {
    if (!gap || saving) return;
    const spans = asleep.map((q) => choiceSpan(gap, q, at(q)));
    if (spans.some((s) => s === null)) return setError(`The times must fall between ${clock(gap.start)} and ${clock(gap.end)}.`);
    const sorted = [...(spans as Array<{ start: number; end: number }>)].sort((a, b) => a.start - b.start);
    if (sorted.some((s, i) => i > 0 && s.start < sorted[i - 1].end)) return setError('Two of these sleeps overlap.');
    setSaving(true);
    const done: AnsweredTime[] = picked.filter((q) => at(q).answer !== 'asleep').map((q) => [q.start, q.end]);
    for (const [i, q] of asleep.entries()) {
      const { start, end } = spans[i]!;
      const res = await sleep.add({
        date: ymd(start),
        time: clock(start),
        end_date: ymd(end),
        end_time: clock(end),
        duration_min: Math.round((end - start) / MINUTE),
        sleep_type: sleepTypeAt(new Date(start)),
        place: null,
        name: caregiver,
        remark: 'Filled in later, times from the quiet hours',
      });
      if (!res.record) {
        addAnswered(done);
        setSaving(false);
        return setError(res.error ?? 'Could not save this sleep.');
      }
      done.push([q.start, q.end]);
    }
    addAnswered(done);
    setSaving(false);
    setChoices({});
  };

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={saving ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Was ${name} asleep?`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-stone-900 dark:text-white">Was {name} asleep?</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {!gap ? (
          <>
            <p className="text-sm text-stone-600 dark:text-stone-300">No more times to check.</p>
            <button type="button" onClick={onClose} className="w-full min-h-12 rounded-2xl bg-indigo-700 text-white text-sm font-bold cursor-pointer">
              Done
            </button>
          </>
        ) : (
          <>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              No sleep is logged from {noSleepSinceText(gap.start)} to {noSleepSinceText(gap.end)}.
              Nothing else is logged at these times:
            </p>
            {gap.quiet.map((q) => {
              const c = at(q);
              return (
                <div key={q.start} className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 space-y-2">
                  <div>
                    <div className="text-sm font-bold tabular-nums text-stone-900 dark:text-white">
                      {clock(q.start)} to {clock(q.end)}
                    </div>
                    <div className="text-xs text-stone-600 dark:text-stone-300">
                      {formatSleepMinutes((q.end - q.start) / MINUTE)}
                      {q.after ? `, after the ${clock(q.after.at)} ${q.after.what}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${clock(q.start)} to ${clock(q.end)}`}>
                    {(
                      [
                        ['asleep', 'Asleep'],
                        ['awake', 'Awake'],
                        ['unknown', 'Do not know'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={c.answer === value}
                        onClick={() => set(q, { answer: c.answer === value ? null : value, editing: false })}
                        className={chipClass(c.answer === value)}
                      >
                        {label}
                      </button>
                    ))}
                    <button type="button" aria-expanded={c.editing} onClick={() => set(q, { answer: 'asleep', editing: !c.editing })} className={chipClass(false)}>
                      Change times
                    </button>
                  </div>
                  {c.editing && (
                    <div className="grid grid-cols-2 gap-2 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      <label className="min-w-0">
                        Fell asleep
                        <input type="time" value={c.start} onChange={(e) => set(q, { start: e.target.value })} className={inputClass} />
                      </label>
                      <label className="min-w-0">
                        Woke up
                        <input type="time" value={c.end} onChange={(e) => set(q, { end: e.target.value })} className={inputClass} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
            <p className="text-xs text-stone-500 dark:text-stone-400">Nothing is saved until you tap Save. The times are guesses, so change them if you know better.</p>
            <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white dark:bg-stone-900 border-t border-stone-100 dark:border-stone-800 space-y-2">
              {error && <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
              <div className="flex gap-2">
                {left.length > 1 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setSkipped((s) => [...s, gap.start])}
                    className="min-h-12 px-4 rounded-2xl border border-stone-200 dark:border-stone-700 text-sm font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
                  >
                    Later
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || picked.length === 0}
                  className="flex-1 min-h-12 rounded-2xl bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving…' : asleep.length > 0 ? `Save ${asleep.length} ${asleep.length === 1 ? 'sleep' : 'sleeps'}` : 'Save'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
