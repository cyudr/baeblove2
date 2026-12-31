import { isAhead } from '../../../utils/timeChecks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { careDayOfDateTime, careDayStartMs } from '../../../lib/dayTimes';
import { ChevronDown, Pill, Plus, Trash2, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import type { HealthRecord, MedicineCourse } from '../../../types';
import { DoseUnitPicker } from '../../common/DoseUnitPicker';
import { SliderNumberField } from '../../common/SliderNumberField';
import { doseSliderFor, formatDoseUnit } from '../../../lib/doseUnits';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { getRoutineRecordDate, normalizeRoutineTimeHHMM } from '../../../utils/careInterpreter';
import { doseFromCourse, sameMedicine } from '../../../lib/medicineCourses';
import { dosesByFeed, feedKey, linkDosesToFeeds, type FeedRef, type FeedSlot } from '../../../lib/feedDoseLinks';
import {
  courseStatus,
  describeFeedTiming,
  feedWindow,
  doseTimeForFeed,
  formatCourseDose,
  isCourseDueAt,
  isCourseOnDay,
  toTimeStr,
  type CourseDayStatus,
} from '../../../lib/medicineCourses';

export interface FeedCourseItem {
  course: MedicineCourse;
  status: CourseDayStatus;
  due: boolean;
  checked: boolean;
  /** The feed time the status was worked out for. */
  at: number;
}

function feedMs(date: string, time: string): number {
  const ms = new Date(`${date}T${(time || '00:00').slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? ms : Date.now();
}

/** Another medicine given with the feed, typed in the feed form. */
export interface FeedExtraDose {
  key: string;
  medicine: string;
  dose: string;
  unit: string;
  interval: string;
}

/** Changes typed for a dose already saved with the feed being edited (saved with the feed). */
export interface LinkedDoseDraft {
  medicine: string;
  dose: string;
  unit: string;
  time: string;
}

const draftOf = (d: HealthRecord): LinkedDoseDraft => ({
  medicine: d.medicine ?? '',
  dose: d.dose !== null && d.dose !== undefined ? String(d.dose) : '',
  unit: d.dose_unit ?? APP_CONFIG.medicine.doseUnits[0],
  time: (d.time ?? '').slice(0, 5),
});

const isFeedRoutineRow = (r: { emb_mL: number | null; formula_mL: number | null; feed_duration_min: number | null }) =>
  (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;

/**
 * Which medicine doses went with which feed, for the active child: feedKey ('routine:12',
 * 'meals:4') → doses, and dose id → feed. See src/lib/feedDoseLinks.ts.
 */
export function useFeedDoseLinks() {
  const { routineRecords, meals, health, activeMedicineCourses } = useApp();
  return useMemo(() => {
    const feeds: FeedSlot[] = [];
    for (const r of routineRecords) {
      const date = getRoutineRecordDate(r);
      if (!date || !isFeedRoutineRow(r)) continue;
      feeds.push({ table: 'routine', id: r.id, date, time: normalizeRoutineTimeHHMM(r.time) || null, durationMin: r.feed_duration_min });
    }
    for (const m of meals.activeRecords) {
      if (m.date) feeds.push({ table: 'meals', id: m.id, date: m.date, time: m.time, durationMin: null });
    }
    const links = linkDosesToFeeds(health.activeRecords, feeds, activeMedicineCourses);
    return { links, byFeed: dosesByFeed(health.activeRecords, links) };
  }, [routineRecords, meals.activeRecords, health.activeRecords, activeMedicineCourses]);
}

let extraSeq = 0;

/**
 * The medicine part of the feed form. Courses tied to feeds that still have doses left on the
 * feed's day are listed; nothing starts ticked (owner, Dec 18 2026: the caregiver ticks what was
 * given), so `autoTick` is off unless asked for. Other medicines can be added by hand. Saving the
 * feed logs the ticked and added doses to `health`, linked to the feed.
 * `alreadyLinked` = doses saved with the feed being edited (their courses are left out); they can be
 * changed in the form (saved with the feed) or deleted.
 */
export function useFeedCourseDoses(
  date: string,
  time: string,
  enabled: boolean,
  opts: { autoTick?: boolean; alreadyLinked?: HealthRecord[] } = {}
) {
  const { activeMedicineCourses, health } = useApp();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [extras, setExtras] = useState<FeedExtraDose[]>([]);
  const [linkedEdits, setLinkedEdits] = useState<Record<number, LinkedDoseDraft>>({});
  const autoTick = opts.autoTick ?? false;
  const alreadyLinked = opts.alreadyLinked;

  const items = useMemo<FeedCourseItem[]>(() => {
    if (!enabled || !date) return [];
    const feedAt = feedMs(date, time);
    return activeMedicineCourses
      .filter((c) => c.feedTiming !== 'none' && isCourseOnDay(c, careDayOfDateTime(date, time)))
      .filter((c) => !(alreadyLinked ?? []).some((d) => sameMedicine(d.medicine, c.medicine)))
      .map((course) => {
        // Status at the dose's own time (for example 30 minutes before the feed).
        const at = doseTimeForFeed(course, feedAt, null);
        const status = courseStatus(course, health.activeRecords, at);
        // A past feed: doses already logged later that day count too, so a given dose is not ticked twice.
        const endOfDay = careDayStartMs(careDayOfDateTime(date, time), 1) - 60_000;
        const dayLeft = courseStatus(course, health.activeRecords, Number.isFinite(endOfDay) ? endOfDay : at).remaining;
        const due = isCourseDueAt(course, status, at) && (dayLeft === null || dayLeft > 0);
        return { course, status, due, checked: overrides[course.id] ?? (autoTick && due), at };
      })
      .filter((it) => it.course.asNeeded || (it.status.remaining ?? 0) > 0 || overrides[it.course.id]);
  }, [enabled, date, time, activeMedicineCourses, health.activeRecords, overrides, autoTick, alreadyLinked]);

  /** Medicines given before (newest first, one per name), for the quick picks in "Add a medicine". */
  const knownMedicines = useMemo(() => {
    const seen = new Set<string>();
    const out: HealthRecord[] = [];
    for (const r of health.activeRecords) {
      const name = (r.medicine ?? '').trim();
      if ((r.kind ?? 'medicine') !== 'medicine' || !name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push(r);
    }
    return out.slice(0, 6);
  }, [health.activeRecords]);

  const toggle = (id: string) =>
    setOverrides((prev) => {
      const it = items.find((x) => x.course.id === id);
      return { ...prev, [id]: !(it?.checked ?? false) };
    });
  const addExtra = () => {
    extraSeq += 1;
    setExtras((prev) => [
      ...prev,
      { key: `x${extraSeq}`, medicine: '', dose: '', unit: APP_CONFIG.medicine.doseUnits[0], interval: '' },
    ]);
  };
  const updateExtra = (key: string, patch: Partial<FeedExtraDose>) =>
    setExtras((prev) => prev.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const removeExtra = (key: string) => setExtras((prev) => prev.filter((x) => x.key !== key));
  const reset = () => {
    setOverrides({});
    setExtras([]);
    setLinkedEdits({});
  };

  /** The form values for a dose already saved with the feed (typed changes, else the saved ones). */
  const linkedDraft = (d: HealthRecord): LinkedDoseDraft => linkedEdits[d.id] ?? draftOf(d);
  const updateLinked = (d: HealthRecord, patch: Partial<LinkedDoseDraft>) =>
    setLinkedEdits((prev) => ({ ...prev, [d.id]: { ...(prev[d.id] ?? draftOf(d)), ...patch } }));
  /** Deletes a dose saved with the feed, after the shared confirmation. Returns an error text or null. */
  const removeLinked = async (d: HealthRecord): Promise<string | null> => {
    if (!(await confirmDelete('medicine dose', doseLine(d)))) return null;
    const res = await health.remove(d.id);
    if (res.error) return res.error;
    setLinkedEdits((prev) => {
      const next = { ...prev };
      delete next[d.id];
      return next;
    });
    return null;
  };

  /** True when the form has a medicine without a name (asked before the feed is saved). */
  const hasUnnamedExtra =
    extras.some((x) => !x.medicine.trim() && x.dose.trim() !== '') ||
    (alreadyLinked ?? []).some((d) => linkedEdits[d.id] && !linkedEdits[d.id].medicine.trim());
  /** Doses that will be saved with the feed (ticked courses and named added medicines). */
  const pendingCount = (enabled ? items.filter((it) => it.checked).length : 0) + extras.filter((x) => x.medicine.trim()).length;

  /**
   * Logs the ticked and added doses, linked to `feed` when its id is known; returns an error
   * text, or null when all were saved. Saved ones are cleared, so a retry cannot double them.
   */
  const saveChecked = async (opts2: {
    caregiver: string;
    durationMin: number | null;
    feed: FeedRef | null;
  }): Promise<string | null> => {
    const failed: string[] = [];
    const link = opts2.feed ? { feed_table: opts2.feed.table, feed_id: opts2.feed.id } : {};
    const pad = (n: number) => String(n).padStart(2, '0');
    const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (enabled) {
      for (const it of items) {
        if (!it.checked) continue;
        const c = it.course;
        const when = new Date(doseTimeForFeed(c, feedMs(date, time), opts2.durationMin));
        const res = await health.add({
          date: dayOf(when),
          time: toTimeStr(when),
          kind: 'medicine',
          medicine: c.medicine,
          dose: c.dose ?? null,
          dose_unit: c.dose !== null && c.dose !== undefined ? c.doseUnit ?? null : null,
          interval_hours: c.intervalHours ?? null,
          name: opts2.caregiver.trim() || null,
          remark: c.remark ?? null,
          ...link,
        });
        if (!res.record) failed.push(`${c.medicine} (${res.error ?? 'not saved'})`);
        else setOverrides((prev) => ({ ...prev, [c.id]: false }));
      }
    }
    for (const d of alreadyLinked ?? []) {
      const draft = linkedEdits[d.id];
      if (!draft) continue;
      const before = draftOf(d);
      const name = draft.medicine.trim();
      if (!name) continue;
      const dose = draft.dose.trim() !== '' && Number.isFinite(Number(draft.dose)) ? Number(draft.dose) : null;
      const time = normalizeRoutineTimeHHMM(draft.time) || before.time;
      const changed =
        name !== before.medicine.trim() ||
        draft.dose.trim() !== before.dose ||
        (dose !== null && draft.unit.trim() !== before.unit) ||
        time !== before.time;
      if (!changed) continue;
      if (time && time !== before.time && isAhead(d.date ?? '', time)) {
        failed.push(`${name} (its time is still to come)`);
        continue;
      }
      const res = await health.edit(d.id, {
        medicine: name,
        dose,
        dose_unit: dose !== null ? draft.unit.trim() || null : null,
        ...(time ? { time } : {}),
      });
      if (!res.record) failed.push(`${name} (${res.error ?? 'not saved'})`);
      else
        setLinkedEdits((prev) => {
          const next = { ...prev };
          delete next[d.id];
          return next;
        });
    }
    for (const x of extras) {
      const name = x.medicine.trim();
      if (!name) continue;
      const when = new Date(feedMs(date, time));
      const dose = x.dose.trim() !== '' && Number.isFinite(Number(x.dose)) ? Number(x.dose) : null;
      const hours = x.interval.trim() !== '' && Number.isFinite(Number(x.interval)) ? Number(x.interval) : null;
      const res = await health.add({
        date: dayOf(when),
        time: toTimeStr(when),
        kind: 'medicine',
        medicine: name,
        dose,
        dose_unit: dose !== null ? x.unit.trim() || null : null,
        interval_hours: hours,
        name: opts2.caregiver.trim() || null,
        remark: null,
        ...link,
      });
      if (!res.record) failed.push(`${name} (${res.error ?? 'not saved'})`);
      else removeExtra(x.key);
    }
    return failed.length ? `The medicine dose was not saved: ${failed.join(', ')}. Log it from the Medicine card.` : null;
  };

  return {
    items,
    toggle,
    reset,
    saveChecked,
    extras,
    addExtra,
    updateExtra,
    removeExtra,
    knownMedicines,
    linkedDraft,
    updateLinked,
    removeLinked,
    hasUnnamedExtra,
    pendingCount,
  };
}

export type FeedCourseDosesState = ReturnType<typeof useFeedCourseDoses>;

/** "Paracetamol · 2.5 mL", for lists of doses. */
export function doseLine(r: Pick<HealthRecord, 'medicine' | 'dose' | 'dose_unit'>): string {
  const dose = r.dose === null || r.dose === undefined ? '' : `${r.dose} ${formatDoseUnit(r.dose, r.dose_unit)}`.trim();
  return [r.medicine || 'Medicine', dose].filter(Boolean).join(' · ');
}

export { feedKey };

function statusText(it: FeedCourseItem): string {
  const s = it.status;
  const parts: string[] = [];
  const sameDay = new Date(it.at).toDateString() === new Date().toDateString();
  if (s.planned !== null) parts.push(`${s.given} of ${s.planned} given ${sameDay ? 'today' : 'that day'}`);
  if (s.nextAllowedMs !== null && !it.due && s.nextAllowedMs > it.at) {
    parts.push(`allowed from ${toTimeStr(new Date(s.nextAllowedMs))}`);
  } else if (s.nextPlanned && !it.due) parts.push(`next at ${s.nextPlanned}`);
  if (it.course.asNeeded) parts.push('only when needed');
  if (s.maxPer24h !== null) parts.push(`${s.givenLast24h} of up to ${s.maxPer24h} in 24 hours`);
  return parts.join(', ');
}

const chipClass = (active: boolean) =>
  `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-pink-800 border-pink-800 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;

/**
 * Feed form section: the medicines given before, with or after this feed. Course doses (as set
 * on each course) are ticked; any other medicine can be added. Shown for new and past feeds, and
 * when editing a feed (then the doses already saved with it are listed first).
 */
export const FeedCourseDoses: React.FC<{
  state: FeedCourseDosesState;
  alreadyLinked?: HealthRecord[];
}> = ({ state, alreadyLinked = [] }) => {
  const { items, extras } = state;
  // Groups in time order: furthest before the feed first, then with it, then after.
  const rank = (c: MedicineCourse) => {
    const w = feedWindow(c) ?? [0, 0];
    return w[0] + w[1];
  };
  const groups: Array<{ label: string; items: FeedCourseItem[] }> = [];
  for (const it of [...items].sort((a, b) => rank(a.course) - rank(b.course))) {
    const label = describeFeedTiming(it.course, 'this');
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(it);
    else groups.push({ label, items: [it] });
  }
  const { activeMedicineCourses } = useApp();
  const [removeError, setRemoveError] = useState<string | null>(null);
  // Folded by default (owner, Dec 20 2026); opens when a medicine is added by hand.
  const [open, setOpen] = useState(false);
  const extrasSeen = useRef(extras.length);
  useEffect(() => {
    if (extras.length > extrasSeen.current) setOpen(true);
    extrasSeen.current = extras.length;
  }, [extras.length]);
  const addButton = (
    <button
      type="button"
      onClick={state.addExtra}
      className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-pink-300 dark:border-pink-800 text-xs font-bold text-pink-800 dark:text-pink-200 hover:bg-pink-100/60 dark:hover:bg-pink-900/30 cursor-pointer"
    >
      <Plus className="w-3.5 h-3.5" />
      {extras.length > 0 ? 'Add another medicine' : 'Add a medicine given with this feed'}
    </button>
  );
  // Nothing to tick or list yet: only the button, so the feed form stays short.
  if (items.length === 0 && extras.length === 0 && alreadyLinked.length === 0) return addButton;
  const dueNames = items.filter((it) => it.due).map((it) => it.course.medicine);
  const tickedCount = items.filter((it) => it.checked).length;
  const foldedSummary =
    [
      dueNames.length > 0 ? `${dueNames.join(', ')} due` : '',
      tickedCount > 0 ? `${tickedCount} ticked` : '',
      extras.length > 0 ? `${extras.length} added` : '',
      alreadyLinked.length > 0 ? `${alreadyLinked.length} already logged` : '',
    ]
      .filter(Boolean)
      .join(' · ') || `${items.length} ${items.length === 1 ? 'medicine' : 'medicines'} today, none due`;
  const inputClass =
    'w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-pink-500';
  return (
    <div className="rounded-2xl border border-pink-200 dark:border-pink-900/60 bg-pink-50/60 dark:bg-pink-950/20 px-3 py-1 space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-pink-800 dark:text-pink-200">
            <Pill className="w-3.5 h-3.5" />
            Medicine with this feed
          </span>
          {!open && (
            <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{foldedSummary}</span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-pink-700/70 dark:text-pink-300/70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (<div className="space-y-2 pb-2">
      {alreadyLinked.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">Already logged with this feed</div>
          {alreadyLinked.map((d) => {
            const draft = state.linkedDraft(d);
            return (
              <div
                key={d.id}
                className="space-y-2 p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draft.medicine}
                    onChange={(e) => state.updateLinked(d, { medicine: e.target.value })}
                    placeholder="Medicine name on the label"
                    aria-label="Medicine name"
                    className={inputClass}
                  />
                  <input
                    type="time"
                    value={draft.time}
                    onChange={(e) => state.updateLinked(d, { time: e.target.value })}
                    aria-label="Time the dose was given"
                    className={`${inputClass.replace('w-full ', '')} w-28 shrink-0 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const problem = await state.removeLinked(d);
                      setRemoveError(problem ? `Could not delete this dose: ${problem}` : null);
                    }}
                    className="min-w-11 min-h-11 shrink-0 inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                    aria-label="Delete this dose"
                    title="Delete this dose"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <DoseUnitPicker value={draft.unit} onChange={(unit) => state.updateLinked(d, { unit })} />
                <SliderNumberField
                  label="Dose given"
                  unit={draft.unit}
                  value={draft.dose}
                  onChange={(v) => state.updateLinked(d, { dose: v })}
                  range={doseSliderFor(draft.unit)}
                  labelClassName="text-stone-600 dark:text-stone-300"
                  accentClassName="accent-pink-800"
                />
              </div>
            );
          })}
          {removeError && <p className="text-[0.6875rem] font-semibold text-rose-700 dark:text-rose-300">{removeError}</p>}
          <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            Changes to these doses are saved when you save the feed.
          </p>
        </div>
      )}
      {groups.map(({ label, items: group }) => {
        return (
          <div key={label} className="space-y-1.5">
            <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">{label}</div>
            {group.map((it) => (
              <label
                key={it.course.id}
                className="flex items-start gap-2.5 min-h-11 px-2.5 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={it.checked}
                  onChange={() => state.toggle(it.course.id)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-pink-800"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-stone-900 dark:text-white break-words">
                    {it.course.medicine}
                    {formatCourseDose(it.course) ? <span className="font-semibold"> · {formatCourseDose(it.course)}</span> : null}
                    {it.due && <span className="ml-1.5 text-[0.6875rem] font-bold text-rose-700 dark:text-rose-300">Due</span>}
                  </span>
                  <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">{statusText(it)}</span>
                </span>
              </label>
            ))}
          </div>
        );
      })}

      {extras.map((x, i) => {
        const courses = activeMedicineCourses.filter((c) => !items.some((it) => it.course.id === c.id));
        return (
          <div
            key={x.key}
            className="space-y-2 p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Medicine given with this feed{extras.length > 1 ? ` (${i + 1})` : ''}
              </span>
              <button
                type="button"
                onClick={() => state.removeExtra(x.key)}
                className="min-w-11 min-h-11 -my-2 -mr-1.5 inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-800 dark:hover:text-white cursor-pointer"
                aria-label="Remove this medicine"
                title="Remove this medicine"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {(courses.length > 0 || state.knownMedicines.length > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {courses.map((c) => (
                  <button
                    key={`c${c.id}`}
                    type="button"
                    onClick={() => {
                      const f = doseFromCourse(c);
                      state.updateExtra(x.key, { medicine: f.medicine, dose: f.dose, unit: f.unit, interval: f.interval });
                    }}
                    className={chipClass(sameMedicine(x.medicine, c.medicine))}
                  >
                    {c.medicine}
                    {formatCourseDose(c) ? ` · ${formatCourseDose(c)}` : ''}
                  </button>
                ))}
                {state.knownMedicines
                  .filter((r) => !courses.some((c) => sameMedicine(c.medicine, r.medicine)))
                  .map((r) => (
                    <button
                      key={`h${r.id}`}
                      type="button"
                      onClick={() =>
                        state.updateExtra(x.key, {
                          medicine: r.medicine ?? '',
                          dose: r.dose !== null && r.dose !== undefined ? String(r.dose) : x.dose,
                          unit: r.dose_unit ?? x.unit,
                          interval: r.interval_hours ? String(r.interval_hours) : x.interval,
                        })
                      }
                      className={chipClass(sameMedicine(x.medicine, r.medicine))}
                    >
                      {r.medicine}
                    </button>
                  ))}
              </div>
            )}
            <input
              type="text"
              value={x.medicine}
              onChange={(e) => state.updateExtra(x.key, { medicine: e.target.value })}
              placeholder="Medicine name on the label"
              aria-label="Medicine name"
              className={inputClass}
            />
            <DoseUnitPicker value={x.unit} onChange={(unit) => state.updateExtra(x.key, { unit })} />
            <SliderNumberField
              label="Dose given"
              unit={x.unit}
              value={x.dose}
              onChange={(v) => state.updateExtra(x.key, { dose: v })}
              range={doseSliderFor(x.unit)}
              labelClassName="text-stone-600 dark:text-stone-300"
              accentClassName="accent-pink-800"
            />
          </div>
        );
      })}

      {addButton}
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
        Ticked and added doses are saved with this feed and shown under it in Records. An added medicine is
        logged at the feed time.
      </p>
      </div>)}
    </div>
  );
};
