import React, { useMemo } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { DATA_KINDS } from '../../lib/dataKinds';
import { DiaperLoadControl } from './DiaperLoadControl';
import { StoolSelect } from './StoolSelect';
import {
  DEFAULT_DIAPER_LOAD,
  doesRecordMatchProfile,
  formatDiaperLoadText,
  formatStoolWord,
  isStoolWarning,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../utils/careInterpreter';
import { diaperDateFor, diapersByRecord, linkDiapers, linkedKey, type LinkedRef } from '../../lib/diaperLinks';
import type { RoutineRecord } from '../../types';

/**
 * "Diaper change" section of the sleep, bath and activity forms (owner ask, Dec 18 2026) and of the
 * Growth Measure form (owner ask, Dec 23 2026).
 * The diaper is saved as an ordinary `routine` row, linked to the record (src/lib/diaperLinks.ts),
 * so diaper counts, charts and summaries everywhere include it.
 */

export interface LinkedDiaperDraft {
  diaper: string;
  load: string;
  stool: string;
  /** Empty until the person picks a time: then the record's end time is used. */
  time: string;
}

export const emptyLinkedDiaper = (): LinkedDiaperDraft => ({ diaper: '', load: DEFAULT_DIAPER_LOAD, stool: '', time: '' });

export const hasDiaper = (d: LinkedDiaperDraft) => Boolean(d.diaper || normalizeStoolValue(d.stool));

const hhmm = (t: string | null) => (t ?? '').slice(0, 5);

/** One-line summary of a diaper row, e.g. "Dirty x2 · Yellow". */
export function diaperLine(r: RoutineRecord): string {
  const parts: string[] = [r.diaper || 'Diaper'];
  if (r['diaper load'] !== null && r['diaper load'] > 1) parts[0] += ` ${formatDiaperLoadText(r['diaper load'])}`;
  if (r.stool) parts.push(formatStoolWord(r.stool));
  return parts.join(' · ');
}

/** Diapers linked to each sleep, bath, activity or measure of the active profile (linkedKey → rows). */
export function useLinkedDiapers(): { links: Map<number, LinkedRef>; byRecord: Map<string, RoutineRecord[]> } {
  const { routineRecords, growthRecords, activeProfile, sleep, activities } = useApp();
  return useMemo(() => {
    const rows = activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords;
    const links = linkDiapers(rows, sleep.activeRecords, activities.activeRecords, growthRecords);
    return { links, byRecord: diapersByRecord(rows, links) };
  }, [routineRecords, growthRecords, activeProfile, sleep.activeRecords, activities.activeRecords]);
}

/** Saves the drafted diaper, linked to the saved record. Returns an error text, or null. */
export function useSaveLinkedDiaper() {
  const { addRoutineRecord, activeProfile } = useApp();
  return async (
    draft: LinkedDiaperDraft,
    ref: LinkedRef,
    when: { startDate: string; endDate: string; endTime: string },
    caregiver: string
  ): Promise<string | null> => {
    if (!hasDiaper(draft)) return null;
    const time = draft.time || hhmm(when.endTime);
    const res = await addRoutineRecord({
      profile_id: activeProfile?.id ?? null,
      date: diaperDateFor(time, when.startDate, when.endDate, when.endTime),
      time,
      diaper: draft.diaper || null,
      'diaper load': parseDiaperLoadCount(draft.load, 1),
      stool: normalizeStoolValue(draft.stool) || null,
      name: caregiver.trim() || null,
      linked_table: ref.table,
      linked_id: ref.id,
    });
    return res.record ? null : res.error ?? 'Could not save the diaper.';
  };
}

interface LinkedDiaperFieldsProps {
  draft: LinkedDiaperDraft;
  onChange: (next: LinkedDiaperDraft) => void;
  /** The record's end time (a measure: its time), used when no diaper time is picked. */
  defaultTime: string;
  /** The record being edited (its diapers are listed above the new one). */
  editing: LinkedRef | null;
  /** "sleep", "bath", "activity" or "measure", for the words. */
  noun: string;
}

const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

export const LinkedDiaperFields: React.FC<LinkedDiaperFieldsProps> = ({ draft, onChange, defaultTime, editing, noun }) => {
  const { byRecord } = useLinkedDiapers();
  const existing = editing ? byRecord.get(linkedKey(editing)) ?? [] : [];
  const open = hasDiaper(draft);
  const style = DATA_KINDS.diaper;

  return (
    <div className="space-y-2" role="group" aria-label={`Diaper change with this ${noun}`}>
      <div className={labelClass}>Diaper change</div>
      {existing.length > 0 && (
        <ul className="space-y-1">
          {existing.map((r) => (
            <li
              key={r.id}
              className={`flex items-center justify-between gap-2 px-3 min-h-9 rounded-xl text-xs font-semibold ${style.soft} ${style.text}`}
            >
              <span className="min-w-0 break-words">{diaperLine(r)}</span>
              <span className="font-mono tabular-nums">{hhmm(r.time)}</span>
            </li>
          ))}
          <li className="text-[0.6875rem] text-stone-500 dark:text-stone-400">Edit or delete these in Routine, under Records.</li>
        </ul>
      )}
      <div className="grid grid-cols-3 gap-1.5">
        {APP_CONFIG.diaper.presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange({ ...draft, diaper: draft.diaper === preset ? '' : preset })}
            aria-pressed={draft.diaper === preset}
            className={`h-11 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
              draft.diaper === preset
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-2">
          <div className={labelClass}>
            Load
            <div className="mt-1">
              <DiaperLoadControl value={draft.load} onChange={(load) => onChange({ ...draft, load })} />
            </div>
          </div>
          <div className={labelClass}>
            Stool
            <div className="mt-1">
              <StoolSelect value={draft.stool} onChange={(stool) => onChange({ ...draft, stool })} />
            </div>
          </div>
          <label className={labelClass}>
            Changed at
            <input
              type="time"
              value={draft.time || hhmm(defaultTime)}
              onChange={(e) => onChange({ ...draft, time: e.target.value })}
              aria-label="Diaper change time"
              className="mt-1 w-full min-w-0 px-2 h-9 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
            />
          </label>
        </div>
      )}
      {open && isStoolWarning(draft.stool) && (
        <p role="note" className="text-xs font-semibold text-red-700 dark:text-red-300">
          {APP_CONFIG.diaper.stoolWarningText}
        </p>
      )}
    </div>
  );
};

