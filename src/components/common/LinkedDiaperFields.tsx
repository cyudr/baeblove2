import { isAhead } from '../../utils/timeChecks';
import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { DATA_KINDS } from '../../lib/dataKinds';
import { confirmDelete } from '../../lib/deleteConfirm';
import { DiaperLoadControl } from './DiaperLoadControl';
import { StoolSelect } from './StoolSelect';
import { holdsStool, StoolTextureChips } from './StoolTextureChips';
import { splitTextureRemark, stoolWords } from '../../utils/stoolTexture';
import {
  DEFAULT_DIAPER_LOAD,
  doesRecordMatchProfile,
  formatDiaperLoadText,
  isStoolWarning,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../utils/careInterpreter';
import { diaperDateFor, diapersByRecord, isDiaperOnly, linkDiapers, linkedKey, type LinkedRef } from '../../lib/diaperLinks';
import type { RoutineRecord } from '../../types';
import { readTimer } from '../../lib/sleepTimerStore';
import { noteBabyUp } from '../../lib/wakePrompt';
import { parseLocalDateTimeMs } from '../../utils/stashFreshness';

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
  texture: string;
  /** Empty until the person picks a time: then the record's end time is used. */
  time: string;
}

export const emptyLinkedDiaper = (): LinkedDiaperDraft => ({ diaper: '', load: DEFAULT_DIAPER_LOAD, stool: '', texture: '', time: '' });

export const hasDiaper = (d: LinkedDiaperDraft) => Boolean(d.diaper || normalizeStoolValue(d.stool));

const hhmm = (t: string | null) => (t ?? '').slice(0, 5);

/** One-line summary of a diaper row, e.g. "Dirty x2 · Yellow". */
export function diaperLine(r: RoutineRecord): string {
  const parts: string[] = [r.diaper || 'Diaper'];
  if (r['diaper load'] !== null && r['diaper load'] > 1) parts[0] += ` ${formatDiaperLoadText(r['diaper load'])}`;
  if (stoolWords(r)) parts.push(stoolWords(r));
  return parts.join(' · ');
}

/** Diapers linked to each sleep, bath, activity, measure or feed of the active profile (linkedKey → rows). */
export function useLinkedDiapers(): { links: Map<number, LinkedRef>; byRecord: Map<string, RoutineRecord[]> } {
  const { routineRecords, growthRecords, activeProfile, sleep, activities } = useApp();
  return useMemo(() => {
    const rows = activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords;
    const links = linkDiapers(rows, sleep.activeRecords, activities.activeRecords, growthRecords);
    return { links, byRecord: diapersByRecord(rows, links) };
  }, [routineRecords, growthRecords, activeProfile, sleep.activeRecords, activities.activeRecords]);
}

/** True when the drafted diaper's own time is still to come: the form is not saved. */
export const isDiaperAhead = (draft: LinkedDiaperDraft, when: { startDate: string; endDate: string; endTime: string }): boolean =>
  hasDiaper(draft) &&
  Boolean(draft.time) &&
  isAhead(diaperDateFor(draft.time, when.startDate, when.endDate, when.endTime), draft.time);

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
      ...(draft.texture && holdsStool(draft.diaper, draft.stool) ? { stool_texture: draft.texture } : {}),
      name: caregiver.trim() || null,
      linked_table: ref.table,
      linked_id: ref.id,
    });
    if (res.record && activeProfile && ref.table !== 'sleep') {
      const at = parseLocalDateTimeMs(res.record.date ?? '', time);
      if (at !== null) {
        noteBabyUp(
          { profileId: activeProfile.id, kind: 'diaper', atMs: at, caregiver: caregiver.trim() },
          readTimer(activeProfile.id)
        );
      }
    }
    return res.record ? null : res.error ?? 'Could not save the diaper.';
  };
}

/**
 * Removes a diaper listed in a form, after the shared confirmation; the sleep, bath, activity or
 * measure itself is not touched. A row that also holds a feed keeps the feed and loses only its
 * diaper. Returns an error text, or null.
 */
