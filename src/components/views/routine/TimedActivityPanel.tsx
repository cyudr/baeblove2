import { isDiaperAhead } from '../../common/LinkedDiaperFields';
import { DIAPER_AHEAD_ERROR, START_AHEAD_ERROR, isAhead } from '../../../utils/timeChecks';
import { DuringSleepHint, StartAheadHint } from '../../common/TimeHints';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { careDayOf, careDayStartMs } from '../../../lib/dayTimes';
import { Play, Square, X, Trash2, Pencil } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import {
  emptyLinkedDiaper,
  LinkedDiaperFields,
  useSaveLinkedDiaper,
  type LinkedDiaperDraft,
} from '../../common/LinkedDiaperFields';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { ActivityLogToggle, pastLogCarry, type ActivityLogKind, type PastLogCarry, type PastLogRequest } from './ActivityLogToggle';
import { deleteWithUndo } from '../../../lib/undoStore';
import type { ActivityRecord } from '../../../types';
import {
  readActivityTimer,
  writeActivityTimer,
  type RunningActivity,
  type TimedActivityKind,
} from '../../../lib/activityTimerStore';
import { resumedIdOf } from '../../../lib/timerResume';
import { closeTimerDraft, type DraftEnd, type TimerDraft } from '../../../lib/timerDrafts';
import { formatSleepMinutes, parseLocal } from '../../../utils/sleepSummary';
import { activityKindOf, activitySpan, activityTitle } from '../../../utils/activitySummary';
import { FussyCheck, FussyPatternLine } from './FussyCheck';
import { TummyTimeToday } from './TummyTimeToday';
import { formatDayLabel, toYmd } from '../../../utils/dayLabel';

const MINUTE = 60_000;
const OTHER = '__other__';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** Latest moment at that clock time that is not in the future (later than now = yesterday). */
function startFromClock(hhmm: string, nowMs: number): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const d = new Date(nowMs);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

