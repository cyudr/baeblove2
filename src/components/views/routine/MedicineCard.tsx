import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X, Trash2, Bell, Check, ClipboardList, ChevronDown } from 'lucide-react';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import { TimeShortcuts } from '../../common/TimeShortcuts';
import type { HealthRecord, MedicineCourse } from '../../../types';
import { SliderNumberField } from '../../common/SliderNumberField';
import { MedicineCoursesSheet } from './MedicineCoursesSheet';
import { DoseUnitPicker } from '../../common/DoseUnitPicker';
import { doseSliderFor, formatDoseUnit } from '../../../lib/doseUnits';
import {
  courseDoseWarning,
  courseStatus,
  describeFeedTiming,
  describeCourseDay,
  describeSchedule,
  doseFromCourse,
  formatCourseDose,
  isCourseDueAt,
  isCourseOnDay,
  sameMedicine,
} from '../../../lib/medicineCourses';
import { requestQuickLog, useQuickLogIntent } from '../../../lib/quickLogIntent';
import { RoutineLogToggle, ROUTINE_LOG_OPENS } from './RoutineLogToggle';
import { useRecordEditIntent } from '../../../lib/recordEditIntent';
import { unlockAlarmAudio } from '../../../utils/alarmTrigger';

const HOUR = 3_600_000;

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseLocal(date: string | null, time: string | null): number | null {
  if (!date) return null;
  const ms = new Date(`${date}T${(time ?? '00:00').slice(0, 5) || '00:00'}`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function formatWhen(ms: number, now: number): string {
  const d = new Date(ms);
  const sameDay = toDateStr(d) === toDateStr(new Date(now));
  const day = sameDay ? 'today' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return `${toTimeStr(d)} ${day}`;
}

function formatDose(r: HealthRecord): string {
  if (r.dose === null || r.dose === undefined) return '';
  const unit = formatDoseUnit(r.dose, r.dose_unit);
  return `${r.dose} ${unit}`.trim();
}

interface DoseForm {
  editingId: number | null;
  medicine: string;
  dose: string;
  unit: string;
  date: string;
  time: string;
  /** Hours to wait before the next dose; '' when the parent did not set one. */
  interval: string;
  caregiver: string;
  remark: string;
}

export interface ActiveMedicine {
  key: string;
  last: HealthRecord;
  lastMs: number;
  /** Earliest time the next dose is allowed, when a waiting time was saved. */
  nextMs: number | null;
}

/** Medicine doses with a valid date, newest first. */
export function getMedicineDoses(records: HealthRecord[]): Array<{ record: HealthRecord; ms: number }> {
  return records
    .filter((r) => (r.kind ?? 'medicine') === 'medicine' && (r.medicine ?? '').trim())
    .map((r) => ({ record: r, ms: parseLocal(r.date, r.time) }))
    .filter((d): d is { record: HealthRecord; ms: number } => d.ms !== null)
    .sort((a, b) => b.ms - a.ms);
}

/** One entry per medicine given in the last `activeWindowHours`, with when the next dose is allowed. */
export function getActiveMedicines(doses: Array<{ record: HealthRecord; ms: number }>, now: number): ActiveMedicine[] {
  const cutoff = now - APP_CONFIG.medicine.activeWindowHours * HOUR;
  const seen = new Set<string>();
  const out: ActiveMedicine[] = [];
  for (const d of doses) {
    const key = (d.record.medicine ?? '').trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (d.ms < cutoff) continue;
    const hours = Number(d.record.interval_hours);
    out.push({
      key,
      last: d.record,
      lastMs: d.ms,
      nextMs: Number.isFinite(hours) && hours > 0 ? d.ms + hours * HOUR : null,
    });
  }
  return out;
}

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

/**
 * Routine tab medicine card: log a dose, see when the next dose is allowed (from the waiting
 * time the parent enters) and set a reminder for it. Saved to the `health` table (kind 'medicine').
 * BaebLove never suggests a dose or a waiting time.
 */
export const MedicineCard: React.FC = () => {
  const { activeProfile, health, addAlarmRecord, alarmPreferences, alarmRecords, activeMedicineCourses } = useApp();
  const profileId = activeProfile?.id ?? '';

  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<DoseForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [remindedFor, setRemindedFor] = useState<number[]>([]);
  /** Courses sheet: closed (null), the list ('list'), or straight into a new course ('new'). */
  const [coursesOpen, setCoursesOpen] = useState<null | 'list' | 'new'>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  /** The card opens folded; the header shows a short course summary until it is expanded. */
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    const onVisible = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  /** Medicine doses, newest first. */
  const doses = useMemo(() => getMedicineDoses(health.activeRecords), [health.activeRecords]);

  /** Names used before, most recent first, for one-tap chips. */
  const knownMedicines = useMemo(() => {
    const seen = new Set<string>();
    const out: HealthRecord[] = [];
    for (const d of doses) {
      const key = (d.record.medicine ?? '').trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d.record);
    }
    return out;
  }, [doses]);

  const today = toDateStr(new Date(now));
  /** Courses that run today, for the "Courses today" list and the dose form chips. */
  const todaysCourses = useMemo(
    () => activeMedicineCourses.filter((c) => isCourseOnDay(c, today)),
    [activeMedicineCourses, today]
  );

  /** One line per medicine given in the last `activeWindowHours`; course medicines show in their course row. */
  const allActive = useMemo(() => getActiveMedicines(doses, now), [doses, now]);
  const active = allActive.filter((m) => !todaysCourses.some((c) => sameMedicine(c.medicine, m.last.medicine)));

  /** Folded summary, a few words: courses running today, and how many doses are due now. */
  const foldedSummary = useMemo(() => {
    if (activeMedicineCourses.length === 0) return 'No courses registered';
    const running = todaysCourses.length;
    if (running === 0) return 'No course running today';
    const due = todaysCourses.filter((c) => isCourseDueAt(c, courseStatus(c, health.activeRecords, now), now)).length;
    return `${running} ${running === 1 ? 'course' : 'courses'} running${due > 0 ? `, ${due} due now` : ''}`;
  }, [activeMedicineCourses.length, todaysCourses, health.activeRecords, now]);


  /** Warning when the dose in the form breaks its course's waiting time or 24-hour limit. */
  const formWarning = useMemo(() => {
    if (!form || !form.medicine.trim() || !form.date) return null;
    const course = activeMedicineCourses.find((c) => isCourseOnDay(c, form.date) && sameMedicine(c.medicine, form.medicine));
    if (!course) return null;
    const at = new Date(`${form.date}T${(form.time || '00:00').slice(0, 5)}`).getTime();
    if (!Number.isFinite(at)) return null;
    const others = health.activeRecords.filter((r) => r.id !== form.editingId);
    return courseDoseWarning(course, others, at);
  }, [form, activeMedicineCourses, health.activeRecords]);

  /** Courses running on the dose form's date (chips that fill in the form). */
  const formCourses = useMemo(
    () => (form ? activeMedicineCourses.filter((c) => isCourseOnDay(c, form.date || today)) : []),
    [activeMedicineCourses, form, today]
  );

  const openForm = (next: DoseForm) => {
    setError(null);
    setNotice(null);
    setForm(next);
  };

  const openFromCourse = (c: MedicineCourse) => {
    const at = new Date();
    openForm({
      editingId: null,
      ...doseFromCourse(c),
      date: toDateStr(at),
      time: toTimeStr(at),
      caregiver: doses[0]?.record.name ?? '',
    });
  };

  const openNew = (from?: HealthRecord) => {
    const at = new Date();
    openForm({
      editingId: null,
      medicine: from?.medicine ?? '',
      dose: from?.dose !== null && from?.dose !== undefined ? String(from.dose) : '',
      unit: from?.dose_unit ?? APP_CONFIG.medicine.doseUnits[0],
      date: toDateStr(at),
      time: toTimeStr(at),
      interval: from?.interval_hours ? String(from.interval_hours) : '',
      caregiver: doses[0]?.record.name ?? '',
      remark: '',
    });
  };

  const openEdit = (r: HealthRecord) => {
    openForm({
      editingId: r.id,
      medicine: r.medicine ?? '',
      dose: r.dose !== null && r.dose !== undefined ? String(r.dose) : '',
      unit: r.dose_unit ?? APP_CONFIG.medicine.doseUnits[0],
      date: r.date ?? '',
      time: (r.time ?? '').slice(0, 5),
      interval: r.interval_hours ? String(r.interval_hours) : '',
      caregiver: r.name ?? '',
      remark: r.remark ?? '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const medicine = form.medicine.trim();
    if (!medicine) {
      setError('Enter the medicine name.');
      return;
    }
    const dose = form.dose.trim() === '' ? null : Number(form.dose);
    if (dose !== null && (!Number.isFinite(dose) || dose <= 0)) {
      setError('The dose must be a number above 0, or leave it empty.');
      return;
    }
    if (dose !== null && !form.unit.trim()) {
      setError('Type the unit under Others, or pick one.');
      return;
    }
    const interval = form.interval.trim() === '' ? null : Number(form.interval);
    if (interval !== null && (!Number.isFinite(interval) || interval <= 0 || interval > 168)) {
      setError('The waiting time must be between 0 and 168 hours, or leave it empty.');
      return;
    }
    const at = parseLocal(form.date, form.time);
    if (at === null) {
      setError('Enter the date and time the dose was given.');
      return;
    }
    if (at > Date.now() + 5 * 60_000) {
      setError('The dose time is in the future. Check the date and time.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const payload: Partial<HealthRecord> = {
      date: form.date,
      time: form.time,
      kind: 'medicine',
      medicine,
      dose,
      dose_unit: dose !== null ? form.unit.trim() || null : null,
      interval_hours: interval,
      name: form.caregiver || null,
      remark: form.remark.trim() || null,
    };
    const res =
      form.editingId !== null ? await health.edit(form.editingId, payload) : await health.add(payload);
    setIsSaving(false);
    if (!res.record) {
      setError(res.error ?? 'Could not save this dose.');
      return;
    }
    if (interval !== null && !res.record.interval_hours) {
      setNotice(
        'The dose was saved, but the waiting time was not: the health table in Supabase has no interval_hours column yet. Run the one-line SQL from the BaebLove setup notes once, then edit this dose.'
      );
    }
    setForm(null);
  };

  const handleDelete = async () => {
    if (!form || form.editingId === null) return;
    if (!(await confirmDelete('medicine dose'))) return;
    const res = await health.remove(form.editingId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setForm(null);
  };

  /** A reminder saved in the database for this dose's next allowed time, so "Reminder set" survives a refresh and shows on every phone. */
  const hasSavedReminder = (m: ActiveMedicine): boolean => {
    if (m.nextMs === null) return false;
    const at = new Date(m.nextMs);
    const label = `${m.last.medicine}: next dose allowed`;
    return alarmRecords.some(
      (a) =>
        a.category === 'medication' &&
        a.alarm_label === label &&
        a.alarm_date === toDateStr(at) &&
        (a.alarm_time ?? '').slice(0, 5) === toTimeStr(at) &&
        a.status === 'active'
    );
  };

  const remind = async (m: ActiveMedicine) => {
    if (!profileId || m.nextMs === null || m.nextMs <= Date.now()) return;
    unlockAlarmAudio();
    const at = new Date(m.nextMs);
    const dose = formatDose(m.last);
    const res = await addAlarmRecord({
      profile_id: profileId,
      alarm_date: toDateStr(at),
      alarm_time: toTimeStr(at),
      alarm_label: `${m.last.medicine}: next dose allowed`,
      alarm_sound: alarmPreferences.defaultSound,
      alarmVolume: alarmPreferences.defaultVolumePct,
      status: 'active',
      repeat_rule: 'once',
      category: 'medication',
      snooze_minutes: alarmPreferences.defaultSnoozeMinutes,
      name: m.last.name || APP_CONFIG.alarms.defaultLoggedBy,
      remark: dose ? `Last dose ${dose} at ${toTimeStr(new Date(m.lastMs))}` : null,
    });
    if (res.error) {
      setNotice(`Could not set the reminder: ${res.error}`);
      return;
    }
    setRemindedFor((ids) => [...ids, m.last.id]);
    setNotice(`Reminder set for ${formatWhen(m.nextMs, Date.now())}. You can change it in Reminders.`);
  };

  // Routine Records and Settings History: edit a dose in this card's form (the edit lock was passed there).
  useRecordEditIntent('medicine', (record) => openEdit(record));

  useQuickLogIntent(['medicine'], () => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    openNew();
  });

  return (
    <div
      ref={cardRef}
      id="routine-medicine"
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="routine-medicine-body"
          className="min-w-0 min-h-10 flex items-center gap-1.5 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Medicine</h3>
            {!expanded && (
              <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">{foldedSummary}</span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setCoursesOpen('list')}
            disabled={!profileId}
            className="min-h-9 px-3 rounded-full text-xs font-bold text-rose-800 dark:text-rose-200 bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Courses
          </button>
          <button
            type="button"
            onClick={() => openNew()}
            disabled={!profileId}
            className="min-h-9 px-3 rounded-full text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Log a dose
          </button>
        </div>
      </div>

      {health.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Doses can't be saved yet: the health table is not in Supabase. Run the setup SQL once in the
          Supabase SQL Editor.
        </div>
      )}

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-100 flex items-start gap-2">
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="w-9 h-9 -my-1.5 -mr-1.5 shrink-0 flex items-center justify-center rounded-full cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {expanded && (
      <div id="routine-medicine-body" className="space-y-3">
      {todaysCourses.length > 0 && (
        <ul className="space-y-2" aria-label="Courses today">
          {todaysCourses.map((c) => {
            const st = courseStatus(c, health.activeRecords, now);
            const due = isCourseDueAt(c, st, now);
            const waiting = st.nextAllowedMs !== null && st.nextAllowedMs > now;
            const m = allActive.find((a) => sameMedicine(a.last.medicine, c.medicine));
            const done = st.remaining === 0;
            return (
              <li
                key={c.id}
                className={`rounded-2xl border p-3 space-y-2 ${
                  due
                    ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                    : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-white break-words">
                      {c.medicine}
                      {formatCourseDose(c) ? <span className="font-semibold"> · {formatCourseDose(c)}</span> : null}
                    </div>
                    <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
                      {describeSchedule(c)}
                      {c.feedTiming !== 'none' ? `, ${describeFeedTiming(c).toLowerCase()}` : ''}
                    </div>
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">{describeCourseDay(c, today)}</div>
                  </div>
                  <div className="text-right shrink-0 text-[0.6875rem]">
                    {st.planned !== null && (
                      <div className={`font-bold ${done ? 'text-emerald-700 dark:text-emerald-300' : 'text-stone-800 dark:text-stone-100'}`}>
                        {done ? 'All given today' : `${st.given} of ${st.planned} given today`}
                      </div>
                    )}
                    {st.maxPer24h !== null && (
                      <div
                        className={`font-bold ${
                          st.givenLast24h >= st.maxPer24h ? 'text-amber-800 dark:text-amber-200' : 'text-stone-800 dark:text-stone-100'
                        }`}
                      >
                        {st.givenLast24h} of up to {st.maxPer24h} in 24 hours
                      </div>
                    )}
                    {c.asNeeded && !waiting && (
                      <div className="font-semibold text-emerald-700 dark:text-emerald-300">Can be given now if needed</div>
                    )}
                    {st.planned === null && st.lastMs !== null && (
                      <div className="text-stone-600 dark:text-stone-300">
                        Last at <span className="font-mono tabular-nums">{formatWhen(st.lastMs, now)}</span>
                      </div>
                    )}
                    {waiting && (
                      <div className="font-semibold text-amber-800 dark:text-amber-200">
                        Next allowed at <span className="font-mono tabular-nums">{toTimeStr(new Date(st.nextAllowedMs!))}</span>
                      </div>
                    )}
                    {!waiting && !done && st.nextPlanned && (
                      <div className="text-stone-600 dark:text-stone-300">
                        Next at <span className="font-mono tabular-nums">{st.nextPlanned}</span>
                      </div>
                    )}
                    {due && <div className="font-bold text-rose-700 dark:text-rose-300">Due now</div>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openFromCourse(c)}
                    className="min-h-10 px-3 rounded-xl text-xs font-bold text-rose-800 dark:text-rose-200 bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-800 cursor-pointer"
                  >
                    Log a dose
                  </button>
                  {m && waiting &&
                    (remindedFor.includes(m.last.id) || hasSavedReminder(m) ? (
                      <span className="min-h-10 px-3 flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300">
                        <Bell className="w-3.5 h-3.5" />
                        Reminder set
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void remind(m)}
                        className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5" />
                        Remind me then
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {active.length === 0 && doses.length === 0 && todaysCourses.length === 0 && !health.isMissing && (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          No doses logged. Log each dose with the waiting time from the label, and this card shows when
          the next dose is allowed. For a medicine given over several days, add it under Courses.
        </p>
      )}

      {active.length > 0 && (
        <ul className="space-y-2">
          {active.map((m) => {
            const allowed = m.nextMs !== null && m.nextMs <= now;
            const waiting = m.nextMs !== null && m.nextMs > now;
            const minsLeft = waiting ? Math.ceil((m.nextMs! - now) / 60_000) : 0;
            return (
              <li
                key={m.key}
                className={`rounded-2xl border p-3 space-y-2 ${
                  waiting
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60'
                    : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-white break-words">
                      {m.last.medicine}
                    </div>
                    <div className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
                      Last dose{formatDose(m.last) ? ` ${formatDose(m.last)}` : ''} at{' '}
                      <span className="font-mono tabular-nums">{formatWhen(m.lastMs, now)}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {waiting && (
                      <>
                        <div className="text-[0.6875rem] font-semibold text-amber-800 dark:text-amber-200">
                          Next dose allowed at
                        </div>
                        <div className="text-lg font-black font-mono tabular-nums text-amber-900 dark:text-amber-100">
                          {toTimeStr(new Date(m.nextMs!))}
                        </div>
                        <div className="text-[0.6875rem] text-amber-800 dark:text-amber-200 font-mono tabular-nums">
                          {toDateStr(new Date(m.nextMs!)) !== toDateStr(new Date(now))
                            ? `${new Date(m.nextMs!).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, `
                            : ''}
                          in {minsLeft >= 60 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m` : `${minsLeft}m`}
                        </div>
                      </>
                    )}
                    {allowed && (
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        Next dose allowed now
                      </div>
                    )}
                    {m.nextMs === null && (
                      <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">No waiting time set</div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openNew(m.last)}
                    className="min-h-10 px-3 rounded-xl text-xs font-bold text-rose-800 dark:text-rose-200 bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-800 cursor-pointer"
                  >
                    Log this again
                  </button>
                  {waiting &&
                    (remindedFor.includes(m.last.id) || hasSavedReminder(m) ? (
                      <span className="min-h-10 px-3 flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300">
                        <Bell className="w-3.5 h-3.5" />
                        Reminder set
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void remind(m)}
                        className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5" />
                        Remind me then
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setForm(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Medicine dose"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {form.editingId !== null ? 'Edit dose' : 'Log a dose'}
              </h3>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Same toggle as the Routine log form: another kind hands the form over. */}
            {form.editingId === null && (
              <RoutineLogToggle
                selected={['medicine']}
                onToggle={(kind) => {
                  if (kind === 'medicine') return;
                  setForm(null);
                  requestQuickLog(ROUTINE_LOG_OPENS[kind]);
                }}
              />
            )}

            {/* Same order as every log form: when, what, amount, who, more (round 3 review, U20). */}
            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Given on
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            <TimeShortcuts onPick={(d, t) => setForm({ ...form, date: d, time: t })} />

            {formWarning && (
              <p role="status" className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-100">
                {formWarning}
              </p>
            )}

            {form.editingId === null && formCourses.length > 0 && (
              <div>
                <div className={`${labelClass} mb-1`}>From a course</div>
                <div className="flex flex-wrap gap-1.5">
                  {formCourses.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setForm({ ...form, ...doseFromCourse(c) })}
                      className={chipClass(sameMedicine(form.medicine, c.medicine))}
                    >
                      {c.medicine}
                      {formatCourseDose(c) ? ` · ${formatCourseDose(c)}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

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
              {knownMedicines.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {knownMedicines.slice(0, 6).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          medicine: r.medicine ?? '',
                          dose: r.dose !== null && r.dose !== undefined ? String(r.dose) : form.dose,
                          unit: r.dose_unit ?? form.unit,
                          interval: r.interval_hours ? String(r.interval_hours) : form.interval,
                        })
                      }
                      className={chipClass(
                        form.medicine.trim().toLowerCase() === (r.medicine ?? '').trim().toLowerCase()
                      )}
                    >
                      {r.medicine}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <DoseUnitPicker value={form.unit} onChange={(unit) => setForm({ ...form, unit })} />
            <SliderNumberField
              label="Dose given"
              unit={form.unit}
              value={form.dose}
              onChange={(v) => setForm({ ...form, dose: v })}
              range={doseSliderFor(form.unit)}
              labelClassName="text-stone-600 dark:text-stone-300"
              accentClassName="accent-rose-700"
            />

            <div>
              <div className={`${labelClass} mb-1`}>Wait before the next dose (hours)</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.medicine.intervalHourChoices.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setForm({ ...form, interval: form.interval === String(h) ? '' : String(h) })}
                    aria-label={`${h} hours`}
                    className={`${chipClass(form.interval === String(h))} min-w-[2.75rem]`}
                  >
                    {h}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Dose and wait come from the label or your doctor.
              </p>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Caregiver</div>
              <CaregiverChips value={form.caregiver} onChange={(v) => setForm({ ...form, caregiver: v })} />
            </div>

            <label className={`${labelClass} block`}>
              <span className="sr-only">Remark</span>
              <input
                type="text"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="Remark (optional), for example the reason"
                className={inputClass}
              />
            </label>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {form.editingId !== null && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-rose-700 hover:bg-rose-800 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {coursesOpen && (
        <MedicineCoursesSheet
          onClose={() => setCoursesOpen(null)}
          knownMedicines={knownMedicines.map((r) => r.medicine ?? '').filter(Boolean)}
          startWith={coursesOpen === 'new' ? 'new' : null}
        />
      )}
    </div>
  );
};
