import React, { useMemo, useRef, useState } from 'react';
import { Syringe, Plus, X, Trash2, Bell, Check, ChevronDown, ExternalLink } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import type { ImmunisationRecord } from '../../../types';
import { unlockAlarmAudio } from '../../../utils/alarmTrigger';
import {
  NCIS_AGE_SLOTS,
  NCIS_DOSES,
  NCIS_NOTES,
  NCIS_VACCINES,
  SG_NCIS_SOURCE,
  addMonths,
  doseText,
  type NcisAgeSlot,
  type NcisDose,
} from '../../../data/sgImmunisationSchedule';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const longDate = (date: string | null) =>
  date
    ? new Date(`${date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase();

interface ScheduleItem {
  dose: NcisDose;
  slot: NcisAgeSlot;
  record: ImmunisationRecord | null;
  /** The family's own due date when set, otherwise the booklet age applied to the birth date. */
  dueDate: string | null;
  dueIsOwn: boolean;
  givenDate: string | null;
}

interface Group {
  slot: NcisAgeSlot;
  items: ScheduleItem[];
  /** Earliest due date among doses not given yet. */
  nextDue: string | null;
  allGiven: boolean;
}

type Sheet =
  | { kind: 'group'; group: Group }
  | { kind: 'dose'; item: ScheduleItem }
  | { kind: 'other'; record: ImmunisationRecord | null };

interface SheetForm {
  vaccine: string;
  doseLabel: string;
  givenDate: string;
  ownDueDate: string;
  place: string;
  batch: string;
  caregiver: string;
  remark: string;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

const Source: React.FC = () => (
  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
    Source:{' '}
    <a
      href={SG_NCIS_SOURCE.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline underline underline-offset-2"
    >
      {SG_NCIS_SOURCE.label}
      <ExternalLink className="inline w-3 h-3 ml-0.5 -mt-0.5" aria-hidden="true" />
    </a>
    . Your doctor confirms what is due.
  </p>
);

/**
 * Growth tab immunisation record. The default list is Singapore's National Childhood
 * Immunisation Schedule from the Child Health Booklet; each dose can get its own due date,
 * be marked as given (date, clinic, batch), and other vaccines can be added. Only what the
 * family records is saved, in the `immunisations` table.
 */
export const ImmunisationCard: React.FC = () => {
  const { activeProfile, immunisations, addAlarmRecord, alarmPreferences } = useApp();
  const profileId = activeProfile?.id ?? '';
  const birth = activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null;

  const [expanded, setExpanded] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [form, setForm] = useState<SheetForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const todayStr = toDateStr(new Date());

  const { groups, others, givenCount, totalCount } = useMemo(() => {
    const records = immunisations.activeRecords;
    const used = new Set<number>();
    const items: ScheduleItem[] = [];
    for (const dose of NCIS_DOSES) {
      if (dose.femalesOnly && activeProfile?.gender === 'boy') continue;
      const slot = NCIS_AGE_SLOTS.find((s) => s.id === dose.slot);
      if (!slot) continue;
      const record = records.find((r) => same(r.vaccine, dose.vaccine) && same(r.dose_label, dose.dose)) ?? null;
      if (record) used.add(record.id);
      const own = record?.due_date ?? null;
      items.push({
        dose,
        slot,
        record,
        dueDate: own ?? (birth ? addMonths(birth, slot.months) : null),
        dueIsOwn: Boolean(own),
        givenDate: record?.given_date ?? null,
      });
    }
    const groupList: Group[] = NCIS_AGE_SLOTS.map((slot) => {
      const own = items.filter((i) => i.slot.id === slot.id);
      const open = own.filter((i) => !i.givenDate);
      const dues = open.map((i) => i.dueDate).filter((d): d is string => Boolean(d)).sort();
      return { slot, items: own, nextDue: dues[0] ?? null, allGiven: own.length > 0 && open.length === 0 };
    }).filter((g) => g.items.length > 0);
    return {
      groups: groupList,
      others: records
        .filter((r) => !used.has(r.id))
        .sort((a, b) => (b.given_date ?? b.due_date ?? '').localeCompare(a.given_date ?? a.due_date ?? '')),
      givenCount: items.filter((i) => i.givenDate).length,
      totalCount: items.length,
    };
  }, [immunisations.activeRecords, activeProfile?.gender, birth]);

  /** First age group that still has a dose without a given date. */
  const nextGroup = groups.find((g) => !g.allGiven) ?? null;

  const lastPlace = useMemo(
    () => immunisations.activeRecords.find((r) => r.place)?.place ?? '',
    [immunisations.activeRecords]
  );
  const lastCaregiver = useMemo(
    () => immunisations.activeRecords.find((r) => r.name)?.name ?? '',
    [immunisations.activeRecords]
  );

  const openSheet = (next: Sheet) => {
    setError(null);
    setConfirmDelete(false);
    setSheet(next);
    if (next.kind === 'group') {
      setForm({ vaccine: '', doseLabel: '', givenDate: todayStr, ownDueDate: '', place: lastPlace, batch: '', caregiver: lastCaregiver, remark: '' });
    } else if (next.kind === 'dose') {
      const r = next.item.record;
      setForm({
        vaccine: next.item.dose.vaccine,
        doseLabel: next.item.dose.dose,
        givenDate: r?.given_date ?? '',
        ownDueDate: r?.due_date ?? '',
        place: r?.place ?? (r ? '' : lastPlace),
        batch: r?.batch ?? '',
        caregiver: r?.name ?? lastCaregiver,
        remark: r?.remark ?? '',
      });
    } else {
      const r = next.record;
      setForm({
        vaccine: r?.vaccine ?? '',
        doseLabel: r?.dose_label ?? '',
        givenDate: r?.given_date ?? '',
        ownDueDate: r?.due_date ?? '',
        place: r?.place ?? (r ? '' : lastPlace),
        batch: r?.batch ?? '',
        caregiver: r?.name ?? lastCaregiver,
        remark: r?.remark ?? '',
      });
    }
  };

  const closeSheet = () => {
    setSheet(null);
    setForm(null);
  };

  const sheetRecord: ImmunisationRecord | null =
    sheet?.kind === 'dose' ? sheet.item.record : sheet?.kind === 'other' ? sheet.record : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || !form) return;
    if (form.givenDate && form.givenDate > todayStr) {
      setError('The given date is in the future. Use "Own due date" for a planned date.');
      return;
    }
    setError(null);
    setIsSaving(true);
    const shared = {
      // The clinic is prefilled from the last record: keep it only for a dose that was given (or an edit).
      place: form.givenDate || sheetRecord ? form.place.trim() || null : null,
      name: form.caregiver || null,
      remark: form.remark.trim() || null,
    };
    let failed: string | null = null;

    if (sheet.kind === 'group') {
      if (!form.givenDate) {
        setIsSaving(false);
        setError('Enter the date the doses were given.');
        return;
      }
      for (const item of sheet.group.items.filter((i) => !i.givenDate)) {
        const res = item.record
          ? await immunisations.edit(item.record.id, { given_date: form.givenDate, ...shared })
          : await immunisations.add({
              vaccine: item.dose.vaccine,
              dose_label: item.dose.dose,
              due_date: null,
              given_date: form.givenDate,
              batch: null,
              ...shared,
            });
        if (!res.record) {
          failed = res.error ?? 'Could not save.';
          break;
        }
      }
    } else {
      const vaccine = form.vaccine.trim();
      if (!vaccine) {
        setIsSaving(false);
        setError('Enter the vaccine name.');
        return;
      }
      const payload: Partial<ImmunisationRecord> = {
        vaccine,
        dose_label: form.doseLabel.trim() || null,
        due_date: form.ownDueDate || null,
        given_date: form.givenDate || null,
        batch: form.batch.trim() || null,
        ...shared,
      };
      if (!sheetRecord && !payload.due_date && !payload.given_date) {
        setIsSaving(false);
        setError('Enter a given date or your own due date.');
        return;
      }
      const res = sheetRecord ? await immunisations.edit(sheetRecord.id, payload) : await immunisations.add(payload);
      if (!res.record) failed = res.error ?? 'Could not save.';
    }
    setIsSaving(false);
    if (failed) {
      setError(failed);
      return;
    }
    closeSheet();
  };

  const handleDelete = async () => {
    if (!sheetRecord) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await immunisations.remove(sheetRecord.id);
    if (res.error) {
      setError(res.error);
      return;
    }
    closeSheet();
  };

  const remind = async (group: Group) => {
    if (!profileId || !group.nextDue || group.nextDue <= todayStr) return;
    unlockAlarmAudio();
    const open = group.items.filter((i) => !i.givenDate);
    const res = await addAlarmRecord({
      profile_id: profileId,
      alarm_date: group.nextDue,
      alarm_time: APP_CONFIG.immunisation.reminderTime,
      alarm_label: `Vaccination due: ${group.slot.label}`,
      alarm_sound: alarmPreferences.defaultSound,
      alarmVolume: alarmPreferences.defaultVolumePct,
      status: 'active',
      repeat_rule: 'once',
      category: 'custom',
      snooze_minutes: alarmPreferences.defaultSnoozeMinutes,
      name: lastCaregiver || APP_CONFIG.alarms.defaultLoggedBy,
      remark: open.map((i) => `${i.dose.vaccine} ${i.dose.dose}`).join(', '),
    });
    setNotice(
      res.error
        ? `Could not set the reminder: ${res.error}`
        : `Reminder set for ${longDate(group.nextDue)} at ${APP_CONFIG.immunisation.reminderTime}. You can change it in Reminders.`
    );
  };

  if (!activeProfile || activeProfile.type === 'fetal') return null;

  const vaccineName = (code: string) => NCIS_VACCINES.find((v) => v.code === code)?.name ?? code;

  const statusOf = (g: Group): { text: string; tone: string } => {
    if (g.allGiven) return { text: 'Given', tone: 'text-emerald-700 dark:text-emerald-300' };
    if (!g.nextDue) return { text: 'Not recorded', tone: 'text-stone-500 dark:text-stone-400' };
    if (g.nextDue <= todayStr) return { text: 'Not recorded yet', tone: 'text-amber-700 dark:text-amber-300' };
    return { text: `About ${longDate(g.nextDue)}`, tone: 'text-stone-600 dark:text-stone-300' };
  };

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
          <Syringe className="w-3.5 h-3.5" />
          Immunisations
        </div>
        <span className="text-xs font-bold font-mono tabular-nums text-stone-700 dark:text-stone-200">
          {givenCount} of {totalCount} recorded
        </span>
      </div>

      {immunisations.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Immunisations can't be saved yet: the immunisations table is not in Supabase. Run the setup SQL once
          in the Supabase SQL Editor.
        </div>
      )}

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-100 flex items-start gap-2">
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

      {nextGroup ? (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[0.6875rem] font-semibold text-sky-800 dark:text-sky-200">Next on the schedule</div>
              <div className="text-sm font-bold text-stone-900 dark:text-white">{nextGroup.slot.label}</div>
              <div className="text-xs text-stone-700 dark:text-stone-200">
                {nextGroup.items
                  .filter((i) => !i.givenDate)
                  .map((i) => `${i.dose.vaccine} ${i.dose.dose}`)
                  .join(', ')}
              </div>
            </div>
            <div className={`text-right text-xs font-semibold shrink-0 ${statusOf(nextGroup).tone}`}>
              {statusOf(nextGroup).text}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openSheet({ kind: 'group', group: nextGroup })}
              className="min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Mark these as given
            </button>
            {nextGroup.nextDue && nextGroup.nextDue > todayStr && (
              <button
                type="button"
                onClick={() => void remind(nextGroup)}
                className="min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                Remind me on the day
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          Every dose on the schedule has a given date.
        </p>
      )}

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full min-h-10 flex items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
      >
        <span>Full schedule and record</span>
        <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="space-y-3">
          {groups.map((g) => {
            const status = statusOf(g);
            return (
              <div key={g.slot.id} className="border-t border-stone-100 dark:border-stone-800 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-stone-900 dark:text-white">{g.slot.label}</div>
                  <div className={`text-[0.6875rem] font-semibold ${status.tone}`}>{status.text}</div>
                </div>
                <ul className="mt-1 space-y-1">
                  {g.items.map((i) => (
                    <li key={`${i.dose.vaccine}-${i.dose.dose}`}>
                      <button
                        type="button"
                        onClick={() => openSheet({ kind: 'dose', item: i })}
                        className="w-full min-h-11 px-2 rounded-xl flex items-center gap-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center border ${
                            i.givenDate
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-stone-300 dark:border-stone-600'
                          }`}
                          aria-hidden="true"
                        >
                          {i.givenDate && <Check className="w-3 h-3" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold text-stone-900 dark:text-white">
                            {i.dose.vaccine} · {doseText(i.dose.dose)}
                            {i.dose.femalesOnly ? ' (females)' : ''}
                          </span>
                          <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                            {vaccineName(i.dose.vaccine)}
                          </span>
                        </span>
                        <span className="text-[0.6875rem] text-right text-stone-600 dark:text-stone-300 shrink-0">
                          {i.givenDate ? (
                            <>
                              Given <span className="font-mono tabular-nums">{longDate(i.givenDate)}</span>
                            </>
                          ) : i.dueIsOwn ? (
                            <>
                              Your date <span className="font-mono tabular-nums">{longDate(i.dueDate)}</span>
                            </>
                          ) : (
                            'Tap to record'
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="border-t border-stone-100 dark:border-stone-800 pt-2 space-y-1.5">
            <div className="text-xs font-bold text-stone-900 dark:text-white">Also on the schedule</div>
            <ul className="space-y-1">
              {NCIS_NOTES.map((n) => (
                <li key={n} className="text-[0.6875rem] leading-relaxed text-stone-600 dark:text-stone-300">
                  {n}
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-stone-100 dark:border-stone-800 pt-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-stone-900 dark:text-white">Other vaccines</div>
              <button
                type="button"
                onClick={() => openSheet({ kind: 'other', record: null })}
                className="min-h-9 px-2 text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add a vaccine
              </button>
            </div>
            {others.length === 0 ? (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                None recorded. Use this for vaccines outside the schedule, for example influenza or travel vaccines.
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {others.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => openSheet({ kind: 'other', record: r })}
                      className="w-full min-h-11 px-2 rounded-xl flex items-center gap-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <span className="min-w-0 flex-1 text-xs font-bold text-stone-900 dark:text-white break-words">
                        {r.vaccine}
                        {r.dose_label ? ` · ${r.dose_label}` : ''}
                      </span>
                      <span className="text-[0.6875rem] text-stone-600 dark:text-stone-300 shrink-0">
                        {r.given_date ? `Given ${longDate(r.given_date)}` : `Due ${longDate(r.due_date)}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <Source />

      {sheet && form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={closeSheet}
          role="dialog"
          aria-modal="true"
          aria-label="Immunisation"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  {sheet.kind === 'group'
                    ? `${sheet.group.slot.label}: mark as given`
                    : sheet.kind === 'dose'
                      ? `${sheet.item.dose.vaccine} · ${doseText(sheet.item.dose.dose)}`
                      : sheet.record
                        ? 'Edit vaccine'
                        : 'Add a vaccine'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {sheet.kind === 'group'
                    ? sheet.group.items
                        .filter((i) => !i.givenDate)
                        .map((i) => `${i.dose.vaccine} ${i.dose.dose}`)
                        .join(', ')
                    : sheet.kind === 'dose'
                      ? `${vaccineName(sheet.item.dose.vaccine)}. Booklet age: ${sheet.item.slot.label.toLowerCase()}.`
                      : 'A vaccine outside the national schedule.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {sheet.kind === 'other' && (
              <div className="grid grid-cols-2 gap-2">
                <label className={labelClass}>
                  Vaccine
                  <input
                    type="text"
                    value={form.vaccine}
                    onChange={(e) => setForm({ ...form, vaccine: e.target.value })}
                    placeholder="Name on the record"
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Dose (optional)
                  <input
                    type="text"
                    value={form.doseLabel}
                    onChange={(e) => setForm({ ...form, doseLabel: e.target.value })}
                    placeholder="For example Dose 1"
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Given on
                <input
                  type="date"
                  value={form.givenDate}
                  max={todayStr}
                  onChange={(e) => setForm({ ...form, givenDate: e.target.value })}
                  className={inputClass}
                />
              </label>
              {sheet.kind !== 'group' && (
                <label className={labelClass}>
                  Own due date (optional)
                  <input
                    type="date"
                    value={form.ownDueDate}
                    onChange={(e) => setForm({ ...form, ownDueDate: e.target.value })}
                    className={inputClass}
                  />
                </label>
              )}
            </div>
            {sheet.kind === 'dose' && (
              <p className="-mt-2 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Leave "Own due date" empty to follow the booklet age. Set it when your doctor gives a different date.
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className={`${labelClass} ${sheet.kind === 'group' ? 'col-span-2' : ''}`}>
                Clinic (optional)
                <input
                  type="text"
                  value={form.place}
                  onChange={(e) => setForm({ ...form, place: e.target.value })}
                  placeholder="Where it was given"
                  className={inputClass}
                />
              </label>
              {sheet.kind !== 'group' && (
                <label className={labelClass}>
                  Batch number (optional)
                  <input
                    type="text"
                    value={form.batch}
                    onChange={(e) => setForm({ ...form, batch: e.target.value })}
                    className={inputClass}
                  />
                </label>
              )}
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
                placeholder="Optional"
                className={inputClass}
              />
            </label>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {sheetRecord && (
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
                  {confirmDelete ? 'Tap again to clear' : sheet.kind === 'dose' ? 'Clear record' : 'Delete'}
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-sky-700 hover:bg-sky-800 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
            {sheet.kind !== 'other' && <Source />}
          </form>
        </div>
      )}
    </div>
  );
};
