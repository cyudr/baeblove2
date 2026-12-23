import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GrowthLogToggle } from './GrowthLogToggle';
import { VaccineStage, VaccineTagChip, dateSpan, longDate, vaccineLabel, vaccineName } from './VaccineStage';
import { Plus, X, Trash2, ChevronDown, ExternalLink } from 'lucide-react';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { FoldCard } from '../../common/FoldCard';
import { CaregiverChips } from '../../common/CaregiverChips';
import type { ImmunisationRecord } from '../../../types';
import { unlockAlarmAudio } from '../../../utils/alarmTrigger';
import { useQuickLogIntent } from '../../../lib/quickLogIntent';
import { useRecordEditIntent } from '../../../lib/recordEditIntent';
import { OPEN_VACCINES_EVENT, buildImmunisationSchedule, nextStage, type Group, type ScheduleItem } from '../../../lib/immunisationSchedule';
import {
  NCIS_NOTES,
  SG_NCIS_SOURCE,
  VACCINE_STAGES,
  defaultDoseTag,
  doseText,
  isVaccineTag,
  type VaccineTag,
} from '../../../data/sgImmunisationSchedule';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Sheet =
  | { kind: 'group'; group: Group }
  | { kind: 'dose'; item: ScheduleItem }
  | { kind: 'other'; record: ImmunisationRecord | null; stage?: string };

