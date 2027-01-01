import { START_AHEAD_ERROR, isAhead } from '../../../utils/timeChecks';
import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import {
  clockSec,
  toggleLatchSide as storeToggleLatchSide,
  pauseLatchTimer,
  resetLatchTimer as storeResetLatchTimer,
  toggleExprSide as storeToggleExprSide,
  pauseExprTimer,
  resetExprTimer as storeResetExprTimer,
} from '../../../lib/nursingTimerStore';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkFreshnessConfig,
  MilkStashItem,
  MilkStorageLocation,
} from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import type { DraftEnd } from '../../../lib/timerDrafts';
import { bottleOfSession, canJoinBottle, sharedBottleAfterEdit } from '../../../utils/openBottle';
import { storePumpedMilk } from './storePumpedMilk';
import { bottleAfterSessionEdit } from '../../../utils/stashTake';
import { followSessionEdit, removeFeedFromRow, routineFeedFor } from '../../../lib/nursingLinks';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { parseMl } from '../../../utils/mlAmount';
import {
  formatStorageLocationLabel,
  formatSideLabel,
} from './nursingHelpers';

export interface UseNursingSessionActionsInput {
  activeMilkStashItems: MilkStashItem[];
  activeProfile: import("../../../types").ChildProfile | undefined;
  addBreastfeedingSession: (session: Omit<BreastfeedingSession, 'id' | 'profileId'>) => Promise<{
        session?: BreastfeedingSession;
        error?: string;
    }>;
  addMilkStashItem: (item: Omit<MilkStashItem, 'id' | 'profileId'>) => Promise<{
        item?: MilkStashItem;
        error?: string;
    }>;
  addRoutineRecord: (input: import("../../../types").NewRoutineRecordInput) => Promise<{
        record: import("../../../types").RoutineRecord | null;
        error?: string;
    }>;
  defaultLoggedBy: string;
  editRoutineRecord: (id: number, updates: import("../../../types").NewRoutineRecordInput) => Promise<{ error?: string }>;
  /** The session being edited as it was saved, and its feed in Routine (src/lib/nursingLinks.ts). */
  editingSession: BreastfeedingSession | null;
  editingRoutineRow: import("../../../types").RoutineRecord | null;
  editingSessionId: string | null;
  exprMethod: ExpressionMethod;
  exprQuickMl: string;
  exprQuickStorage: MilkStorageLocation;
  finishPowerPumpRef: React.RefObject<() => void>;
  formAddToStash: boolean;
  formAlsoLogRoutine: boolean;
  formComfort: BreastComfortLevel;
  formDate: string;
  formDurationMin: string;
  formLeftDurMin: string;
  formLeftVolMl: string;
  formLoggedBy: string;
  formMethod: ExpressionMethod;
  /** The person chose a bottle of its own over the open fridge bottle. */
  formNewBottle: boolean;
  formNotes: string;
  formRightDurMin: string;
  formRightVolMl: string;
  formSide: BreastSide;
  formStorage: MilkStorageLocation;
  formTime: string;
  formTimerSecState: {
        total: number;
        left?: number;
        right?: number;
        forMinutes: string;
    } | null;
  formVolumeMl: string;
  /** Opens the edit form on a saved session: a resumed timer changes that one. */
  loadSessionIntoForm: (s: BreastfeedingSession) => void;
  activeBreastfeedingSessions: BreastfeedingSession[];
  milkFreshnessConfig: MilkFreshnessConfig;
  minutesSignature: (total: number, left?: number, right?: number) => string;
  /** The fridge bottle new milk can join (utils/openBottle.ts). */
  openBottle: MilkStashItem | null;
  pendingTimerReset: BreastfeedingSessionType | null;
  removeRoutineRecord: (id: number) => Promise<{ error?: string }>;
  resetSessionForm: (refreshClock?: boolean) => void;
  sessionType: BreastfeedingSessionType;
  setEditingSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setExprQuickMl: React.Dispatch<React.SetStateAction<string>>;
  setFormAddToStash: React.Dispatch<React.SetStateAction<boolean>>;
  setFormAlsoLogRoutine: React.Dispatch<React.SetStateAction<boolean>>;
  setFormDate: React.Dispatch<React.SetStateAction<string>>;
  setFormDurationMin: React.Dispatch<React.SetStateAction<string>>;
  setFormError: React.Dispatch<React.SetStateAction<string | null>>;
  setFormLeftDurMin: React.Dispatch<React.SetStateAction<string>>;
  setFormMethod: React.Dispatch<React.SetStateAction<ExpressionMethod>>;
  setFormNotes: React.Dispatch<React.SetStateAction<string>>;
  setFormNotice: React.Dispatch<React.SetStateAction<string | null>>;
  setFormRightDurMin: React.Dispatch<React.SetStateAction<string>>;
  setFormSide: React.Dispatch<React.SetStateAction<BreastSide>>;
  setFormStorage: React.Dispatch<React.SetStateAction<MilkStorageLocation>>;
  setFormTime: React.Dispatch<React.SetStateAction<string>>;
  setFormTimerSec: (sec: {
        total: number;
        left?: number;
        right?: number;
    } | null) => void;
  setFormVolumeMl: React.Dispatch<React.SetStateAction<string>>;
  setIsLogFormExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSavingForm: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSavingTimer: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingTimerReset: React.Dispatch<React.SetStateAction<BreastfeedingSessionType | null>>;
  setSessionType: React.Dispatch<React.SetStateAction<BreastfeedingSessionType>>;
  setTimerNotice: React.Dispatch<React.SetStateAction<string | null>>;
  timerLatchAlsoLogRoutine: boolean;
  updateBreastfeedingSession: (id: string, updates: Partial<BreastfeedingSession>) => Promise<{
        error?: string;
    }>;
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{
        error?: string;
    }>;
}

