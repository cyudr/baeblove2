import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pill, Plus, Lock, X, Trash2, Bell, Check } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import { EditAuthModal } from '../../modals/EditAuthModal';
import type { HealthRecord } from '../../../types';
import { useQuickLogIntent } from '../../../lib/quickLogIntent';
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
  const day = sameDay ? 'today' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${toTimeStr(d)} ${day}`;
}

function formatDose(r: HealthRecord): string {
  if (r.dose === null || r.dose === undefined) return '';
  const unit = r.dose === 1 && r.dose_unit === 'drops' ? 'drop' : r.dose_unit ?? '';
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

interface ActiveMedicine {
  key: string;
  last: HealthRecord;
  lastMs: number;
  /** Earliest time the next dose is allowed, when a waiting time was saved. */
  nextMs: number | null;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-teal-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean) {
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-teal-700 border-teal-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

/**
 * Growth tab medicine card: log a dose, see when the next dose is allowed (from the waiting
 * time the parent enters) and set a reminder for it. Saved to the `health` table (kind 'medicine').
 * BaeLove never suggests a dose or a waiting time.
 */
export const MedicineCard: React.FC = () => {
  const { activeProfile, health, addAlarmRecord, alarmPreferences } = useApp();
  const profileId = activeProfile?.id ?? '';

  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<DoseForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<HealthRecord | null>(null);
  const [remindedFor, setRemindedFor] = useState<number[]>([]);
  const cardRef = useRef<HTMLDivElement | null>(null);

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
  const doses = useMemo(() => {
    return health.activeRecords
      .filter((r) => (r.kind ?? 'medicine') === 'medicine' && (r.medicine ?? '').trim())
      .map((r) => ({ record: r, ms: parseLocal(r.date, r.time) }))
      .filter((d): d is { record: HealthRecord; ms: number } => d.ms !== null)
      .sort((a, b) => b.ms - a.ms);
  }, [health.activeRecords]);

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

  /** One line per medicine given in the last `activeWindowHours`. */
  const active = useMemo<ActiveMedicine[]>(() => {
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
  }, [doses, now]);

  const recent = doses.slice(0, APP_CONFIG.medicine.recentCount);

  const openForm = (next: DoseForm) => {
    setError(null);
    setNotice(null);
    setConfirmDelete(false);
    setForm(next);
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
      dose_unit: dose !== null ? form.unit : null,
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
        'The dose was saved, but the waiting time was not: the health table in Supabase has no interval_hours column yet. Run the one-line SQL from the BaeLove setup notes once, then edit this dose.'
      );
    }
    setForm(null);
  };

  const handleDelete = async () => {
    if (!form || form.editingId === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await health.remove(form.editingId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setForm(null);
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

  useQuickLogIntent(['medicine'], () => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    openNew();
  });

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
          <Pill className="w-3.5 h-3.5" />
          Medicine
        </div>
        <button
          type="button"
          onClick={() => openNew()}
          disabled={!profileId}
          className="min-h-9 px-3 rounded-full text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          Log a dose
        </button>
      </div>

      {health.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Doses can't be saved yet: the health table is not in Supabase. Run the setup SQL once in the
          Supabase SQL Editor.
        </div>
      )}

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900/60 text-xs text-teal-900 dark:text-teal-100 flex items-start gap-2">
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

      {active.length === 0 && recent.length === 0 && !health.isMissing && (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          No doses logged. Log each dose with the waiting time from the label, and this card shows when
          the next dose is allowed.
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
                            ? `${new Date(m.nextMs!).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, `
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
                    className="min-h-10 px-3 rounded-xl text-xs font-bold text-teal-800 dark:text-teal-200 bg-white dark:bg-stone-900 border border-teal-200 dark:border-teal-800 cursor-pointer"
                  >
                    Log this again
                  </button>
                  {waiting &&
                    (remindedFor.includes(m.last.id) ? (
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

      {recent.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
          {recent.map(({ record, ms }) => (
            <li key={record.id}>
              <button
                type="button"
                onClick={() => setPendingEdit(record)}
                className="w-full min-h-11 py-2 flex items-center gap-2 text-left cursor-pointer"
                title="Edit this dose"
              >
                <Pill className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
                <span className="min-w-0 flex-1 text-xs text-stone-700 dark:text-stone-200">
                  <span className="font-mono tabular-nums">
                    {new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{' '}
                    {toTimeStr(new Date(ms))}
                  </span>
                  {` · ${record.medicine}`}
                  {record.name ? ` · ${record.name}` : ''}
                </span>
                <span className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatDose(record)}
                </span>
                <Lock className="w-3 h-3 text-stone-400 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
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

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Dose given
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={form.dose}
                  onChange={(e) => setForm({ ...form, dose: e.target.value })}
                  placeholder="Optional"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <div>
                <div className={`${labelClass} mb-1`}>Unit</div>
                <div className="flex flex-wrap gap-1.5">
                  {APP_CONFIG.medicine.doseUnits.map((u) => (
                    <button key={u} type="button" onClick={() => setForm({ ...form, unit: u })} className={chipClass(form.unit === u)}>
                      {u}
                    </button>
                  ))}
                </div>
              </div>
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

            <div>
              <div className={`${labelClass} mb-1`}>Wait before the next dose</div>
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
              <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Use the dose and waiting time on the label or from your doctor or pharmacist. BaeLove only
                keeps track; it does not suggest doses.
              </p>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Caregiver</div>
              <CaregiverChips value={form.caregiver} onChange={(v) => setForm({ ...form, caregiver: v })} />
            </div>

            <label className={`${labelClass} block`}>
              Remark
              <input
                type="text"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="Optional, for example the reason"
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
                  className={`min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                    confirmDelete
                      ? 'bg-rose-600 text-white'
                      : 'bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  {confirmDelete ? 'Tap again to delete' : 'Delete'}
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save dose'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EditAuthModal
        isOpen={Boolean(pendingEdit)}
        title="Confirm Edit Dose"
        description={
          pendingEdit
            ? `Check the box below to edit the ${pendingEdit.medicine ?? 'medicine'} dose from ${pendingEdit.date ?? ''} ${(pendingEdit.time ?? '').slice(0, 5)}.`
            : undefined
        }
        onClose={() => setPendingEdit(null)}
        onAuthenticated={() => {
          if (pendingEdit) {
            const target = pendingEdit;
            setPendingEdit(null);
            openEdit(target);
          }
        }}
      />
    </div>
  );
};