interface SheetForm {
  vaccine: string;
  tag: VaccineTag;
  /** Stages of an own vaccine. A new one can take several: one dose is saved for each. */
  stages: string[];
  /** Mark a stage as given: the doses that were given (positions in the group). */
  ticked: number[];
  doseLabel: string;
  givenDate: string;
  ownDueDate: string;
  ownDueDateTo: string;
  place: string;
  batch: string;
  caregiver: string;
  remark: string;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500';
const chipClass = (on: boolean) =>
  `h-8 px-2.5 rounded-full border text-xs font-semibold cursor-pointer ${
    on
      ? 'bg-sky-700 border-sky-700 text-white'
      : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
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
 * be marked as given (date, clinic, batch) and tagged, and other vaccines can be added to any
 * stage. The card opens folded; inside it the stages are folded too, except the next one (`VaccineStage`). Only what the
 * family records is saved, in the `immunisations` table.
 */
export const ImmunisationCard: React.FC = () => {
  const { activeProfile, immunisations, addAlarmRecord, alarmPreferences } = useApp();
  const profileId = activeProfile?.id ?? '';
  const birth = activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null;

  const [expanded, setExpanded] = useState(false);
  /** The stages before the next one are folded together in one row. */
  const [pastOpen, setPastOpen] = useState(false);
  /** Stages the person folded or unfolded; the others follow the rule (only the next one is open). */
  const [stageOpen, setStageOpen] = useState<Record<string, boolean>>({});
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [form, setForm] = useState<SheetForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [reminder, setReminder] = useState<{ group: Group; date: string; time: string } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  /** The card opens folded; the Next vaccines tile unfolds it. */
  const [openSignal, setOpenSignal] = useState(0);
  useEffect(() => {
    const open = () => setOpenSignal((n) => n + 1);
    window.addEventListener(OPEN_VACCINES_EVENT, open);
    return () => window.removeEventListener(OPEN_VACCINES_EVENT, open);
  }, []);

  const todayStr = toDateStr(new Date());

  const { groups, others, givenCount, totalCount } = useMemo(
    () => buildImmunisationSchedule(immunisations.activeRecords, activeProfile?.gender, birth),
    [immunisations.activeRecords, activeProfile?.gender, birth]
  );

  const nextGroup = nextStage(groups, birth, todayStr);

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
    setSheet(next);
    if (next.kind === 'group') {
      setForm({
        vaccine: '',
        tag: 'recommended',
        stages: [],
        // Optional doses are often skipped, so they start without a tick (unless nothing else is left).
        ticked: next.group.items.flatMap((i, n) =>
          !i.givenDate && (i.tag !== 'optional' || next.group.openNeeded === 0) ? [n] : []
        ),
        doseLabel: '', givenDate: todayStr, ownDueDate: '', ownDueDateTo: '', place: lastPlace, batch: '', caregiver: lastCaregiver, remark: '' });
    } else if (next.kind === 'dose') {
      const r = next.item.record;
      setForm({
        vaccine: next.item.dose.vaccine,
        tag: next.item.tag,
        stages: [],
        ticked: [],
        doseLabel: next.item.dose.dose,
        givenDate: r?.given_date ?? '',
        ownDueDate: r?.due_date ?? '',
        ownDueDateTo: r?.due_date_to ?? '',
        place: r?.place ?? (r ? '' : lastPlace),
        batch: r?.batch ?? '',
        caregiver: r?.name ?? lastCaregiver,
        remark: r?.remark ?? '',
      });
    } else {
      const r = next.record;
      setForm({
        vaccine: r?.vaccine ?? '',
        tag: isVaccineTag(r?.tag) ? r.tag : APP_CONFIG.immunisation.defaultOwnTag,
        stages: r ? (r.stage ? [r.stage] : []) : next.stage ? [next.stage] : [],
        ticked: [],
        doseLabel: r?.dose_label ?? '',
        givenDate: r?.given_date ?? '',
        ownDueDate: r?.due_date ?? '',
        ownDueDateTo: r?.due_date_to ?? '',
        place: r?.place ?? (r ? '' : lastPlace),
        batch: r?.batch ?? '',
        caregiver: r?.name ?? lastCaregiver,
        remark: r?.remark ?? '',
      });
    }
  };

  const openItem = (item: ScheduleItem) =>
    openSheet(item.isOwn ? { kind: 'other', record: item.record } : { kind: 'dose', item });

  const closeSheet = () => {
    setSheet(null);
    setForm(null);
  };

  /** A new own vaccine put in several stages at once: one dose each, dates come later. */
  const manySelected = sheet?.kind === 'other' && !sheet.record && (form?.stages.length ?? 0) > 1;

  const sheetRecord: ImmunisationRecord | null =
    sheet?.kind === 'dose' ? sheet.item.record : sheet?.kind === 'other' ? sheet.record : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || !form) return;
    if (!manySelected && form.givenDate && form.givenDate > todayStr) {
      setError('The given date is in the future. Use "Own due date" for a planned date.');
      return;
    }
    if (!manySelected && form.ownDueDate && form.ownDueDateTo && form.ownDueDateTo < form.ownDueDate) {
      setError('The end of the due window is before its start.');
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
    /** Set when the database has no stage/tag columns yet and left them out. */
    let leftOut = false;
    
    if (sheet.kind === 'group') {
      if (!form.givenDate) {
        setIsSaving(false);
        setError('Enter the date the doses were given.');
        return;
      }
      const given = sheet.group.items.filter((_, n) => form.ticked.includes(n));
      if (given.length === 0) {
        setIsSaving(false);
        setError('Tick the vaccines that were given.');
        return;
      }
      // A record that is already there keeps its own clinic, caregiver and remark where the form is empty.
      const filled = Object.fromEntries(Object.entries(shared).filter(([, v]) => v !== null));
      const edited = new Set<number>();
      for (const item of given) {
        // One combined vaccine record can fill several rows: save it once.
        if (item.record && edited.has(item.record.id)) continue;
        if (item.record) edited.add(item.record.id);
        const res = item.record
          ? await immunisations.edit(item.record.id, { given_date: form.givenDate, ...filled })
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
        due_date_to: form.ownDueDate && form.ownDueDateTo ? form.ownDueDateTo : null,
        given_date: form.givenDate || null,
        batch: form.batch.trim() || null,
        ...shared,
      };
      if (sheet.kind === 'dose') {
        // Only a tag that differs from the schedule's own is stored.
        payload.tag = form.tag === defaultDoseTag(sheet.item.dose) ? null : form.tag;
        if (!sheetRecord && !payload.due_date && !payload.given_date && !payload.tag) {
          setIsSaving(false);
          setError('Enter a given date or your own due date, or change the tag.');
          return;
        }
      } else {
        payload.tag = form.tag;
        payload.stage = form.stages[0] ?? null;
        if (form.stages.length === 0 && !payload.due_date && !payload.given_date) {
          setIsSaving(false);
          setError('Pick a stage, or enter a given date or a due date.');
          return;
        }
      }
      // Several stages: one dose for each, numbered in age order, with no dates yet.
      const rows: Array<Partial<ImmunisationRecord>> = manySelected
        ? VACCINE_STAGES.filter((s) => form.stages.includes(s.id)).map((s, n) => ({
            ...payload,
            stage: s.id,
            dose_label: `D${n + 1}`,
            due_date: null,
            due_date_to: null,
            given_date: null,
            place: null,
            batch: null,
          }))
        : [payload];
      const savedStages: string[] = [];
      for (const row of rows) {
        const res = sheetRecord ? await immunisations.edit(sheetRecord.id, row) : await immunisations.add(row);
        if (!res.record) {
          failed = res.error ?? 'Could not save.';
          break;
        }
        if (row.stage) savedStages.push(row.stage);
        if ((row.tag ?? null) !== (res.record.tag ?? null) || (row.stage ?? null) !== (res.record.stage ?? null)) {
          leftOut = true;
        }
      }
      // Trying again after a failure must not add the doses that were saved a second time.
      if (failed && savedStages.length > 0) {
        setForm({ ...form, stages: form.stages.filter((id) => !savedStages.includes(id)) });
      }
    }
    setIsSaving(false);
    if (failed) {
      setError(failed);
      return;
    }
    if (leftOut) {
      setNotice(
        'Saved, but not its stage and tag: the database needs two new columns first (supabase/schema.sql, part 9).'
      );
    }
    closeSheet();
  };

  const handleDelete = async () => {
    if (!sheetRecord) return;
    if (!(await confirmDelete('vaccine record'))) return;
    const res = await immunisations.remove(sheetRecord.id);
    if (res.error) {
      setError(res.error);
      return;
    }
    closeSheet();
  };

  const openReminder = (group: Group) => {
    if (!group.nextDue) return;
    setError(null);
    setReminder({ group, date: group.nextDue > todayStr ? group.nextDue : todayStr, time: APP_CONFIG.immunisation.reminderTime });
  };

  const saveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileId || !reminder) return;
    if (!reminder.date || !reminder.time) {
      setError('Choose a date and a time.');
      return;
    }
    if (reminder.date < todayStr) {
      setError('Choose today or a later date.');
      return;
    }
    unlockAlarmAudio();
    setIsSaving(true);
    const open = reminder.group.items.filter((i) => !i.givenDate);
    const res = await addAlarmRecord({
      profile_id: profileId,
      alarm_date: reminder.date,
      alarm_time: reminder.time,
      alarm_label: `Vaccination due: ${reminder.group.slot.label}`,
      alarm_sound: alarmPreferences.defaultSound,
      alarmVolume: alarmPreferences.defaultVolumePct,
      status: 'active',
      repeat_rule: 'once',
      category: 'custom',
      snooze_minutes: alarmPreferences.defaultSnoozeMinutes,
      name: lastCaregiver || APP_CONFIG.alarms.defaultLoggedBy,
      remark: open.map(vaccineLabel).join(', '),
    });
    setIsSaving(false);
    if (res.error) {
      setError(`Could not set the reminder: ${res.error}`);
      return;
    }
    setNotice(`Reminder set for ${longDate(reminder.date)} at ${reminder.time}. You can change it in Reminders.`);
    setReminder(null);
  };

  if (!activeProfile || activeProfile.type === 'fetal') return null;

  // Log menu "Immunisation": the next group's doses, or another vaccine once the schedule is done.
  useQuickLogIntent(['immunisation'], () => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (nextGroup) openSheet({ kind: 'group', group: nextGroup });
    else openSheet({ kind: 'other', record: null });
  });

  // Growth Records: edit a recorded dose in this card's sheet (the edit lock was passed there).
  useRecordEditIntent('immunisation', (record) => {
    const item = groups.flatMap((g) => g.items).find((i) => i.record?.id === record.id);
    if (item) openItem(item);
    else openSheet({ kind: 'other', record });
  });

  /** Stages before the next one: nothing left to give there, except skipped optional doses. */
  const pastGroups = nextGroup ? groups.slice(0, groups.indexOf(nextGroup)) : groups;

  const renderStage = (g: Group) => {
    const isNext = g.slot.id === nextGroup?.slot.id;
    const key = `${profileId}:${g.slot.id}`;
    const open = stageOpen[key] ?? isNext;
    return (
      <VaccineStage
        key={key}
        group={g}
        isNext={isNext}
        open={open}
        todayStr={todayStr}
        onToggle={() => setStageOpen((prev) => ({ ...prev, [key]: !open }))}
        onOpenItem={openItem}
        onMarkGiven={() => openSheet({ kind: 'group', group: g })}
        onRemind={() => openReminder(g)}
        onAdd={() => openSheet({ kind: 'other', record: null, stage: g.slot.id })}
      />
    );
  };

  const foldedSummary = !nextGroup
    ? 'Nothing due'
    : `Next: ${nextGroup.slot.label}${
        !nextGroup.nextDue
          ? ''
          : nextGroup.nextDue <= todayStr
            ? ', not recorded yet'
            : `, about ${longDate(nextGroup.nextDue)}`
      }`;

  return (
    <div
      ref={cardRef}
      id="growth-immunisations"
      className="scroll-mt-24 space-y-2"
    >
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

      <FoldCard
        title="Vaccines"
        summary={foldedSummary}
        openSignal={openSignal}
        action={
          <span className="text-xs font-bold font-mono tabular-nums text-stone-700 dark:text-stone-200">
            {givenCount} of {totalCount} recorded
          </span>
        }
      >
      {!nextGroup && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          {groups.every((g) => g.allGiven)
            ? 'Every dose on the schedule has a given date.'
            : 'Every dose that is not optional has a given date.'}
        </p>
      )}

      <div className="space-y-2">
        {pastGroups.length > 0 && (
          <section data-past-vaccines className="rounded-2xl border border-stone-200 dark:border-stone-800">
            <button
              type="button"
              onClick={() => setPastOpen((v) => !v)}
              aria-expanded={pastOpen}
              className="w-full min-h-12 px-3 py-1.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-stone-900 dark:text-white">Past vaccines</span>
                <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                  {pastGroups.map((g) => g.slot.label).join(', ')}
                </span>
              </span>
              <span
                className={`text-right text-[0.6875rem] font-semibold ${
                  pastGroups.every((g) => g.allGiven)
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {pastGroups.every((g) => g.allGiven) ? 'All given' : 'Optional left'}
              </span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 text-stone-400 transition-transform ${pastOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {pastOpen && <div className="px-2 pb-2 space-y-2">{pastGroups.map(renderStage)}</div>}
          </section>
        )}
        {groups.slice(pastGroups.length).map(renderStage)}
      </div>