interface ActivityForm {
  editingId: number | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  /** A name from the pick list, or OTHER while typing one. */
  choice: string;
  otherText: string;
  caregiver: string;
  remark: string;
  /** True when saving should stop the running timer. */
  fromTimer: boolean;
  /** Unfinished timer draft this form completes (Activity card "Finish"). */
  draftKey?: string | null;
  /** Opened by the Activity card's "Log an activity" button: shows the Sleep / Bath / Activity choice. */
  pickKind?: boolean;
  /** The times were changed by hand, so they are kept when switching to another kind. */
  timesTouched?: boolean;
  /** Diaper changed with this bath or activity (its own routine row, linked to this one). */
  diaper: LinkedDiaperDraft;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

const WORDS: Record<
  TimedActivityKind,
  { one: string; start: string; stop: string; past: string; edit: string; save: string; finish: string; started: string; none: string; missing: string }
> = {
  bath: {
    one: 'bath',
    start: 'Start bath',
    stop: 'Done',
    past: 'Log a past bath',
    edit: 'Edit bath',
    save: 'Save bath',
    finish: 'Finish bath',
    started: 'Bath started at',
    none: 'No bath yet',
    missing:
      "Baths can't be saved yet: the activities table is not in Supabase. Run the activities SQL once in the Supabase SQL Editor. The timer still works on this device.",
  },
  activity: {
    one: 'activity',
    start: 'Start',
    stop: 'Done',
    past: 'Log a past activity',
    edit: 'Edit activity',
    save: 'Save activity',
    finish: 'Finish activity',
    started: 'Started at',
    none: 'Nothing yet',
    missing:
      "Activities can't be saved yet: the activities table is not in Supabase. Run the activities SQL once in the Supabase SQL Editor. The timer still works on this device.",
  },
  fussy: {
    one: 'fussy spell',
    start: 'Fussy now',
    stop: 'Calm now',
    past: 'Log a past fussy spell',
    edit: 'Edit fussy spell',
    save: 'Save fussy spell',
    finish: 'Finish fussy spell',
    started: 'Fussy since',
    none: 'None yet',
    missing:
      "Fussy spells can't be saved yet: the activities table is not in Supabase. Run the activities SQL once in the Supabase SQL Editor. The timer still works on this device.",
  },
};

interface TimedActivityPanelProps {
  kind: TimedActivityKind;
  /** A record to open in the edit form (from Records or Settings History); `nonce` repeats a request. */
  editRequest: { record: ActivityRecord; nonce: number } | null;
  /** The Activity card's "Log an activity" button, or a switch from another kind's form, asks for the past form. */
  pastRequest: PastLogRequest | null;
  /** Another kind was picked in the past form: the Activity card opens that kind's form. */
  onSwitchKind: (kind: ActivityLogKind, carry: PastLogCarry) => void;
  /** Bumped by a quick log request: opens the Done form when this timer is running. */
  stopRequest: number;
  /** Activity card "Finish" on an unfinished draft of this sub tab: open the form filled from it. */
  draftRequest?: { draft: TimerDraft; nonce: number } | null;
}

/**
 * Bath, Activity and Fussy sub tabs of the Routine Activity card: a timer (shared with other devices like
 * the sleep timer), today's summary, and a form to log or edit a past session. Saved to `activities`.
 */
export const TimedActivityPanel: React.FC<TimedActivityPanelProps> = ({
  kind,
  editRequest,
  pastRequest,
  onSwitchKind,
  stopRequest,
  draftRequest = null,
}) => {
  const { activeProfile, activities } = useApp();
  const profileId = activeProfile?.id ?? '';
  const words = WORDS[kind];
  const style = DATA_KINDS[kind];
  const pickList = kind === 'bath'
      ? APP_CONFIG.activities.bathKinds
      : kind === 'fussy'
        ? APP_CONFIG.activities.fussyHelps
        : APP_CONFIG.activities.activityKinds;

  const [running, setRunning] = useState<RunningActivity | null>(() => readActivityTimer(profileId, kind));
  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<ActivityForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justSavedId, setJustSavedId] = useState<number | null>(null);
  const [editingStart, setEditingStart] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const saveLinkedDiaper = useSaveLinkedDiaper();
  /** Activity picked before starting the timer. */
  const [nextActivity, setNextActivity] = useState('');
  const [nextOther, setNextOther] = useState('');