function useRemoveLinkedDiaper() {
  const { removeRoutineRecord, editRoutineRecord } = useApp();
  return async (r: RoutineRecord, noun: string): Promise<string | null> => {
    const withFeed = !isDiaperOnly(r);
    const kept = withFeed ? `The ${noun} and the feed saved with it stay.` : `The ${noun} stays.`;
    if (!(await confirmDelete(`diaper ${hhmm(r.time)}`.trim(), kept))) return null;
    const res = withFeed
      ? await editRoutineRecord(r.id, {
          diaper: null,
          'diaper load': null,
          stool: null,
          stool_texture: null,
          remark: splitTextureRemark(r.remark).rest || null,
          linked_table: null,
          linked_id: null,
        })
      : await removeRoutineRecord(r.id);
    return res.error ?? null;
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

interface DiaperTimeFieldProps {
  /** Empty until a time is picked: then `defaultTime` is shown and used. */
  value: string;
  defaultTime: string;
  onChange: (time: string) => void;
  /** Small line under the field, for example the date when it differs from the record's. */
  hint?: string;
}

/** "Changed at": the diaper's own time, in every form that logs a diaper with something else. */
export const DiaperTimeField: React.FC<DiaperTimeFieldProps> = ({ value, defaultTime, onChange, hint }) => (
  <label className={labelClass}>
    Changed at
    <input
      type="time"
      value={value || hhmm(defaultTime)}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Diaper change time"
      className="mt-1 w-full min-w-0 px-2 h-9 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
    />
    {hint && <span className="mt-1 block font-normal text-stone-500 dark:text-stone-400">{hint}</span>}
  </label>
);

/** Diapers already saved with the record being edited, each with a bin. */
export const SavedDiapers: React.FC<{ of: LinkedRef | null; noun: string }> = ({ of, noun }) => {
  const { byRecord } = useLinkedDiapers();
  const existing = of ? byRecord.get(linkedKey(of)) ?? [] : [];
  const removeDiaper = useRemoveLinkedDiaper();
  const [removeError, setRemoveError] = useState<string | null>(null);
  const style = DATA_KINDS.diaper;

  return (
    <>
      {existing.length > 0 && (
        <ul className="space-y-1">
          {existing.map((r) => (
            <li
              key={r.id}
              className={`flex items-center justify-between gap-2 pl-3 min-h-11 rounded-xl text-xs font-semibold ${style.soft} ${style.text}`}
            >
              <span className="min-w-0 break-words">{diaperLine(r)}</span>
              <span className="flex items-center shrink-0">
                <span className="font-mono tabular-nums">{hhmm(r.time)}</span>
                <button
                  type="button"
                  onClick={async () => {
                    const problem = await removeDiaper(r, noun);
                    setRemoveError(problem ? `Could not remove this diaper: ${problem}` : null);
                  }}
                  className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                  aria-label={`Remove diaper ${hhmm(r.time)}`.trim()}
                  title="Remove this diaper"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </span>
            </li>
          ))}
          <li className="text-[0.6875rem] text-stone-500 dark:text-stone-400">To change one, edit it in Routine, under Records.</li>
        </ul>
      )}
      {removeError && (
        <p role="alert" className="text-[0.6875rem] font-semibold text-rose-700 dark:text-rose-300">{removeError}</p>
      )}
    </>
  );
};

export const LinkedDiaperFields: React.FC<LinkedDiaperFieldsProps> = ({ draft, onChange, defaultTime, editing, noun }) => {
  const open = hasDiaper(draft);

  return (
    <div className="space-y-2" role="group" aria-label={`Diaper change with this ${noun}`}>
      <div className={labelClass}>Diaper change</div>
      <SavedDiapers of={editing} noun={noun} />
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
          <DiaperTimeField value={draft.time} defaultTime={defaultTime} onChange={(time) => onChange({ ...draft, time })} />
        </div>
      )}
      {open && holdsStool(draft.diaper, draft.stool) && (
        <StoolTextureChips value={draft.texture} onChange={(texture) => onChange({ ...draft, texture })} />
      )}
      {open && isStoolWarning(draft.stool) && (
        <p role="note" className="text-xs font-semibold text-red-700 dark:text-red-300">
          {APP_CONFIG.diaper.stoolWarningText}
        </p>
      )}
    </div>
  );
};