      {others.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-bold text-stone-900 dark:text-white">Without a stage</div>
          <ul className="space-y-1">
            {others.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => openSheet({ kind: 'other', record: r })}
                  className="w-full min-h-11 px-2 rounded-xl flex items-center gap-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <span className="min-w-0 flex-1 text-xs font-bold text-stone-900 dark:text-white break-words">
                    {r.vaccine}
                    {r.dose_label ? ` · ${doseText(r.dose_label)}` : ''}
                  </span>
                  <span className="text-[0.6875rem] text-stone-600 dark:text-stone-300 shrink-0">
                    {r.given_date ? `Given ${longDate(r.given_date)}` : 'Tap to add a stage'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => openSheet({ kind: 'other', record: null })}
        className="w-full min-h-11 rounded-xl border border-dashed border-stone-300 dark:border-stone-600 text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        Add another vaccine
      </button>

      <div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="w-full min-h-10 flex items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
        >
          <span>Yearly and special cases</span>
          <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
        {expanded && (
          <ul className="space-y-1">
            {NCIS_NOTES.map((n) => (
              <li key={n} className="text-[0.6875rem] leading-relaxed text-stone-600 dark:text-stone-300">
                {n}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Source />
      </FoldCard>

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
                    ? 'Tick what was given on this day.'
                    : sheet.kind === 'dose'
                      ? `${vaccineName(sheet.item.dose.vaccine)}. Booklet age: ${sheet.item.slot.label.toLowerCase()}.`
                      : 'Goes on the schedule with the other vaccines of its stage.'}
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

            {!sheetRecord && <GrowthLogToggle current="immunisation" onLeave={closeSheet} />}

            {sheet.kind === 'group' && (
              <ul className="space-y-0.5">
                {sheet.group.items.map((i, n) =>
                  i.givenDate ? null : (
                    <li key={i.record && i.isOwn ? i.record.id : `${i.dose.vaccine}-${i.dose.dose}`}>
                      <label className="min-h-10 flex items-center gap-2.5 text-xs font-bold text-stone-900 dark:text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.ticked.includes(n)}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              ticked: e.target.checked ? [...form.ticked, n] : form.ticked.filter((t) => t !== n),
                            })
                          }
                          className="w-5 h-5 shrink-0 accent-sky-700"
                        />
                        <span className="min-w-0 flex-1 break-words">{vaccineLabel(i)}</span>
                        <VaccineTagChip tag={i.tag} />
                      </label>
                    </li>
                  )
                )}
              </ul>
            )}

            {sheet.kind === 'other' && !sheet.record && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common vaccines">
                {APP_CONFIG.immunisation.suggestedVaccines.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={form.vaccine === name}
                    onClick={() => setForm({ ...form, vaccine: name })}
                    className={chipClass(form.vaccine === name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}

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
                    value={manySelected ? 'One per stage' : form.doseLabel}
                    disabled={manySelected}
                    onChange={(e) => setForm({ ...form, doseLabel: e.target.value })}
                    placeholder="For example Dose 1"
                    className={`${inputClass} disabled:opacity-50`}
                  />
                </label>
              </div>
            )}

            {sheet.kind === 'other' && (
              <div>
                <div className={`${labelClass} mb-1`}>Stage</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stage">
                  {VACCINE_STAGES.map((s) => {
                    const on = form.stages.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setForm({
                            ...form,
                            stages: on
                              ? form.stages.filter((id) => id !== s.id)
                              : sheet.record
                                ? [s.id]
                                : [...form.stages, s.id],
                          })
                        }
                        className={chipClass(on)}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  {sheet.record
                    ? 'Without a stage, its date decides where it goes.'
                    : manySelected
                      ? `Saves ${form.stages.length} doses, one in each stage. Tap a dose later to set its dates.`
                      : 'Pick more than one stage to add several doses at once.'}
                </p>
              </div>
            )}

            {sheet.kind !== 'group' && (
              <div>
                <div className={`${labelClass} mb-1`}>Tag</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tag">
                  {APP_CONFIG.immunisation.tags.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      aria-pressed={form.tag === t.value}
                      onClick={() => setForm({ ...form, tag: t.value })}
                      className={chipClass(form.tag === t.value)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!manySelected && (
              <label className={`${labelClass} block`}>
                Given on{sheet.kind === 'group' ? '' : ' (empty if not given yet)'}
                <input
                  type="date"
                  value={form.givenDate}
                  max={todayStr}
                  onChange={(e) => setForm({ ...form, givenDate: e.target.value })}
                  className={inputClass}
                />
              </label>
            )}
            {sheet.kind !== 'group' && !manySelected && (
              <div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={labelClass}>
                    Own due date (optional)
                    <input
                      type="date"
                      value={form.ownDueDate}
                      onChange={(e) => setForm({ ...form, ownDueDate: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className={labelClass}>
                    Up to (optional)
                    <input
                      type="date"
                      value={form.ownDueDateTo}
                      min={form.ownDueDate || undefined}
                      disabled={!form.ownDueDate}
                      onChange={(e) => setForm({ ...form, ownDueDateTo: e.target.value })}
                      className={`${inputClass} disabled:opacity-50`}
                    />
                  </label>
                </div>
                <p className="mt-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  {sheet.kind === 'dose'
                    ? 'Leave these empty to follow the booklet age. Set one date, or a from and up to date when your doctor gives a window.'
                    : 'One date, or a from and up to date when your doctor gives a window.'}
                </p>
              </div>
            )}

            {!manySelected && (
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
            )}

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
                  className="min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                  {sheet.kind === 'dose' ? 'Clear record' : 'Delete'}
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

      {reminder && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setReminder(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Vaccination reminder"
        >
          <form
            onSubmit={saveReminder}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  Reminder: {reminder.group.slot.label}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {reminder.group.items
                    .filter((i) => !i.givenDate)
                    .map(vaccineLabel)
                    .join(', ')}
                  {reminder.group.nextDue
                    ? `. Due about ${dateSpan(reminder.group.nextDue, reminder.group.nextDueTo)}.`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminder(null)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Remind me on
                <input
                  type="date"
                  value={reminder.date}
                  min={todayStr}
                  onChange={(e) => setReminder({ ...reminder, date: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                At
                <input
                  type="time"
                  value={reminder.time}
                  onChange={(e) => setReminder({ ...reminder, time: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Change the date to your appointment day, or to a few days earlier.
            </p>
            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-11 rounded-2xl text-sm font-bold text-white bg-sky-700 hover:bg-sky-800 cursor-pointer disabled:opacity-60"
            >
              {isSaving ? 'Saving…' : 'Set reminder'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