  useEffect(() => {
    setRunning(readActivityTimer(profileId, kind));
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_CONFIG.activities.timerStorageKey) setRunning(readActivityTimer(profileId, kind));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [profileId, kind]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), running ? 1000 : 30_000);
    const onVisible = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [running]);

  useEffect(() => {
    if (!running) setEditingStart(false);
    setStartError(null);
  }, [running]);

  /** This sub tab's records of the open profile, newest first. */
  const mine = useMemo(
    () => activities.activeRecords.filter((r) => activityKindOf(r) === kind),
    [activities.activeRecords, kind]
  );

  // Start the pick list on the activity logged last.
  useEffect(() => {
    // What helped is only known afterwards, so nothing is picked before a fussy spell.
    if (nextActivity || kind === 'fussy') return;
    const last = mine.find((r) => (r.activity ?? '').trim())?.activity?.trim();
    if (last) {
      if (pickList.includes(last)) setNextActivity(last);
      else {
        setNextActivity(OTHER);
        setNextOther(last);
      }
    } else if (kind === 'bath') setNextActivity(pickList[0] ?? '');
  }, [mine, nextActivity, pickList, kind]);

  const today = useMemo(() => {
    const dayStart = careDayStartMs(careDayOf(now));
    let minutes = 0;
    let count = 0;
    const byName = new Map<string, number>();
    for (const r of mine) {
      const span = activitySpan(r);
      if (!span || span.end <= dayStart) continue;
      const m = (Math.min(span.end, now) - Math.max(span.start, dayStart)) / MINUTE;
      if (m <= 0) continue;
      minutes += m;
      count += 1;
      const name = activityTitle(r);
      byName.set(name, (byName.get(name) ?? 0) + m);
    }
    return { minutes, count, byName: Array.from(byName.entries()).sort((a, b) => b[1] - a[1]) };
  }, [mine, now]);

  const last = mine[0] ?? null;
  const lastText = last
    ? `${formatDayLabel(last.date ?? '', toYmd(new Date(now)))} ${(last.time ?? '').slice(0, 5)}`.trim()
    : words.none;

  const lastCaregiver = mine.find((r) => r.name)?.name ?? '';

  /** The saved record this timer carries on with (Resume): finishing changes that one. */
  const resumed = running?.resumeOf !== undefined ? activities.resumed.find((r) => r.id === running.resumeOf) ?? null : null;

  const pickedName = (choice: string, other: string) => (choice === OTHER ? other.trim() : choice);

  const startTimer = () => {
    if (!profileId) return;
    const value: RunningActivity = { startMs: Date.now(), activity: pickedName(nextActivity, nextOther) };
    writeActivityTimer(profileId, kind, value);
    setRunning(value);
    setError(null);
  };

  /** Clears the running timer; `end` says what happens to its draft (default: discarded). */
  const cancelTimer = (end?: DraftEnd) => {
    if (!profileId) return;
    writeActivityTimer(profileId, kind, null, end);
    setRunning(null);
    setEditingStart(false);
  };

  /** "Finish later": stop the timer now and keep the session as an unfinished draft. */
  const finishLater = () => {
    if (!form || !form.fromTimer) return;
    const end = parseLocal(form.endDate, form.endTime) ?? Date.now();
    cancelTimer({
      status: 'stopped',
      endedAtMs: end,
      fields: {
        activity: pickedName(form.choice, form.otherText),
        caregiver: form.caregiver,
        remark: form.remark,
      },
    });
    setForm(null);
  };

  const changeStart = (hhmm: string) => {
    if (!profileId || !running) return;
    const nowMs = Date.now();
    const startMs = startFromClock(hhmm, nowMs);
    if (startMs === null) return;
    if (nowMs - startMs > APP_CONFIG.activities.maxRunningEditHours * 60 * MINUTE) {
      setStartError('That time is later than now. Pick the time it started.');
      return;
    }
    setStartError(null);
    if (startMs === running.startMs) return;
    const value: RunningActivity = { ...running, startMs };
    writeActivityTimer(profileId, kind, value);
    setRunning(value);
    setNow(Date.now());
  };

  const splitName = (name: string): { choice: string; otherText: string } =>
    !name ? { choice: '', otherText: '' } : pickList.includes(name) ? { choice: name, otherText: '' } : { choice: OTHER, otherText: name };

  const openForm = (next: ActivityForm) => {
    setError(null);
    setForm(next);
  };

  const openStop = () => {
    if (!running) return;
    const start = new Date(running.startMs);
    const end = new Date();
    openForm({
      editingId: resumed?.id ?? null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      ...splitName(running.activity),
      caregiver: resumed ? resumed.name ?? '' : lastCaregiver,
      remark: resumed?.remark ?? '',
      fromTimer: true,
      diaper: emptyLinkedDiaper(),
    });
  };

  /** One tap stop: saves the spell at once. What helped can be added below, in one more tap. */
  const stopFussy = async () => {
    if (!running || isSaving) return;
    const start = new Date(running.startMs);
    const end = new Date();
    setIsSaving(true);
    setError(null);
    const spell = {
      date: toDateStr(start),
      time: toTimeStr(start),
      end_date: toDateStr(end),
      end_time: toTimeStr(end),
      duration_min: Math.max(1, Math.round((end.getTime() - start.getTime()) / MINUTE)),
      kind,
    };
    const res = resumed ? await activities.edit(resumed.id, spell) : await activities.add(spell);
    setIsSaving(false);
    if (!res.record) {
      setError(res.error ?? `Could not save this ${words.one}. The timer is still running.`);
      return;
    }
    cancelTimer({ status: 'completed', recordTable: 'activities', recordId: res.record.id });
    setJustSavedId(res.record.id);
  };

  /** The spell just stopped, while it is still in the list. */
  const justSaved = justSavedId !== null ? mine.find((r) => r.id === justSavedId) ?? null : null;
  const setHelped = async (record: ActivityRecord, helped: string) => {
    const res = await activities.edit(record.id, { activity: (record.activity ?? '') === helped ? null : helped });
    setError(res.record ? null : res.error ?? 'Could not save what helped.');
  };

  const openPast = (carry?: PastLogCarry) => {
    const end = new Date();
    const start = new Date(end.getTime() - APP_CONFIG.activities.defaultPastMinutes[kind] * MINUTE);
    openForm({
      editingId: null,
      ...(carry?.times ?? {
        startDate: toDateStr(start),
        startTime: toTimeStr(start),
        endDate: toDateStr(end),
        endTime: toTimeStr(end),
      }),
      ...splitName(pickedName(nextActivity, nextOther)),
      caregiver: carry?.caregiver ?? lastCaregiver,
      remark: carry?.remark ?? '',
      fromTimer: false,
      pickKind: true,
      timesTouched: Boolean(carry?.times),
      diaper: carry?.diaper ?? emptyLinkedDiaper(),
    });
  };

  const openEdit = (r: ActivityRecord) => {
    const span = activitySpan(r);
    const end = span ? new Date(span.end) : null;
    openForm({
      editingId: r.id,
      startDate: r.date ?? '',
      startTime: (r.time ?? '').slice(0, 5),
      endDate: r.end_date ?? (end ? toDateStr(end) : r.date ?? ''),
      endTime: (r.end_time ?? '').slice(0, 5) || (end ? toTimeStr(end) : ''),
      ...splitName((r.activity ?? '').trim()),
      caregiver: r.name ?? '',
      remark: r.remark ?? '',
      fromTimer: false,
      diaper: emptyLinkedDiaper(),
    });
  };

  // Records card or Settings History asked to edit one of this sub tab's records.
  const handledNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!editRequest || handledNonce.current === editRequest.nonce) return;
    if (activityKindOf(editRequest.record) !== kind) return;
    handledNonce.current = editRequest.nonce;
    openEdit(editRequest.record);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequest, kind]);

  // The Activity card's header button asks for the past form.
  const handledPast = useRef(pastRequest?.nonce ?? 0);
  useEffect(() => {
    if (!pastRequest || pastRequest.nonce === handledPast.current) return;
    handledPast.current = pastRequest.nonce;
    openPast(pastRequest.carry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastRequest]);

  // Activity card "Finish" on an unfinished draft: the form, filled from it.
  const handledDraft = useRef(draftRequest?.nonce ?? 0);
  useEffect(() => {
    if (!draftRequest || draftRequest.nonce === handledDraft.current || draftRequest.draft.form !== kind) return;
    handledDraft.current = draftRequest.nonce;
    const { draft } = draftRequest;
    const f = draft.fields;
    const start = new Date(draft.startedAtMs);
    const end = new Date(draft.endedAtMs ?? Date.now());
    const was = activities.records.find((r) => r.id === resumedIdOf(draft));
    openForm({
      editingId: was?.id ?? null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      ...splitName(typeof f.activity === 'string' ? f.activity.trim() : ''),
      caregiver: typeof f.caregiver === 'string' ? f.caregiver : was?.name ?? lastCaregiver,
      remark: typeof f.remark === 'string' ? f.remark : was?.remark ?? '',
      fromTimer: false,
      draftKey: draft.key,
      diaper: emptyLinkedDiaper(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftRequest, kind]);

  const handledStop = useRef(stopRequest);
  useEffect(() => {
    if (stopRequest === handledStop.current) return;
    handledStop.current = stopRequest;
    if (kind === 'fussy') {
      // One tap on Fussy in the + menu starts it; while it runs, the tap only shows it.
      if (!running) startTimer();
    } else if (running) openStop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopRequest]);

  const formStart = form ? parseLocal(form.startDate, form.startTime) : null;
  const formEnd = form ? parseLocal(form.endDate, form.endTime) : null;
  // A timer stopped within the same minute it started (a quick hair wash) still saves, as 1 minute.
  const formMinutes =
    formStart !== null && formEnd !== null && (formEnd > formStart || (form?.fromTimer && formEnd === formStart))
      ? Math.max(1, (formEnd - formStart) / MINUTE)
      : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (isAhead(form.startDate, form.startTime) || isAhead(form.endDate, form.endTime)) {
      setError(START_AHEAD_ERROR);
      return;
    }
    if (isDiaperAhead(form.diaper, form)) {
      setError(DIAPER_AHEAD_ERROR);
      return;
    }
    if (formMinutes === null) {
      setError('The end must be after the start.');
      return;
    }
    if (formMinutes > 24 * 60) {
      setError('That is longer than 24 hours. Check the dates.');
      return;
    }
    const name = pickedName(form.choice, form.otherText);
    if (kind === 'activity' && !name) {
      setError('Pick what the activity was, or type it under Other.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const payload: Partial<ActivityRecord> = {
      date: form.startDate,
      time: form.startTime,
      end_date: form.endDate,
      end_time: form.endTime,
      duration_min: Math.round(formMinutes),
      kind,
      activity: name || null,
      name: form.caregiver || null,
      remark: form.remark || null,
    };
    const res =
      form.editingId !== null ? await activities.edit(form.editingId, payload) : await activities.add(payload);
    if (!res.record) {
      setIsSaving(false);
      setError(res.error ?? `Could not save this ${words.one}.`);
      return;
    }
    const saved: DraftEnd = { status: 'completed', recordTable: 'activities', recordId: res.record.id };
    if (form.fromTimer) cancelTimer(saved);
    if (form.draftKey) closeTimerDraft(form.draftKey, saved);
    const recordId = form.editingId ?? (res.record.id > 0 ? res.record.id : null);
    const diaperProblem =
      recordId !== null
        ? await saveLinkedDiaper(
            form.diaper,
            { table: 'activities', id: recordId },
            { startDate: form.startDate, endDate: form.endDate, endTime: form.endTime },
            form.caregiver
          )
        : null;
    setIsSaving(false);
    if (diaperProblem) {
      // The record is saved: keep the form open on it, so a retry saves only the diaper.
      setForm({ ...form, editingId: recordId, fromTimer: false });
      setError(`The ${words.one} was saved. ${diaperProblem}`);
      return;
    }
    setForm(null);
  };

  const handleDelete = () => {
    if (!form || form.editingId === null) return;
    const id = form.editingId;
    const label = `${pickedName(form.choice, form.otherText) || words.one} ${form.startTime}`;
    setForm(null);
    // Same key as the Records card row, so the row hides while Undo is offered.
    deleteWithUndo(`routine-records:a${id}`, label.toLowerCase(), () => void activities.remove(id));
  };

  const chipClass = (active: boolean) =>
    `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
      active ? style.solid : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
    }`;

  const renderPicker = (
    choice: string,
    otherText: string,
    onChange: (next: { choice: string; otherText: string }) => void,
    idPrefix: string
  ) => (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {pickList.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={choice === name}
            onClick={() => onChange({ choice: choice === name && kind !== 'activity' ? '' : name, otherText })}
            className={chipClass(choice === name)}
          >
            {name}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={choice === OTHER}
          onClick={() => onChange({ choice: OTHER, otherText })}
          className={chipClass(choice === OTHER)}
        >
          Other
        </button>
      </div>
      {choice === OTHER && (
        <input
          id={`${idPrefix}-other`}
          type="text"
          value={otherText}
          autoFocus
          onChange={(e) => onChange({ choice: OTHER, otherText: e.target.value })}
          placeholder={kind === 'bath' ? 'What kind of bath' : kind === 'fussy' ? 'What helped' : 'What did baby do'}
          aria-label={kind === 'bath' ? 'Other kind of bath' : kind === 'fussy' ? 'What else helped' : 'Other activity'}
          className={inputClass.replace('mt-1 ', '')}
        />
      )}
    </div>
  );

  const runningName = running?.activity || style.label;

  return (
    <div className="space-y-3">
      {activities.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          {words.missing}
        </div>
      )}

      {running ? (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
              <span className="truncate">{runningName} since</span>
              <button
                type="button"
                onClick={() => setEditingStart((v) => !v)}
                aria-expanded={editingStart}
                aria-label={`Change the time the ${words.one} started`}
                className={`min-h-8 px-1.5 -mx-0.5 rounded-lg inline-flex items-center gap-1 underline decoration-dotted underline-offset-2 cursor-pointer ${style.text}`}
              >
                <span className="font-mono tabular-nums">{toTimeStr(new Date(running.startMs))}</span>
                <Pencil className="w-3 h-3" />
              </button>
            </div>
            <div className={`text-3xl font-black font-mono tabular-nums ${style.text}`}>{formatClock(now - running.startMs)}</div>
          </div>
          <button
            type="button"
            onClick={() => cancelTimer()}
            className="min-h-11 px-3 rounded-2xl text-xs font-bold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={kind === 'fussy' ? () => void stopFussy() : openStop}
            disabled={isSaving}
            className="min-h-11 px-4 rounded-2xl text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            {words.stop}
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 grid grid-cols-2 gap-2">
              <div>
                <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Today</div>
                <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatSleepMinutes(today.minutes)}
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  {today.count}{' '}
                  {kind === 'bath'
                    ? today.count === 1 ? 'bath' : 'baths'
                    : kind === 'fussy'
                      ? today.count === 1 ? 'time' : 'times'
                      : today.count === 1 ? 'session' : 'sessions'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Last</div>
                <div className="text-sm font-bold text-stone-900 dark:text-white truncate">
                  {last ? (kind === 'fussy' && last.activity?.trim() ? `Helped: ${last.activity.trim().toLowerCase()}` : activityTitle(last)) : words.none}
                </div>
                {last && <div className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400 truncate">{lastText}</div>}
              </div>
            </div>
            <button
              type="button"
              onClick={startTimer}
              disabled={!profileId || (kind === 'activity' && !pickedName(nextActivity, nextOther))}
              className={`min-h-[4.5rem] px-4 rounded-2xl text-sm font-bold flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${style.solid}`}
            >
              <Play className="w-5 h-5" />
              {words.start}
            </button>
          </div>
          {kind !== 'fussy' && <div>
            <div className={`${labelClass} mb-1`}>{kind === 'bath' ? 'Kind of bath' : 'What to start'}</div>
            {renderPicker(nextActivity, nextOther, ({ choice, otherText }) => {
              setNextActivity(choice);
              setNextOther(otherText);
            }, `${kind}-next`)}
          </div>}
          {kind === 'activity' && today.byName.length > 0 && (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Today:{' '}
              {today.byName.map(([name, m], i) => (
                <span key={name}>
                  {i > 0 ? ' · ' : ''}
                  {name} <span className="font-mono tabular-nums">{formatSleepMinutes(m)}</span>
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {running && editingStart && (
        <div className="px-3 py-2.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor={`${kind}-running-start`} className="text-xs font-semibold text-stone-700 dark:text-stone-200">
              {words.started}
            </label>
            <input
              id={`${kind}-running-start`}
              type="time"
              autoFocus
              value={toTimeStr(new Date(running.startMs))}
              onChange={(e) => changeStart(e.target.value)}
              className="h-11 min-w-0 flex-1 px-3 text-sm font-mono tabular-nums bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-500"
            />
            <button
              type="button"
              onClick={() => {
                setEditingStart(false);
                setStartError(null);
              }}
              className={`min-h-11 px-4 rounded-xl text-sm font-bold cursor-pointer ${style.solid}`}
            >
              Done
            </button>
          </div>
          <div className={`text-[0.6875rem] ${startError ? 'text-rose-700 dark:text-rose-300' : 'text-stone-500 dark:text-stone-400'}`}>
            {startError ?? 'Changes apply at once; the timer keeps running.'}
          </div>
        </div>
      )}

      {running && (
        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          Today so far: <span className="font-mono tabular-nums">{formatSleepMinutes(today.minutes + (now - running.startMs) / MINUTE)}</span>
        </div>
      )}

      {kind === 'fussy' && !form && error && (
        <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>
      )}

      {kind === 'fussy' && !running && justSaved && (
        <div className={`px-3 py-2.5 rounded-2xl space-y-2 ${style.soft}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold ${style.text}`}>
              Saved {formatSleepMinutes(justSaved.duration_min ?? 0)}. What helped?
            </span>
            <button
              type="button"
              onClick={() => openEdit(justSaved)}
              className={`min-h-8 px-2 text-xs font-bold underline underline-offset-2 cursor-pointer ${style.text}`}
            >
              Edit
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pickList.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={justSaved.activity === name}
                onClick={() => void setHelped(justSaved, name)}
                className={chipClass(justSaved.activity === name)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {kind === 'activity' && !running && <TummyTimeToday now={now} />}
      {kind === 'fussy' && running && <FussyCheck now={now} />}
      {kind === 'fussy' && !running && <FussyPatternLine records={mine} now={now} />}

      {form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setForm(null)}
          role="dialog"
          aria-modal="true"
          aria-label={style.label}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {form.fromTimer ? words.save : form.draftKey ? words.finish : form.editingId !== null ? words.edit : words.past}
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

            {form.editingId === null && form.pickKind && (
              <ActivityLogToggle
                selected={kind}
                onSwitch={(next) => {
                  if (isSaving) return;
                  setForm(null);
                  onSwitchKind(next, pastLogCarry(form));
                }}
              />
            )}

            <div>
              <div className={`${labelClass} mb-1`}>{kind === 'bath' ? 'Kind of bath' : kind === 'fussy' ? 'What helped (optional)' : 'Activity'}</div>
              {renderPicker(form.choice, form.otherText, (next) => setForm({ ...form, ...next }), `${kind}-form`)}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Started (date)
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value, timesTouched: true })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value, timesTouched: true })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Ended (date)
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value, timesTouched: true })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value, timesTouched: true })}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-300">
              Length:{' '}
              <span className="font-bold font-mono tabular-nums">
                {formMinutes !== null ? formatSleepMinutes(formMinutes) : '–'}
              </span>
            </div>
            <StartAheadHint
              what="The start"
              date={form.startDate}
              time={form.startTime}
              onStart={(startDate, startTime) => setForm({ ...form, startDate, startTime, timesTouched: true })}
            />
            <StartAheadHint
              what="The end"
              date={form.endDate}
              time={form.endTime}
              onStart={(endDate, endTime) => setForm({ ...form, endDate, endTime, timesTouched: true })}
            />
            <DuringSleepHint startMs={formStart} endMs={formEnd} />

            <LinkedDiaperFields
              draft={form.diaper}
              onChange={(diaper) => setForm({ ...form, diaper })}
              defaultTime={form.endTime}
              editing={form.editingId !== null ? { table: 'activities', id: form.editingId } : null}
              noun={words.one}
            />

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
              {form.editingId !== null && !form.fromTimer && !form.draftKey && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
              {form.fromTimer && (
                <button
                  type="button"
                  onClick={finishLater}
                  className="min-h-11 px-3 rounded-2xl text-sm font-bold cursor-pointer bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200"
                >
                  Finish later
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className={`flex-1 min-h-11 rounded-2xl text-sm font-bold cursor-pointer disabled:opacity-60 ${style.solid}`}
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

