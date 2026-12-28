import { isDiaperAhead } from '../../common/LinkedDiaperFields';
import { DIAPER_AHEAD_ERROR, START_AHEAD_ERROR, isAhead } from '../../../utils/timeChecks';
import { SleepClashHint, StartAheadHint } from '../../common/TimeHints';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Play, Square, Plus, X, Trash2, Pencil, ArrowLeftRight } from 'lucide-react';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import { useRecordEditIntent } from '../../../lib/recordEditIntent';
import type { SleepRecord } from '../../../types';
import { readTimers, writeTimer, type RunningSleep, type SleepType } from '../../../lib/sleepTimerStore';
import { closeTimerDraft, type DraftEnd, type TimerDraft } from '../../../lib/timerDrafts';
import { requestQuickLog, useQuickLogIntent } from '../../../lib/quickLogIntent';
import { RoutineLogToggle, ROUTINE_LOG_OPENS } from './RoutineLogToggle';
import { ActivityLogToggle, pastLogCarry, type ActivityLogKind, type PastLogCarry, type PastLogRequest } from './ActivityLogToggle';
import { formatSleepMinutes, getSleepSpans, joinSleeps, noSleepSinceText, parseLocal, summariseSleep } from '../../../utils/sleepSummary';
import {
  emptyLinkedDiaper,
  LinkedDiaperFields,
  useSaveLinkedDiaper,
  type LinkedDiaperDraft,
} from '../../common/LinkedDiaperFields';
import { sleepTypeAt } from '../../../utils/sleepType';
import { nightRangeText } from '../../../lib/dayTimes';

const MINUTE = 60_000;

// ---- date helpers --------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const defaultType = (at: Date): SleepType => sleepTypeAt(at);
const typeHint = () => `Picked from the time: night ${nightRangeText()}, nap otherwise. Tap to change.`;

/**
 * A new start time re-picks the type, unless the family already changed it by hand (the type no
 * longer matches what the old start time would pick).
 */
function retype(current: SleepType, oldStartMs: number | null, newStartMs: number | null): SleepType {
  if (oldStartMs === null || newStartMs === null || Number.isNaN(oldStartMs) || Number.isNaN(newStartMs)) return current;
  return current === defaultType(new Date(oldStartMs)) ? defaultType(new Date(newStartMs)) : current;
}

/**
 * Start time picked for a running sleep: the latest moment at that clock time that is not in the
 * future (a time later than now means yesterday, for example a night sleep started before midnight).
 */
function startFromClock(hhmm: string, nowMs: number): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const d = new Date(nowMs);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// ---- form state ------------------------------------------------------------