/** Saving, editing and deleting nursing and pumping sessions. Moved unchanged from BreastfeedingView. */
export function useNursingSessionActions({
  activeMilkStashItems,
  activeProfile,
  addBreastfeedingSession,
  addMilkStashItem,
  addRoutineRecord,
  defaultLoggedBy,
  editRoutineRecord,
  editingRoutineRow,
  editingSession,
  editingSessionId,
  exprMethod,
  exprQuickMl,
  exprQuickStorage,
  finishPowerPumpRef,
  formAddToStash,
  formAlsoLogRoutine,
  formComfort,
  formDate,
  formDurationMin,
  formLeftDurMin,
  formLeftVolMl,
  formLoggedBy,
  formMethod,
  formNewBottle,
  formNotes,
  formRightDurMin,
  formRightVolMl,
  formSide,
  formStorage,
  formTime,
  formTimerSecState,
  formVolumeMl,
  milkFreshnessConfig,
  minutesSignature,
  openBottle,
  pendingTimerReset,
  removeRoutineRecord,
  resetSessionForm,
  sessionType,
  setEditingSessionId,
  setExprQuickMl,
  setFormAddToStash,
  setFormAlsoLogRoutine,
  setFormDate,
  setFormDurationMin,
  setFormError,
  setFormLeftDurMin,
  setFormMethod,
  setFormNotes,
  setFormNotice,
  setFormRightDurMin,
  setFormSide,
  setFormStorage,
  setFormTime,
  setFormTimerSec,
  setFormVolumeMl,
  setIsLogFormExpanded,
  setIsSavingForm,
  setIsSavingTimer,
  setPendingTimerReset,
  setSessionType,
  setTimerNotice,
  timerLatchAlsoLogRoutine,
  updateBreastfeedingSession,
  updateMilkStashItem,
  loadSessionIntoForm,
  activeBreastfeedingSessions,
}: UseNursingSessionActionsInput) {
  /** The form held a timer's session and is saved: that timer's log is complete. */
  const endPendingTimer = (recordId: string | null) => {
    const saved = { status: 'completed' as const, recordTable: 'nursing', recordId };
    if (pendingTimerReset === 'latch') resetLatchTimer(saved);
    else if (pendingTimerReset === 'expression') resetExprTimer(saved);
    setPendingTimerReset(null);
  };

  const handleSaveSessionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const durationMin = Math.max(0, Math.round(parseFloat(formDurationMin) || 0));
    const leftDurationMin = formLeftDurMin.trim() ? Math.max(0, Math.round(parseFloat(formLeftDurMin) || 0)) : undefined;
    const rightDurationMin = formRightDurMin.trim() ? Math.max(0, Math.round(parseFloat(formRightDurMin) || 0)) : undefined;
    const volumeMl = formVolumeMl.trim() ? Math.max(0, parseMl(formVolumeMl) ?? 0) : undefined;
    const leftVolumeMl = formLeftVolMl.trim() ? Math.max(0, parseMl(formLeftVolMl) ?? 0) : undefined;
    const rightVolumeMl = formRightVolMl.trim() ? Math.max(0, parseMl(formRightVolMl) ?? 0) : undefined;

    if (isAhead(formDate, formTime)) {
      setFormError(START_AHEAD_ERROR);
      return;
    }
    if (sessionType === 'latch' && durationMin <= 0) {
      setFormError('Enter a latching duration greater than 0 minutes.');
      return;
    }
    if (sessionType === 'expression' && durationMin <= 0 && (!volumeMl || volumeMl <= 0)) {
      setFormError('Enter how long you pumped (min) or how much (mL).');
      return;
    }

    const keptSec =
      formTimerSecState &&
      formTimerSecState.forMinutes ===
        minutesSignature(
          durationMin,
          sessionType === 'latch' ? leftDurationMin : undefined,
          sessionType === 'latch' ? rightDurationMin : undefined
        )
        ? formTimerSecState
        : formTimerSecState &&
            sessionType === 'expression' &&
            formTimerSecState.forMinutes.startsWith(`${durationMin}|`)
          ? formTimerSecState
          : null;

    setIsSavingForm(true);
    try {
      const payload: Omit<BreastfeedingSession, 'id' | 'profileId'> = {
        date: formDate || getCurrentDateStr(),
        time: formTime || getCurrentTimeStr(),
        sessionType,
        method: sessionType === 'expression' ? formMethod : undefined,
        side: formSide,
        durationMin,
        leftDurationMin: sessionType === 'latch' ? leftDurationMin : undefined,
        rightDurationMin: sessionType === 'latch' ? rightDurationMin : undefined,
        durationSec: keptSec?.total,
        leftDurationSec: keptSec?.left,
        rightDurationSec: keptSec?.right,
        volumeMl: sessionType === 'expression' ? volumeMl ?? 0 : undefined,
        leftVolumeMl: sessionType === 'expression' ? leftVolumeMl : undefined,
        rightVolumeMl: sessionType === 'expression' ? rightVolumeMl : undefined,
        storageLocation: sessionType === 'expression' ? formStorage : undefined,
        comfortLevel: formComfort,
        loggedBy: formLoggedBy.trim() || defaultLoggedBy,
        notes: formNotes.trim() || undefined,
      };

      if (editingSessionId) {
        const res = await updateBreastfeedingSession(editingSessionId, payload);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        // The bottle this pump made follows the correction, as long as nobody has used it.
        const bottle = bottleOfSession(editingSession, activeMilkStashItems);
        const isShared = Boolean(bottle && editingSession && bottle.initialVolumeMl !== (editingSession.volumeMl ?? 0));
        const change = 
          sessionType !== 'expression' || !bottle
            ? null
            : isShared && editingSession
              ? sharedBottleAfterEdit(bottle, editingSession, payload)
              : bottleAfterSessionEdit(bottle, payload);
        const moved = bottle && change ? await updateMilkStashItem(bottle.id, change) : null;
        // The feed logged with it in Routine follows too, or is added when that was ticked.
        let routineProblem: string | null = null;
        let addedToRoutine = false;
        if (editingRoutineRow && editingSession) {
          const follow = followSessionEdit(editingSession, payload, editingRoutineRow);
          const saved = follow ? await editRoutineRecord(editingRoutineRow.id, follow) : null;
          routineProblem = saved?.error ?? null;
        } else if (formAlsoLogRoutine) {
          const feed = routineFeedFor(payload, editingSession?.dbId, activeProfile?.id ?? null);
          const saved = feed ? await addRoutineRecord(feed) : null;
          addedToRoutine = Boolean(saved?.record);
          routineProblem = saved && !saved.record ? saved.error ?? 'Could not save the feed.' : null;
        }
        // The timer that carried on with this session is done.
        endPendingTimer(editingSessionId);
        resetSessionForm(false);
        setIsLogFormExpanded(false);
        const sessionNotice =
          !moved
            ? 'Session updated.'
            : moved.error
              ? `Session updated, but its stash bottle was not: ${moved.error}`
              : change?.status === 'used'
                ? 'Session updated and its bottle taken out of the stash.'
                : 'Session and its stash bottle updated.';
        setFormNotice(
          [
            sessionNotice,
            addedToRoutine ? 'Added to Routine.' : null,
            routineProblem ? `Routine was not updated: ${routineProblem}` : null,
          ]
            .filter(Boolean)
            .join(' ')
        );
      } else {
        const res = await addBreastfeedingSession(payload);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        const savedSession = res.session;

        // Milk that is kept goes into the open fridge bottle, or makes a bottle or bag of its own.
        let stashProblem: string | null = null;
        const joinedBottle =
          formStorage === 'fridge' &&
          !formNewBottle &&
          openBottle &&
          canJoinBottle(openBottle, [{ date: payload.date, time: payload.time, ml: volumeMl ?? 0 }], Date.now(), milkFreshnessConfig)
            ? openBottle
            : null;
        if (
          sessionType === 'expression' &&
          formAddToStash &&
          formStorage !== 'fed-fresh' &&
          (volumeMl ?? 0) > 0
        ) {
          const kept = savedSession
            ? await storePumpedMilk({
                sessions: [savedSession],
                bottle: joinedBottle,
                location: formStorage,
                method: formMethod,
                loggedBy: payload.loggedBy || defaultLoggedBy,
                notes: payload.notes,
                addMilkStashItem,
                updateMilkStashItem,
                updateBreastfeedingSession,
              })
            : {};
          stashProblem = kept.error ?? null;
        }

        // Optional feed in Routine, linked to this session
        let routineProblem: string | null = null;
        const feed = formAlsoLogRoutine ? routineFeedFor(payload, savedSession?.dbId, activeProfile?.id ?? null) : null;
        if (feed) {
          const saved = await addRoutineRecord(feed);
          if (!saved.record) routineProblem = saved.error ?? 'Could not save the feed.';
        }

        endPendingTimer(savedSession?.id ?? null);
        resetSessionForm(true);
        setIsLogFormExpanded(false);
        setFormNotice(
          routineProblem
            ? `Session logged, but not in Routine: ${routineProblem}`
            : stashProblem
              ? `Pump saved, but its milk was not added to the stash: ${stashProblem}`
              : joinedBottle && (volumeMl ?? 0) > 0 && formAddToStash
                ? `Pump saved and ${volumeMl} mL added to the fridge bottle.`
            : sessionType === 'expression' && formAddToStash && formStorage !== 'fed-fresh' && (volumeMl ?? 0) > 0
              ? `Pump saved and ${volumeMl} mL added to the ${formatStorageLocationLabel(formStorage).toLowerCase()} stash.`
              : 'Session logged.'
        );
      }
    } finally {
      setIsSavingForm(false);
    }
  };

  /** Takes the feed out of Routine after the shared confirmation; the session stays. Returns an error, or null. */
  const removeLinkedFeed = async (): Promise<string | null> => {
    const row = editingRoutineRow;
    if (!row || !editingSession) return null;
    const change = removeFeedFromRow(editingSession, row);
    const kept = `The ${editingSession.sessionType === 'latch' ? 'latch' : 'pump'} stays in Nursing${
      change === 'delete' ? '' : ', and what else is on that Routine record stays too'
    }.`;
    if (!(await confirmDelete(`feed ${(row.time ?? '').slice(0, 5)} in Routine`, kept))) return null;
    const res = change === 'delete' ? await removeRoutineRecord(row.id) : await editRoutineRecord(row.id, change);
    return res.error ?? null;
  };

  // =========================================================================
  // Timer Controls & Save Actions
  // =========================================================================
  const toggleLatchSide = (side: 'left' | 'right') => {
    setTimerNotice(null);
    storeToggleLatchSide(side, { date: getCurrentDateStr(), time: getCurrentTimeStr() });
  };

  const resetLatchTimer = (end?: DraftEnd) => {
    storeResetLatchTimer(end);
    setTimerNotice(null);
  };

  const saveLatchTimerSession = async (copyToFormOnly = false) => {
    const paused = pauseLatchTimer();
    const leftSec = clockSec(paused.latchLeft);
    const rightSec = clockSec(paused.latchRight);
    const totalSec = leftSec + rightSec;
    if (totalSec <= 0) return;

    // Minutes stay whole for totals and charts; the exact seconds are saved next to them.
    const leftMin = leftSec > 0 ? Math.max(1, Math.round(leftSec / 60)) : 0;
    const rightMin = rightSec > 0 ? Math.max(1, Math.round(rightSec / 60)) : 0;
    const totalMin = Math.max(1, Math.round(totalSec / 60));
    const side: BreastSide = leftSec > 0 && rightSec > 0 ? 'both' : leftSec > 0 ? 'left' : 'right';
    const startDate = paused.latchStartedAt?.date ?? getCurrentDateStr();
    const startTime = paused.latchStartedAt?.time ?? getCurrentTimeStr();
    const timerSec = {
      total: totalSec,
      left: leftSec > 0 ? leftSec : undefined,
      right: rightSec > 0 ? rightSec : undefined,
    };

    if (copyToFormOnly) {
      const was = activeBreastfeedingSessions.find((s) => s.id === paused.latchResumeOf);
      if (was) loadSessionIntoForm(was);
      else {
        setEditingSessionId(null);
        setFormNotice(null);
        setFormError(null);
        setSessionType('latch');
        setFormAlsoLogRoutine(timerLatchAlsoLogRoutine);
      }
      setFormDate(startDate);
      setFormTime(startTime);
      setFormSide(side);
      setFormDurationMin(String(totalMin));
      setFormLeftDurMin(leftMin > 0 ? String(leftMin) : '');
      setFormRightDurMin(rightMin > 0 ? String(rightMin) : '');
      setFormTimerSec(timerSec);
      setIsLogFormExpanded(true);
      setPendingTimerReset('latch');
      return;
    }

    const resolvedLogger = formLoggedBy.trim() || defaultLoggedBy;
    setIsSavingTimer(true);
    try {
      const res = await addBreastfeedingSession({
        date: startDate,
        time: startTime,
        sessionType: 'latch',
        side,
        durationMin: totalMin,
        leftDurationMin: leftMin > 0 ? leftMin : undefined,
        rightDurationMin: rightMin > 0 ? rightMin : undefined,
        durationSec: timerSec.total,
        leftDurationSec: timerSec.left,
        rightDurationSec: timerSec.right,
        comfortLevel: 'comfortable',
        loggedBy: resolvedLogger,
      });
      if (res.error) {
        setTimerNotice(res.error);
      } else {
        if (timerLatchAlsoLogRoutine && totalMin > 0) {
          const feed = res.session && routineFeedFor(res.session, res.session.dbId, activeProfile?.id ?? null);
          if (feed) await addRoutineRecord(feed);
        }
        resetLatchTimer({ status: 'completed', recordTable: 'nursing', recordId: res.session?.id ?? null });
        setTimerNotice(
          timerLatchAlsoLogRoutine
            ? `Saved ${totalMin}m latch session (${formatSideLabel(side)}) & logged to Routine.`
            : `Saved ${totalMin}m latch session (${formatSideLabel(side)}).`
        );
      }
    } finally {
      setIsSavingTimer(false);
    }
  };

  finishPowerPumpRef.current = () => void saveExprTimerSession(true);

  const toggleExprSide = (side: 'left' | 'right') => {
    setTimerNotice(null);
    storeToggleExprSide(side, { date: getCurrentDateStr(), time: getCurrentTimeStr() });
  };

  const resetExprTimer = (end?: DraftEnd) => {
    storeResetExprTimer(end);
    setExprQuickMl('');
    setTimerNotice(null);
  };

  const saveExprTimerSession = async (copyToFormOnly = false) => {
    const parsedMl = exprQuickMl.trim() ? Math.max(0, parseMl(exprQuickMl) ?? 0) : 0;
    const paused = pauseExprTimer();
    const totalSec = clockSec(paused.exprTotal);
    const leftSec = clockSec(paused.exprLeft);
    const rightSec = clockSec(paused.exprRight);
    if (totalSec <= 0 && parsedMl <= 0) return;
    const exprSide: BreastSide =
      leftSec > 0 && rightSec > 0 ? 'both' : leftSec > 0 ? 'left' : rightSec > 0 ? 'right' : 'both';

    const totalMin = totalSec > 0 ? Math.max(1, Math.round(totalSec / 60)) : 0;
    const startDate = paused.exprStartedAt?.date ?? getCurrentDateStr();
    const startTime = paused.exprStartedAt?.time ?? getCurrentTimeStr();
    const timerSec =
      totalSec > 0
        ? { total: totalSec, left: leftSec > 0 ? leftSec : undefined, right: rightSec > 0 ? rightSec : undefined }
        : null;

    if (copyToFormOnly) {
      const was = activeBreastfeedingSessions.find((s) => s.id === paused.exprResumeOf);
      if (was) {
        // Carried on with a saved pump: what it already says stays, apart from what the timer knows now.
        loadSessionIntoForm(was);
        if (parsedMl > 0) setFormVolumeMl(String(parsedMl));
      } else {
        setEditingSessionId(null);
        setFormNotice(null);
        setFormError(null);
        setSessionType('expression');
        setFormMethod(exprMethod);
        setFormVolumeMl(parsedMl > 0 ? String(parsedMl) : '');
        setFormStorage(exprQuickStorage);
        setFormAddToStash(exprQuickStorage !== 'fed-fresh');
        if (paused.exprWasPower) setFormNotes(APP_CONFIG.breastfeeding.powerPump.noteTag);
      }
      setFormSide(exprSide);
      setFormDate(startDate);
      setFormTime(startTime);
      setFormDurationMin(String(totalMin || 15));
      setFormTimerSec(timerSec);
      setIsLogFormExpanded(true);
      setPendingTimerReset('expression');
      return;
    }

    setIsSavingTimer(true);
    try {
      const res = await addBreastfeedingSession({
        date: startDate,
        time: startTime,
        sessionType: 'expression',
        method: exprMethod,
        side: exprSide,
        durationMin: totalMin,
        durationSec: timerSec?.total,
        leftDurationSec: timerSec?.left,
        rightDurationSec: timerSec?.right,
        volumeMl: parsedMl,
        storageLocation: exprQuickStorage,
        comfortLevel: 'comfortable',
        loggedBy: formLoggedBy.trim() || defaultLoggedBy,
        notes: paused.exprWasPower ? APP_CONFIG.breastfeeding.powerPump.noteTag : undefined,
      });
      if (res.error) {
        setTimerNotice(res.error);
      } else {
        if (exprQuickStorage !== 'fed-fresh' && parsedMl > 0) {
          if (res.session) {
            await storePumpedMilk({
              sessions: [res.session],
              bottle: null,
              location: exprQuickStorage,
              method: exprMethod,
              loggedBy: formLoggedBy.trim() || defaultLoggedBy,
              addMilkStashItem,
              updateMilkStashItem,
              updateBreastfeedingSession,
            });
          }
        }
        resetExprTimer({ status: 'completed', recordTable: 'nursing', recordId: res.session?.id ?? null });
        setTimerNotice(
          parsedMl > 0 && exprQuickStorage !== 'fed-fresh'
            ? `Saved a ${totalMin} min ${exprMethod === 'hand' ? 'hand expression' : 'pump'} (${parsedMl} mL) and added it to the ${formatStorageLocationLabel(exprQuickStorage).toLowerCase()} stash.`
            : `Saved a ${totalMin} min ${exprMethod === 'hand' ? 'hand expression' : 'pump'}${parsedMl > 0 ? ` (${parsedMl} mL)` : ''}.`
        );
      }
    } finally {
      setIsSavingTimer(false);
    }
  };

  return {
    handleSaveSessionForm,
    removeLinkedFeed,
    resetExprTimer,
    resetLatchTimer,
    saveExprTimerSession,
    saveLatchTimerSession,
    toggleExprSide,
    toggleLatchSide,
  };
}
