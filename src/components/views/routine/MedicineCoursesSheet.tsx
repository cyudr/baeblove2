import React, { useMemo, useState } from 'react';
import { ChevronDown, History, Pencil, Plus, Square, Trash2, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import type { MedicineCourse, MedicineFeedTiming } from '../../../types';
import { SliderNumberField } from '../../common/SliderNumberField';
import { DoseUnitPicker } from '../../common/DoseUnitPicker';
import { FeedWindowSlider } from '../../common/FeedWindowSlider';
import { doseSliderFor } from '../../../lib/doseUnits';
import { deleteWithUndo, useIsPendingDelete } from '../../../lib/undoStore';
import {
  addDays,
  courseDoseRecords,
  courseLastDay,
  daysBetween,
  describeCourseDay,
  describeFeedTiming,
  describeWindow,
  feedWindow,
  describeSchedule,
  formatCourseDose,
  isCourseEnded,
  pastCourses,
  toDateStr,
} from '../../../lib/medicineCourses';
import { formatDateWords } from '../../../utils/formatDate';

const COURSE = APP_CONFIG.medicine.courses;
const FEED_TIMINGS: MedicineFeedTiming[] = ['none', 'with', 'relative'];

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-rose-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean) {
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-rose-700 border-rose-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

interface CourseForm {
  id?: string;
  medicine: string;
  dose: string;
  unit: string;
  /** '' = only when needed */
  timesPerDay: string;
  /** Only when needed: most doses in 24 hours, '' = no limit. */
  maxPer24h: string;
  useTimes: boolean;
  times: string[];
  interval: string;
  feedTiming: MedicineFeedTiming;
  /** 'Relative to a feed' window, signed minutes (negative = before the feed). */
  window: [number, number];
  startDate: string;
  /** '' = until stopped */
  endDate: string;
  remark: string;
  createdAt?: string;
  stoppedAt?: string | null;
  loggedBy?: string | null;
}

const DEFAULT_TIMES = ['08:00', '14:00', '20:00', '02:00', '11:00', '17:00'];

function emptyForm(): CourseForm {
  return {
    medicine: '',
    dose: '',
    unit: APP_CONFIG.medicine.doseUnits[0],
    timesPerDay: '1',
    maxPer24h: '',
    useTimes: false,
    times: [],
    interval: '',
    feedTiming: 'none',
    window: [...COURSE.feedRelativeDefault] as [number, number],
    startDate: toDateStr(new Date()),
    endDate: '',
    remark: '',
  };
}

function formFromCourse(c: MedicineCourse): CourseForm {
  return {
    id: c.id,
    medicine: c.medicine,
    dose: c.dose !== null && c.dose !== undefined ? String(c.dose) : '',
    unit: c.doseUnit ?? APP_CONFIG.medicine.doseUnits[0],
    timesPerDay: c.asNeeded ? '' : String(c.timesPerDay || 1),
    maxPer24h: c.asNeeded && c.maxPer24h ? String(c.maxPer24h) : '',
    useTimes: Boolean(c.times?.length),
    times: c.times ?? [],
    interval: c.intervalHours ? String(c.intervalHours) : '',
    // Older "before" / "after" courses open as a window relative to the feed.
    feedTiming: c.feedTiming === 'before' || c.feedTiming === 'after' ? 'relative' : c.feedTiming ?? 'none',
    window:
      c.feedTiming === 'relative' || c.feedTiming === 'before' || c.feedTiming === 'after'
        ? (feedWindow(c) ?? [...COURSE.feedRelativeDefault])
        : ([...COURSE.feedRelativeDefault] as [number, number]),
    startDate: c.startDate,
    endDate: c.endDate ?? '',
    remark: c.remark ?? '',
    createdAt: c.createdAt,
    stoppedAt: c.stoppedAt ?? null,
    loggedBy: c.loggedBy ?? null,
  };
}

interface Props {
  onClose: () => void;
  /** Medicine names used before, for one-tap chips. */
  knownMedicines: string[];
  /** Open with this course's edit form (or a new one when 'new'). */
  startWith?: MedicineCourse | 'new' | null;
}

/**
 * Register, edit and end medicine courses for the active child (stored in `entries`,
 * entry_type 'medicine_course'). Doses, times and waiting times are what the parent enters.
 */
export const MedicineCoursesSheet: React.FC<Props> = ({ onClose, knownMedicines, startWith }) => {
  const { activeMedicineCourses, saveMedicineCourse, deleteMedicineCourse, health } = useApp();
  const isPending = useIsPendingDelete();
  const [form, setForm] = useState<CourseForm | null>(() =>
    startWith === 'new' ? emptyForm() : startWith ? formFromCourse(startWith) : null
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** "Past courses" view: every ended course with the doses logged while it ran. */
  const [showPast, setShowPast] = useState(false);
  const [openDoses, setOpenDoses] = useState<string | null>(null);
  const today = toDateStr(new Date());

  const visible = activeMedicineCourses.filter((c) => !isPending(`medicine-course:${c.id}`));
  const running = visible.filter((c) => !isCourseEnded(c, today));
  const ended = useMemo(
    () =>
      visible.filter((c) => {
        if (!isCourseEnded(c, today)) return false;
        const last = c.stoppedAt?.slice(0, 10) || c.endDate || c.startDate;
        return daysBetween(last, today) <= COURSE.endedListDays;
      }),
    [visible, today]
  );
  const past = useMemo(() => pastCourses(visible, today), [visible, today]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const medicine = form.medicine.trim();
    if (!medicine) return setError('Enter the medicine name.');
    const dose = form.dose.trim() === '' ? null : Number(form.dose);
    if (dose !== null && (!Number.isFinite(dose) || dose <= 0)) {
      return setError('The dose must be a number above 0, or leave it empty.');
    }
    if (dose !== null && !form.unit.trim()) return setError('Type the unit under Others, or pick one.');
    const asNeeded = form.timesPerDay === '';
    const timesPerDay = asNeeded ? 1 : Number(form.timesPerDay);
    const times = !asNeeded && form.useTimes ? form.times.slice(0, timesPerDay).filter(Boolean).sort() : [];
    const interval = form.interval === '' ? null : Number(form.interval);
    if (!form.startDate) return setError('Enter the start date.');
    if (form.endDate && form.endDate < form.startDate) return setError('The last day is before the start date.');
    setSaving(true);
    setError(null);
    const res = await saveMedicineCourse({
      id: form.id,
      medicine,
      dose,
      doseUnit: dose !== null ? form.unit.trim() || null : null,
      timesPerDay,
      times,
      intervalHours: interval,
      asNeeded,
      maxPer24h: asNeeded && form.maxPer24h !== '' ? Number(form.maxPer24h) : null,
      feedTiming: form.feedTiming,
      feedOffsetMin: form.feedTiming === 'relative' ? form.window[0] : null,
      feedOffsetMaxMin: form.feedTiming === 'relative' ? form.window[1] : null,
      startDate: form.startDate,
      endDate: form.endDate || null,
      stoppedAt: form.stoppedAt ?? null,
      remark: form.remark.trim() || null,
      loggedBy: form.loggedBy ?? null,
      createdAt: form.createdAt,
    });
    setSaving(false);
    if (res.error) return setError(res.error);
    setForm(null);
  };

  const stopToday = async (c: MedicineCourse) => {
    const res = await saveMedicineCourse({ ...c, stoppedAt: addDays(today, 1) });
    if (res.error) setError(res.error);
  };

  const restart = async (c: MedicineCourse) => {
    const res = await saveMedicineCourse({ ...c, stoppedAt: null, endDate: c.endDate && c.endDate < today ? null : c.endDate });
    if (res.error) setError(res.error);
  };

  const remove = (c: MedicineCourse) => {
    setForm(null);
    deleteWithUndo(`medicine-course:${c.id}`, `${c.medicine} course`, () => void deleteMedicineCourse(c.id));
  };

  const endChoice = (days: number) => addDays(form?.startDate || today, days - 1);
  const slider = doseSliderFor(form?.unit ?? 'mL');

  const courseRow = (c: MedicineCourse, isEnded: boolean) => (
    <li
      key={c.id}
      className="rounded-2xl border p-3 space-y-2 bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-stone-900 dark:text-white break-words">
            {c.medicine}
            {formatCourseDose(c) ? <span className="font-semibold"> · {formatCourseDose(c)}</span> : null}
          </div>
          <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">{describeSchedule(c)}</div>
          {c.feedTiming !== 'none' && (
            <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">{describeFeedTiming(c)}</div>
          )}
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            {isEnded
              ? `Ended ${c.stoppedAt ? 'early' : `on ${c.endDate}`}`
              : `${describeCourseDay(c, today)}${c.endDate ? `, last day ${c.endDate}` : ', until you end it'}`}
          </div>
          {c.remark && <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">{c.remark}</div>}
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setForm(formFromCourse(c));
          }}
          aria-label={`Edit ${c.medicine} course`}
          className="w-10 h-10 shrink-0 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {isEnded ? (
          <button
            type="button"
            onClick={() => void restart(c)}
            className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 cursor-pointer"
          >
            Start again
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void stopToday(c)}
            className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            End after today
          </button>
        )}
      </div>
    </li>
  );

  const pastRow = (c: MedicineCourse) => {
    const doses = courseDoseRecords(c, health.activeRecords, today);
    const last = courseLastDay(c);
    const open = openDoses === c.id;
    return (
      <li
        key={c.id}
        className="rounded-2xl border p-3 space-y-2 bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-bold text-stone-900 dark:text-white break-words">
              {c.medicine}
              {formatCourseDose(c) ? <span className="font-semibold"> · {formatCourseDose(c)}</span> : null}
            </div>
            <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
              {formatDateWords(c.startDate)}
              {last && last !== c.startDate ? ` to ${formatDateWords(last)}` : ''}
              {last ? ` (${Math.max(1, daysBetween(c.startDate, last) + 1)} ${daysBetween(c.startDate, last) === 0 ? 'day' : 'days'})` : ''}
              {c.stoppedAt ? ', ended early' : ''}
            </div>
            <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">{describeSchedule(c)}</div>
            {c.remark && <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">{c.remark}</div>}
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setForm(formFromCourse(c));
            }}
            aria-label={`Edit ${c.medicine} course`}
            className="w-10 h-10 shrink-0 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOpenDoses(open ? null : c.id)}
            disabled={doses.length === 0}
            aria-expanded={open}
            className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-default"
          >
            {doses.length === 0 ? 'No doses logged' : `${doses.length} ${doses.length === 1 ? 'dose' : 'doses'} logged`}
            {doses.length > 0 && <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />}
          </button>
          <button
            type="button"
            onClick={() => void restart(c)}
            className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 cursor-pointer"
          >
            Start again
          </button>
        </div>
        {open && doses.length > 0 && (
          <ul className="divide-y divide-stone-200 dark:divide-stone-700 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
            {doses.map((r) => (
              <li key={r.id} className="px-3 py-2 flex items-baseline justify-between gap-2 text-xs">
                <span className="text-stone-800 dark:text-stone-100">
                  {formatDateWords(r.date)}
                  {r.time ? <span className="font-mono tabular-nums"> {r.time.slice(0, 5)}</span> : null}
                </span>
                <span className="font-semibold text-stone-900 dark:text-white text-right">
                  {formatCourseDose({ dose: r.dose, doseUnit: r.dose_unit }) || 'Given'}
                  {r.name ? <span className="font-normal text-stone-500 dark:text-stone-400"> · {r.name}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Medicine courses"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-stone-900 dark:text-white">
            {form ? (form.id ? 'Edit course' : 'New course') : showPast ? 'Past courses' : 'Medicine courses'}
          </h3>
          <button
            type="button"
            onClick={form ? () => setForm(null) : showPast ? () => setShowPast(false) : onClose}
            aria-label={form || showPast ? 'Back to courses' : 'Close'}
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!form && showPast && (
          <>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Every course that has ended, most recent first. Tap the doses line to see each dose logged while the
              course ran.
            </p>
            {past.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">No past courses yet.</p>
            ) : (
              <ul className="space-y-2">{past.map(pastRow)}</ul>
            )}
            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}
          </>
        )}

        {!form && !showPast && (
          <>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Register each medicine your doctor or pharmacist gave, with its dose and schedule. The dose form
              fills in from a course, and the feed form shows a course tied to feeds.
            </p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setForm(emptyForm());
              }}
              className="w-full min-h-11 rounded-2xl text-sm font-bold text-white bg-rose-700 hover:bg-rose-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add a course
            </button>
            {running.length === 0 && ended.length === 0 && (
              <p className="text-xs text-stone-500 dark:text-stone-400">No courses yet.</p>
            )}
            {running.length > 0 && <ul className="space-y-2">{running.map((c) => courseRow(c, false))}</ul>}
            {ended.length > 0 && (
              <div className="space-y-2">
                <div className={labelClass}>Ended</div>
                <ul className="space-y-2">{ended.map((c) => courseRow(c, true))}</ul>
              </div>
            )}
            {past.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setShowPast(true);
                }}
                className="w-full min-h-11 rounded-2xl text-sm font-bold text-stone-800 dark:text-stone-100 bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <History className="w-4 h-4" />
                Past courses ({past.length})
              </button>
            )}
            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}
          </>
        )}

        {form && (
          <form onSubmit={save} className="space-y-3.5">
            <div>
              <label className={`${labelClass} block`}>
                Medicine
                <input
                  type="text"
                  value={form.medicine}
                  onChange={(e) => setForm({ ...form, medicine: e.target.value })}
                  placeholder="Name on the label"
                  className={inputClass}
                />
              </label>
              {knownMedicines.length > 0 && !form.id && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {knownMedicines.slice(0, 6).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setForm({ ...form, medicine: name })}
                      className={chipClass(form.medicine.trim().toLowerCase() === name.trim().toLowerCase())}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <DoseUnitPicker value={form.unit} onChange={(unit) => setForm({ ...form, unit })} />
            <SliderNumberField
              label="Dose each time"
              unit={form.unit}
              value={form.dose}
              onChange={(v) => setForm({ ...form, dose: v })}
              range={slider}
              labelClassName="text-stone-600 dark:text-stone-300"
              accentClassName="accent-rose-700"
            />

            <div>
              <div className={`${labelClass} mb-1`}>How often</div>
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setForm({ ...form, timesPerDay: String(n) })}
                    className={chipClass(form.timesPerDay === String(n))}
                  >
                    {n === 1 ? 'Once a day' : `${n} times a day`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setForm({ ...form, timesPerDay: '' })}
                  className={chipClass(form.timesPerDay === '')}
                >
                  Only when needed
                </button>
              </div>
            </div>

            {form.timesPerDay === '' && (
              <div>
                <div className={`${labelClass} mb-1`}>At most in 24 hours</div>
                <div className="flex flex-wrap gap-1.5">
                  {COURSE.asNeededMaxChoices.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setForm({ ...form, maxPer24h: String(n) })}
                      className={chipClass(form.maxPer24h === String(n))}
                    >
                      {n === 1 ? 'Once' : `${n} times`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, maxPer24h: '' })}
                    className={chipClass(form.maxPer24h === '')}
                  >
                    No limit
                  </button>
                </div>
                <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Give it only when needed. The card counts the doses in the last 24 hours and shows when the next one
                  is allowed, from this limit and the wait between doses.
                </p>
              </div>
            )}

            {form.timesPerDay !== '' && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.useTimes}
                    onChange={(e) => {
                      const n = Number(form.timesPerDay) || 1;
                      const times = Array.from({ length: n }, (_, i) => form.times[i] ?? DEFAULT_TIMES[i] ?? '08:00');
                      setForm({ ...form, useTimes: e.target.checked, times });
                    }}
                    className="w-4 h-4 accent-rose-700"
                  />
                  Set the times of day
                </label>
                {form.useTimes && (
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: Number(form.timesPerDay) || 1 }, (_, i) => (
                      <input
                        key={i}
                        type="time"
                        aria-label={`Dose ${i + 1} time`}
                        value={form.times[i] ?? ''}
                        onChange={(e) => {
                          const times = [...form.times];
                          times[i] = e.target.value;
                          setForm({ ...form, times });
                        }}
                        className={`${inputClass} mt-0 font-mono tabular-nums`}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className={`${labelClass} mb-1`}>Wait between doses</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.medicine.intervalHourChoices.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setForm({ ...form, interval: form.interval === String(h) ? '' : String(h) })}
                    className={chipClass(form.interval === String(h))}
                  >
                    {h} hours
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Timing with feeds</div>
              <div className="flex flex-wrap gap-1.5">
                {FEED_TIMINGS.map((t) => (
                  <button key={t} type="button" onClick={() => setForm({ ...form, feedTiming: t })} className={chipClass(form.feedTiming === t)}>
                    {COURSE.feedTimingLabels[t]}
                  </button>
                ))}
              </div>
              {form.feedTiming === 'relative' && (
                <div className="mt-2 space-y-1.5">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">{describeWindow(form.window)}</div>
                  <FeedWindowSlider
                    value={form.window}
                    onChange={(w) => setForm({ ...form, window: w })}
                    span={COURSE.feedRelativeSpanMinutes}
                    step={COURSE.feedRelativeStep}
                  />
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Before counts back from the start of the feed, after counts on from its end. A dose logged with
                    a feed is saved at the middle of this time.
                  </p>
                </div>
              )}
              {form.feedTiming !== 'none' && (
                <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  The feed form shows this medicine when a dose is due, so you can log both together.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Start date
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Last day
                <input
                  type="date"
                  value={form.endDate}
                  min={form.startDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COURSE.dayChoices.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setForm({ ...form, endDate: endChoice(d) })}
                  className={chipClass(form.endDate === endChoice(d))}
                >
                  {d} days
                </button>
              ))}
              <button type="button" onClick={() => setForm({ ...form, endDate: '' })} className={chipClass(form.endDate === '')}>
                Until I end it
              </button>
            </div>

            <label className={`${labelClass} block`}>
              Remark
              <input
                type="text"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="Optional, for example the reason or who prescribed it"
                className={inputClass}
              />
            </label>

            <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Use the dose and schedule from the label or from your doctor or pharmacist. baeblove only keeps
              track; it does not suggest doses.
            </p>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {form.id && (
                <button
                  type="button"
                  onClick={() => {
                    const c = activeMedicineCourses.find((x) => x.id === form.id);
                    if (c) remove(c);
                  }}
                  className="min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-rose-700 hover:bg-rose-800 cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save course'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
