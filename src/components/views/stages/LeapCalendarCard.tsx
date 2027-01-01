import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { careToday } from '../../../lib/dayTimes';
import { LEAP_SOURCES, LEAP_STUDIES, compareFussy, dueDateProblem, leapBands, leapStart, type LeapBand } from '../../../lib/leapCalendar';
import { formatDateWords } from '../../../utils/formatDate';
import { ageDaysOnDate } from '../../../utils/milkTargets';
import { FoldCard } from '../../common/FoldCard';
import { SourceLinks } from '../StageGuidanceCard';

const cfg = APP_CONFIG.stages.leapCalendar;
const LISTED = 3;
const dates = (b: LeapBand) => `${formatDateWords(b.from)} to ${formatDateWords(b.to)}`;
const support = (b: LeapBand) => (b.supported ? 'Some support' : 'Weak support');
const MARK = {
  true: 'bg-amber-400 dark:bg-amber-500',
  false: 'border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/40',
};
const mark = (supported: boolean) => MARK[supported ? 'true' : 'false'];

/** Leap calendar on the stage page: folded, with how weak its evidence is beside every week. */
export const LeapCalendarCard: React.FC = () => {
  const { activeProfile, activities, updateProfile } = useApp();
  const [showStudies, setShowStudies] = useState(false);
  const [editDue, setEditDue] = useState(false);
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (activeProfile?.type !== 'baby') return null;
  const today = careToday();
  const start = leapStart(activeProfile);
  const bands = leapBands(start.date);
  const days = ageDaysOnDate(today, start.date);
  const ahead = bands.filter((b) => b.to >= today);
  if (days === null || ahead.length === 0) return null;

  const current = ahead[0].from <= today ? ahead[0] : null;
  const week = days / 7;
  const fromWeek = Math.max(0, Math.floor(week) - cfg.stripWeeksBefore);
  const x = (w: number) => ((w - fromWeek) / cfg.stripWeeks) * 100;
  const inStrip = bands.filter((b) => b.week - 1 >= fromWeek && b.week + 1 <= fromWeek + cfg.stripWeeks);
  const own = compareFussy(activities.activeRecords, bands, today);

  const saveDue = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = dueDateProblem(due, activeProfile.dateOfEvent);
    if (problem) return setError(problem);
    setSaving(true);
    const res = await updateProfile(activeProfile.id, { dueDate: due });
    setSaving(false);
    setError(res.error ?? null);
    if (!res.error) setEditDue(false);
  };

  return (
    <FoldCard
      title="Leap calendar"
      summary={current ? `Now: around week ${current.week}` : `Next: around week ${ahead[0].week}`}
      action={
        <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[0.6875rem] font-bold">
          Weak evidence
        </span>
      }
    >
      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3 text-xs leading-relaxed text-stone-800 dark:text-stone-200">
        <b>Something to compare with, not a forecast.</b> Weeks in which some babies are fussier. The idea comes from a study of 15
        mothers, and later small studies disagree. Many babies do not follow it.
      </div>

      <div className="relative h-14 mt-1" aria-hidden="true">
        <div className="absolute inset-x-0 top-4 h-5 rounded-full bg-stone-100 dark:bg-stone-800" />
        {inStrip.map((b) => (
          <React.Fragment key={b.week}>
            <span className={`absolute top-4 h-5 rounded-md ${mark(b.supported)}`} style={{ left: `${x(b.week - 1)}%`, width: `${(2 / cfg.stripWeeks) * 100}%` }} />
            <span className="absolute top-10 -translate-x-1/2 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300" style={{ left: `${x(b.week)}%` }}>
              {b.week}
            </span>
          </React.Fragment>
        ))}
        {week >= 0 && (
          <span className="absolute top-0 -translate-x-1/2 flex flex-col items-center" style={{ left: `${x(week)}%` }}>
            <span className="text-[0.6875rem] leading-none font-bold text-rose-700 dark:text-rose-400">Now</span>
            <span className="w-0.5 h-7 mt-0.5 bg-rose-600 dark:bg-rose-400" />
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-stone-600 dark:text-stone-300">
        {[true, false].map((s) => (
          <span key={String(s)} className="inline-flex items-center gap-1.5">
            <i className={`w-4 h-3 rounded-sm ${mark(s)}`} />
            {s ? 'Some support' : 'Weak support'}
          </span>
        ))}
      </div>

      <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
        {ahead.slice(0, LISTED).map((b) => (
          <li key={b.week} className="py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <b className="text-sm text-stone-900 dark:text-white">
                Around week {b.week}
                {b === current && <span className="ml-1.5 text-xs text-rose-700 dark:text-rose-400">now</span>}
              </b>
              <span className="text-xs text-stone-500 dark:text-stone-400">{dates(b)}</span>
            </div>
            <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
              {support(b)}.{' '}
              {b.supported
                ? 'A second study, of 30 mothers, also saw it, but not in every baby.'
                : 'The first study found it. Later studies did not agree on it.'}
            </p>
          </li>
        ))}
      </ul>

      <div className="rounded-2xl bg-fuchsia-50 dark:bg-fuchsia-950/30 border border-fuchsia-200 dark:border-fuchsia-900/60 p-3 text-xs leading-relaxed text-stone-800 dark:text-stone-200">
        <b className="block">{activeProfile.name}’s own fussy logs</b>
        {own.state === 'collecting' ? (
          <>
            Not enough yet to compare. It needs {cfg.minDays} days since the first fussy log (Rhythms, Activity, Fussy), with at
            least {cfg.minDaysEach} of them in the calendar’s weeks and {cfg.minDaysEach} outside.
          </>
        ) : (
          <>
            {own.insideMin} minutes a day in the calendar’s weeks ({own.insideDays} days), {own.outsideMin} in the others (
            {own.outsideDays} days).{' '}
            <b>
              {own.result === 'none'
                ? 'No clear difference so far.'
                : own.result === 'more'
                  ? 'More in the calendar’s weeks so far, which can still be chance.'
                  : 'Less in the calendar’s weeks so far: the calendar does not fit.'}
            </b>{' '}
            Days without a fussy log count as none.
          </>
        )}
      </div>

      <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-200">
        <b>Do not put illness down to a leap.</b> With a fever, refused feeds or crying that will not settle, call the doctor.
      </p>

      {editDue ? (
        <form onSubmit={saveDue} className="space-y-1.5">
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-200">
            Due date
            <span className="mt-1 flex gap-2">
              <input
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="flex-1 min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
              />
              <button type="submit" disabled={saving || !due} className="h-11 px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50">
                {saving ? 'Saving…' : 'Save'}
              </button>
            </span>
          </label>
          {error && <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}
        </form>
      ) : (
        <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
          {start.from === 'due'
            ? `Counted from the due date, ${formatDateWords(start.date)}, as in the first study.`
            : 'Counted from the birth date. The first study counted from the due date, which can move these weeks.'}{' '}
          <button
            type="button"
            onClick={() => {
              setDue(start.from === 'due' ? start.date : '');
              setEditDue(true);
            }}
            className="py-2 -my-2 font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
          >
            {start.from === 'due' ? 'Change' : 'Add the due date'}
          </button>
        </p>
      )}

      <button
        type="button"
        onClick={() => setShowStudies((v) => !v)}
        aria-expanded={showStudies}
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-xs font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
      >
        What the studies found
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${showStudies ? 'rotate-180' : ''}`} />
      </button>
      {showStudies && (
        <>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {LEAP_STUDIES.map((s) => (
              <li key={s.name} className="py-2 text-xs leading-relaxed">
                <b className="block text-sm text-stone-900 dark:text-white">{s.name}</b>
                <span className="block text-stone-500 dark:text-stone-400">{s.size}</span>
                <span className="block text-stone-700 dark:text-stone-200">{s.result}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-200">
            No large study has tested it. Skills are judged by the CDC and Singapore lists, never by this calendar.
          </p>
          <SourceLinks links={LEAP_SOURCES} />
        </>
      )}
    </FoldCard>
  );
};