interface SleepForm {
  editingId: number | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  type: SleepType;
  place: string;
  caregiver: string;
  remark: string;
  /** True when saving should stop the running timer. */
  fromTimer: boolean;
  /** Unfinished timer draft this form completes (Activity card "Finish"). */
  draftKey?: string | null;
  /** Opened by the Activity card's "Log an activity" button: shows the Sleep / Bath / Activity choice. */
  pickKind?: boolean;
  /** Opened by "Add sleep": the times are the whole unlogged stretch, still to be set. */
  fillIn?: boolean;
  /** The times were changed by hand, so they are kept when switching to another kind. */
  timesTouched?: boolean;
  /** Diaper changed with this sleep (saved as its own routine row, linked to the sleep). */
  diaper: LinkedDiaperDraft;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-indigo-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean) {
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-indigo-700 border-indigo-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

/**
 * Routine sleep card: a sleep timer that survives refresh and a locked phone, today's total,
 * how long the baby has been awake. Past sleeps are listed in the Routine Records card. Saved to the `sleep` table.
 */
interface SleepCardProps {
  /** Shown inside the Activity card's Sleep sub tab: no card frame or title of its own. */
  embedded?: boolean;
  /** Called when a quick log or a Records edit needs this panel (the Activity card shows the Sleep sub tab). */
  onActivate?: () => void;
  /** The Activity card's "Log an activity" button, or a switch from another kind's form, asks for the past form. */
  pastRequest?: PastLogRequest | null;
  /** Another kind was picked in the past form: the Activity card opens that kind's form. */
  onSwitchKind?: (kind: ActivityLogKind, carry: PastLogCarry) => void;
  /** Activity card "Finish" on an unfinished sleep draft: open the form filled from it. */
  draftRequest?: { draft: TimerDraft; nonce: number } | null;
}

export const SleepCard: React.FC<SleepCardProps> = ({ embedded = false, onActivate, pastRequest = null, onSwitchKind, draftRequest = null }) => {
  const { activeProfile, sleep } = useApp();
  const profileId = activeProfile?.id ?? '';

  const [running, setRunning] = useState<RunningSleep | null>(() =>
    profileId ? readTimers()[profileId] ?? null : null
  );
  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<SleepForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [editingStart, setEditingStart] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** "Moved" tapped: asks where to. */
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  /** Place picked on the panel before the timer starts; the timer then carries it. */
  const [nextPlace, setNextPlace] = useState<string>(APP_CONFIG.sleep.defaultPlace);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const saveLinkedDiaper = useSaveLinkedDiaper();

  // Reload the timer when the profile changes or another tab changes it.
  useEffect(() => {
    setRunning(profileId ? readTimers()[profileId] ?? null : null);
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_CONFIG.sleep.timerStorageKey) {
        setRunning(profileId ? readTimers()[profileId] ?? null : null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [profileId]);

  // Tick every second while the timer runs, otherwise every minute (for "awake for").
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
    setMoving(false);
    setMoveError(null);
  }, [running]);

  const spans = useMemo(() => getSleepSpans(sleep.activeRecords), [sleep.activeRecords]);
  const { today, awakeMs, noSleepSinceMs } = useMemo(() => summariseSleep(spans, running, now), [spans, running, now]);
  /** The sleep this one carries on from, when baby was moved ("Moved"). */
  const movedFrom = useMemo(() => {
    if (!running) return null;
    const last = joinSleeps(spans).at(-1);
    return last && Math.abs(running.startMs - last.end) <= APP_CONFIG.sleep.joinGapMin * MINUTE ? last : null;
  }, [spans, running]);
  const recent = spans.slice(0, APP_CONFIG.sleep.recentCount);

  const startTimer = () => {
    if (!profileId) return;
    const value: RunningSleep = { startMs: Date.now(), type: defaultType(new Date()), place: nextPlace };
    writeTimer(profileId, value);
    setRunning(value);
    setError(null);
  };

  /** Clears the running timer; `end` says what happens to its draft (default: discarded). */
  const cancelTimer = (end?: DraftEnd) => {
    if (!profileId) return;
    writeTimer(profileId, null, end);
    setRunning(null);
    setEditingStart(false);
  };

  /** "Finish later": stop the timer now and keep the sleep as an unfinished draft. */
  const finishLater = () => {
    if (!form || !form.fromTimer) return;
    const end = parseLocal(form.endDate, form.endTime) ?? Date.now();
    cancelTimer({
      status: 'stopped',
      endedAtMs: end,
      fields: { type: form.type, place: form.place, caregiver: form.caregiver, remark: form.remark },
    });
    setForm(null);
  };

  /** Moves the start of the running sleep (timer started late); the clock keeps running. */
  const changeStart = (hhmm: string) => {
    if (!profileId || !running) return;
    const nowMs = Date.now();
    const startMs = startFromClock(hhmm, nowMs);
    if (startMs === null) return;
    // A time later than now is read as yesterday, which only makes sense for a sleep that crossed
    // midnight; anything longer than the limit is a typo for a future time, so it is not applied.
    if (nowMs - startMs > APP_CONFIG.sleep.maxRunningEditHours * 60 * MINUTE) {
      setStartError('That time is later than now. Pick the time baby fell asleep.');
      return;
    }
    setStartError(null);
    if (startMs === running.startMs) return;
    const type = retype(running.type, running.startMs, startMs);
    const value: RunningSleep = { ...running, startMs, type };
    writeTimer(profileId, value);
    setRunning(value);
    setNow(Date.now());
  };

  /** Tap on "Nap" / "Night sleep" while the timer runs switches the type. */
  const toggleRunningType = () => {
    if (!profileId || !running) return;
    const value: RunningSleep = { ...running, type: running.type === 'night' ? 'nap' : 'night' };
    writeTimer(profileId, value);
    setRunning(value);
  };

  /** "Where" on the panel: changes the running sleep, or the place the next one starts with. */
  const changePanelPlace = (place: string) => {
    if (running && profileId) {
      const value: RunningSleep = { ...running, place };
      writeTimer(profileId, value);
      setRunning(value);
    } else {
      setNextPlace(place);
    }
  };

  /**
   * "Moved": baby is still asleep in another place. Saves the part so far with its own place and
   * carries on with a new timer from now; counts take the parts as one sleep (joinSleeps).
   */
  const moveTo = async (place: string) => {
    if (!profileId || !running || isMoving || !place) return;
    const from = running;
    const nowMs = Date.now();
    // Whole clock minutes, as saved in the record's times.
    const minutes = Math.floor(nowMs / MINUTE) - Math.floor(from.startMs / MINUTE);
    if (minutes < 1) {
      // Nothing worth a record of its own yet: only the place changes.
      changePanelPlace(place);
      setMoving(false);
      return;
    }
    setIsMoving(true);
    setMoveError(null);
    const start = new Date(from.startMs);
    const end = new Date(nowMs);
    const res = await sleep.add({
      date: toDateStr(start),
      time: toTimeStr(start),
      end_date: toDateStr(end),
      end_time: toTimeStr(end),
      duration_min: minutes,
      sleep_type: from.type,
      place: from.place?.trim() || null,
      name: recent[0]?.record.name || null,
      remark: null,
    });
    setIsMoving(false);
    if (!res.record) {
      setMoveError(res.error ?? 'Could not save the sleep so far. The timer keeps running.');
      return;
    }
    // Stopped meanwhile, here or on another phone: do not start it again.
    if (readTimers()[profileId]?.startMs !== from.startMs) return;
    writeTimer(profileId, null, { status: 'completed', recordTable: 'sleep', recordId: res.record.id });
    const value: RunningSleep = { startMs: nowMs, type: from.type, place };
    writeTimer(profileId, value);
    setRunning(value);
    setNow(Date.now());
  };

  /** New start date/time in the form; a new sleep re-picks its type unless changed by hand. */
  const setFormStart = (startDate: string, startTime: string) => {
    if (!form) return;
    const type =
      form.editingId === null
        ? retype(
            form.type,
            parseLocal(form.startDate, form.startTime),
            parseLocal(startDate, startTime),
          )
        : form.type;
    setForm({ ...form, startDate, startTime, type, timesTouched: true, fillIn: false });
  };

  const openForm = (next: SleepForm) => {
    setError(null);
    setForm(next);
  };

  const openWokeUp = () => {
    if (!running) return;
    const start = new Date(running.startMs);
    const end = new Date();
    openForm({
      editingId: null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      type: running.type,
      place: running.place ?? APP_CONFIG.sleep.defaultPlace,
      caregiver: recent[0]?.record.name ?? '',
      remark: '',
      fromTimer: true,
      diaper: emptyLinkedDiaper(),
    });
  };

  const openPast = (pickKind = false, carry?: PastLogCarry, fillIn = false) => {
    const end = new Date();
    const start = new Date(end.getTime() - 60 * MINUTE);
    const times = carry?.times ?? {
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
    };
    const startMs = parseLocal(times.startDate, times.startTime);
    openForm({
      editingId: null,
      ...times,
      type: defaultType(startMs === null ? start : new Date(startMs)),
      place: APP_CONFIG.sleep.defaultPlace,
      caregiver: carry?.caregiver ?? recent[0]?.record.name ?? '',
      remark: carry?.remark ?? '',
      fromTimer: false,
      fillIn,
      pickKind,
      timesTouched: Boolean(carry?.times),
      diaper: carry?.diaper ?? emptyLinkedDiaper(),
    });
  };

  /** "Add sleep" when nothing was logged for hours: the form over that time, to be set to the real one. */
  const addMissingSleep = () => {
    if (noSleepSinceMs === null) return;
    const from = new Date(noSleepSinceMs);
    const to = new Date();
    openPast(false, {
      times: { startDate: toDateStr(from), startTime: toTimeStr(from), endDate: toDateStr(to), endTime: toTimeStr(to) },
      caregiver: recent[0]?.record.name ?? '',
      remark: '',
      diaper: emptyLinkedDiaper(),
    }, true);
  };

  const openEdit = (r: SleepRecord) => {
    openForm({
      editingId: r.id,
      startDate: r.date ?? '',
      startTime: (r.time ?? '').slice(0, 5),
      endDate: r.end_date ?? r.date ?? '',
      endTime: (r.end_time ?? '').slice(0, 5),
      type: r.sleep_type === 'night' ? 'night' : 'nap',
      place: r.place ?? '',
      caregiver: r.name ?? '',
      remark: r.remark ?? '',
      fromTimer: false,
      diaper: emptyLinkedDiaper(),
    });
  };

  const formStart = form ? parseLocal(form.startDate, form.startTime) : null;
  const formEnd = form ? parseLocal(form.endDate, form.endTime) : null;
  const formMinutes =
    formStart !== null && formEnd !== null && formEnd > formStart ? (formEnd - formStart) / MINUTE : null;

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
      setError('Woke up must be after fell asleep.');
      return;
    }
    if (formMinutes > 24 * 60) {
      setError('That is longer than 24 hours. Check the dates.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const payload: Partial<SleepRecord> = {
      date: form.startDate,
      time: form.startTime,
      end_date: form.endDate,
      end_time: form.endTime,
      duration_min: Math.round(formMinutes),
      sleep_type: form.type,
      place: form.place.trim() || null,
      name: form.caregiver || null,
      remark: form.remark || null,
    };
    const res =
      form.editingId !== null ? await sleep.edit(form.editingId, payload) : await sleep.add(payload);
    if (!res.record) {
      setIsSaving(false);
      setError(res.error ?? 'Could not save this sleep.');
      return;
    }
    const saved: DraftEnd = { status: 'completed', recordTable: 'sleep', recordId: res.record.id };
    if (form.fromTimer) cancelTimer(saved);
    if (form.draftKey) closeTimerDraft(form.draftKey, saved);
    const sleepId = form.editingId ?? (res.record.id > 0 ? res.record.id : null);
    const diaperProblem =
      sleepId !== null
        ? await saveLinkedDiaper(
            form.diaper,
            { table: 'sleep', id: sleepId },
            { startDate: form.startDate, endDate: form.endDate, endTime: form.endTime },
            form.caregiver
          )
        : null;
    setIsSaving(false);
    if (diaperProblem) {
      // The sleep is saved: keep the form open on it, so a retry saves only the diaper.
      setForm({ ...form, editingId: sleepId, fromTimer: false });
      setError(`The sleep was saved. ${diaperProblem}`);
      return;
    }
    setForm(null);
  };

  const handleDelete = async () => {
    if (!form || form.editingId === null) return;
    if (!(await confirmDelete('sleep'))) return;
    const res = await sleep.remove(form.editingId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setForm(null);
  };

  // The Activity card's "Log an activity" header button: same as this card's own "Log a past sleep".
  const handledPast = useRef(pastRequest?.nonce ?? 0);
  useEffect(() => {
    if (!pastRequest || pastRequest.nonce === handledPast.current) return;
    handledPast.current = pastRequest.nonce;
    openPast(true, pastRequest.carry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastRequest]);

  // Activity card "Finish" on an unfinished sleep: the form, filled from the draft.
  const handledDraft = useRef(draftRequest?.nonce ?? 0);
  useEffect(() => {
    if (!draftRequest || draftRequest.nonce === handledDraft.current) return;
    handledDraft.current = draftRequest.nonce;
    const { draft } = draftRequest;
    const f = draft.fields;
    const start = new Date(draft.startedAtMs);
    const end = new Date(draft.endedAtMs ?? Date.now());
    const type = f.type === 'night' || f.type === 'nap' ? f.type : defaultType(start);
    openForm({
      editingId: null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      type,
      place: typeof f.place === 'string' ? f.place : APP_CONFIG.sleep.defaultPlace,
      caregiver: typeof f.caregiver === 'string' ? f.caregiver : recent[0]?.record.name ?? '',
      remark: typeof f.remark === 'string' ? f.remark : '',
      fromTimer: false,
      draftKey: draft.key,
      diaper: emptyLinkedDiaper(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftRequest]);

  // Records card: edit a sleep in this card's form (the edit lock was already passed there).
  useRecordEditIntent('sleep', (record) => {
    onActivate?.();
    openEdit(record);
  });

  // 'sleep-past' (+ button and Overview Sleep tile, outside Routine): the form for a sleep that already ended.
  // 'sleep' (Routine Sleep tile, Sleep chip in Routine forms, + on Routine, Asleep pill): start the timer,
  // or open "Woke up" when it is already running.
  useQuickLogIntent(['sleep', 'sleep-past'], (kind) => {
    onActivate?.();
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (kind === 'sleep-past') openPast();
    else if (running) openWokeUp();
    else startTimer();
  });

  return (
    <div
      ref={cardRef}
      className={
        embedded
          ? 'scroll-mt-24 space-y-3'
          : 'scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors'
      }
    >
      {/* Inside the Activity card, the header's "Log an activity" button does this. */}
      <div className={embedded ? 'hidden' : 'flex items-center justify-between gap-2'}>
        <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Sleep</h3>
        <button
          type="button"
          onClick={() => openPast()}
          className="min-h-9 px-3 rounded-full text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Log a past sleep
        </button>
      </div>

      {sleep.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Sleeps can't be saved yet: the sleep table is not in Supabase. Run the setup SQL once in the
          Supabase SQL Editor. The timer still works on this device.
        </div>
      )}

      {running ? (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
              <button
                type="button"
                onClick={toggleRunningType}
                aria-label={`${running.type === 'night' ? 'Night sleep' : 'Nap'}. Tap to switch to ${running.type === 'night' ? 'nap' : 'night sleep'}`}
                title="Tap to switch between nap and night sleep"
                className="min-h-8 px-1.5 -mx-0.5 rounded-lg inline-flex items-center gap-1 underline decoration-dotted underline-offset-2 cursor-pointer"
              >
                {running.type === 'night' ? 'Night sleep' : 'Nap'}
                <ArrowLeftRight className="w-3 h-3" />
              </button>
              <span>since</span>
              <button
                  type="button"
                  onClick={() => setEditingStart((v) => !v)}
                  aria-expanded={editingStart}
                  aria-label="Change the time baby fell asleep"
                  className="min-h-8 px-1.5 -mx-0.5 rounded-lg inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 underline decoration-dotted underline-offset-2 cursor-pointer"
                >
                  <span className="font-mono tabular-nums">{toTimeStr(new Date(running.startMs))}</span>
                  <Pencil className="w-3 h-3" />
                </button>
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-indigo-900 dark:text-indigo-200">
              {formatClock(now - running.startMs)}
            </div>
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
            onClick={openWokeUp}
            className="min-h-11 px-4 rounded-2xl text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            Woke up
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 grid grid-cols-2 gap-2">
            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Today</div>
              <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                {formatSleepMinutes(today.totalMin)}
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                {today.naps} {today.naps === 1 ? 'nap' : 'naps'}
              </div>
            </div>
            {noSleepSinceMs !== null ? (
              <div>
                <div className="text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">
                  No sleep logged since {noSleepSinceText(noSleepSinceMs)}
                </div>
                <button
                  type="button"
                  onClick={addMissingSleep}
                  className="mt-1 min-h-9 px-3 rounded-full text-xs font-bold border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add sleep
                </button>
              </div>
            ) : (
              <div>
                <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Awake for</div>
                <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {awakeMs !== null ? formatSleepMinutes(awakeMs / MINUTE) : 'No sleep yet'}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={startTimer}
            disabled={!profileId}
            className="min-h-[4.5rem] px-4 rounded-2xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-5 h-5" />
            Start sleep
          </button>
        </div>
      )}

      {running && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <button
            type="button"
            onClick={() => {
              setMoving((v) => !v);
              setMoveError(null);
            }}
            aria-expanded={moving}
            className="min-h-9 px-3 rounded-full text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            Moved
          </button>
          {movedFrom && (
            <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Asleep since <span className="font-mono tabular-nums">{toTimeStr(new Date(movedFrom.start))}</span>, counted
              as one sleep
            </span>
          )}
        </div>
      )}

      {running && moving && (
        <div
          role="group"
          aria-label="Moved to"
          className="px-3 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 space-y-1.5"
        >
          <div className="text-xs font-semibold text-stone-700 dark:text-stone-200">Still asleep, moved to</div>
          <div className="flex flex-wrap gap-1.5">
            {APP_CONFIG.sleep.places
              .filter((p) => p !== running.place)
              .map((p) => (
                <button key={p} type="button" disabled={isMoving} onClick={() => void moveTo(p)} className={`${chipClass(false)} disabled:opacity-50`}>
                  {p}
                </button>
              ))}
          </div>
          <div className={`text-[0.6875rem] ${moveError ? 'text-rose-700 dark:text-rose-300' : 'text-stone-500 dark:text-stone-400'}`}>
            {moveError ?? `Saves the time in ${running.place || 'this place'} and keeps timing.`}
          </div>
        </div>
      )}

      {running && editingStart && (
        <div className="px-3 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 space-y-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="sleep-running-start" className="text-xs font-semibold text-stone-700 dark:text-stone-200">
              Fell asleep at
            </label>
            <input
              id="sleep-running-start"
              type="time"
              autoFocus
              value={toTimeStr(new Date(running.startMs))}
              onChange={(e) => changeStart(e.target.value)}
              className="h-11 min-w-0 flex-1 px-3 text-sm font-mono tabular-nums bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                setEditingStart(false);
                setStartError(null);
              }}
              className="min-h-11 px-4 rounded-xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 cursor-pointer"
            >
              Done
            </button>
          </div>
          <div
            className={`text-[0.6875rem] ${startError ? 'text-rose-700 dark:text-rose-300' : 'text-stone-500 dark:text-stone-400'}`}
          >
            {startError ?? 'Changes apply at once; the timer keeps running.'}
          </div>
        </div>
      )}

      {/* Same layout as "Kind of bath" / "What to start" on the Bath and Activity sub tabs. */}
      <div>
        <div className={`${labelClass} mb-1`}>Where</div>
        <SleepPlaceChips value={running ? running.place ?? '' : nextPlace} onChange={changePanelPlace} />
      </div>

      {running && (
        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          Today so far: <span className="font-mono tabular-nums">{formatSleepMinutes(today.totalMin)}</span>
        </div>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setForm(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Sleep"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {form.editingId !== null ? 'Edit sleep' : form.fromTimer ? 'Save sleep' : form.draftKey ? 'Finish sleep' : 'Log a past sleep'}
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

            {/* From the Activity card: Sleep / Bath / Activity. */}
            {form.editingId === null && form.pickKind && (
              <ActivityLogToggle
                selected="sleep"
                onSwitch={(next) => {
                  if (isSaving) return;
                  setForm(null);
                  onSwitchKind?.(next, pastLogCarry(form));
                }}
              />
            )}
            {/* Otherwise the same toggle as the Routine log form: another kind hands the form over. */}
            {form.editingId === null && !form.fromTimer && !form.pickKind && (
              <RoutineLogToggle
                selected={['sleep']}
                onToggle={(kind) => {
                  if (kind === 'sleep') return;
                  setForm(null);
                  requestQuickLog(ROUTINE_LOG_OPENS[kind]);
                }}
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Fell asleep (date)
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setFormStart(e.target.value, form.startTime)}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setFormStart(form.startDate, e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Woke up (date)
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value, timesTouched: true, fillIn: false })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value, timesTouched: true, fillIn: false })}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-300">
              Length:{' '}
              <span className="font-bold font-mono tabular-nums">
                {formMinutes !== null ? formatSleepMinutes(formMinutes) : '–'}
              </span>
              {form.fillIn && (
                <span className="block text-amber-700 dark:text-amber-300">
                  This is the whole time with no sleep logged. Change it to when baby really slept.
                </span>
              )}
            </div>
            <StartAheadHint what="The sleep start" date={form.startDate} time={form.startTime} onStart={setFormStart} />
            <StartAheadHint
              what="The waking time"
              date={form.endDate}
              time={form.endTime}
              onStart={(endDate, endTime) => setForm({ ...form, endDate, endTime, timesTouched: true, fillIn: false })}
            />
            <SleepClashHint
              startMs={formStart}
              endMs={formEnd}
              editingId={form.editingId}
              onFix={(field, date, time) =>
                field === 'start'
                  ? setFormStart(date, time)
                  : setForm({ ...form, endDate: date, endTime: time, timesTouched: true, fillIn: false })
              }
            />

            <div>
              <div className={`${labelClass} mb-1`}>Type</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.sleep.types.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setForm({ ...form, type: t.id })}
                    aria-pressed={form.type === t.id}
                    className={chipClass(form.type === t.id)}
                  >
                    {t.label}
                  </button>
                ))}
                {/* Hint on the chip row to save a line (shorter forms, Dec 2026); full text on hover. */}
                {form.editingId === null && (
                  <span
                    className="self-center text-[0.6875rem] text-stone-500 dark:text-stone-400"
                    title={typeHint()}
                  >
                    Set by the time, tap to change
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Where</div>
              <SleepPlaceChips value={form.place} onChange={(place) => setForm({ ...form, place })} />
            </div>

            <LinkedDiaperFields
              draft={form.diaper}
              onChange={(diaper) => setForm({ ...form, diaper })}
              defaultTime={form.endTime}
              editing={form.editingId !== null ? { table: 'sleep', id: form.editingId } : null}
              noun="sleep"
            />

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
                placeholder="Remark (optional)"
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
              {form.fromTimer && form.editingId === null && (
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
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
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

/**
 * Sleep place chips (APP_CONFIG.sleep.places) plus "Other" with a typed place.
 * Used in the sleep form and on the Sleep panel (timer). Tapping the picked chip clears it.
 */
const SleepPlaceChips: React.FC<{ value: string; onChange: (place: string) => void }> = ({ value, onChange }) => {
  /** "Other" picked: the typed box shows even while it is empty. */
  const [otherOpen, setOtherOpen] = useState(false);
  const showOther = otherOpen || (!!value && !APP_CONFIG.sleep.places.includes(value));
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {APP_CONFIG.sleep.places.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={!showOther && value === p}
            onClick={() => {
              setOtherOpen(false);
              onChange(value === p ? '' : p);
            }}
            className={chipClass(!showOther && value === p)}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={showOther}
          onClick={() => {
            setOtherOpen(!showOther);
            onChange('');
          }}
          className={chipClass(showOther)}
        >
          Other
        </button>
      </div>
      {showOther && (
        <input
          type="text"
          value={value}
          autoFocus
          maxLength={APP_CONFIG.sleep.placeMaxLength}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Where did baby sleep"
          aria-label="Other sleep place"
          className={`${inputClass} mt-2`.replace('mt-1 ', '')}
        />
      )}
    </>
  );
};
