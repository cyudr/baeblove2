import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuickLogIntent } from '../../lib/quickLogIntent';
import { useRecordEditIntent } from '../../lib/recordEditIntent';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import {
  Beaker,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { formatProfileAge } from '../../utils/stageTimeline';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import {
  findActiveDbAlarmForCategory,
  getActiveAlarmForCategory,
  openAlarmPrompt,
  parseLocalDateTime,
  subscribeScheduledAlarms,
} from '../../utils/alarmTrigger';
import { EditAuthModal } from '../modals/EditAuthModal';
import { BreastfeedingTrendCharts } from '../charts/BreastfeedingTrendCharts';
import { NursingInsights } from '../charts/NursingInsights';
import { averageDailyEbmIntake, intervalHoursAfter, weaningStatus } from '../../utils/nursingInsights';
import { StashTrend } from './nursing/StashTrend';
import { TabHeader, TAB_TOOL_BUTTON } from '../common/TabHeader';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { DATA_KINDS } from '../../lib/dataKinds';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import {
  useNursingTimerState,
  clockSec,
  isClockRunning,
  toggleLatchSide as storeToggleLatchSide,
  pauseLatchTimer,
  resetLatchTimer as storeResetLatchTimer,
  toggleExprSide as storeToggleExprSide,
  pauseExprTimer,
  resetExprTimer as storeResetExprTimer,
  exprClockSec,
  powerPumpProgress,
} from '../../lib/nursingTimerStore';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkContainerType,
  MilkStashItem,
  MilkStashLocation,
  MilkStashMovement,
  MilkStorageLocation,
} from '../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../utils/ageCalculator';
import { useIsPendingDelete } from '../../lib/undoStore';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../../utils/nextDue';
import type { DraftEnd } from '../../lib/timerDrafts';
import { useDayFolds } from '../common/RecordDayFold';
import { formatMl, parseMl, roundMl } from '../../utils/mlAmount';
import {
  playStepChime,
  formatSessionDuration,
  parseLocalDateTimeMs,
  formatElapsedCompact,
  formatDurationRemaining,
  formatStorageLocationLabel,
  formatSideLabel,
  inferContainerType,
  buildDefaultBatchLabel,
  computeStashFreshness,
  generateDailyScheduleSlots,
  splitStamp,
  type StashFilterMode,
  type SessionFilterMode,
  type StashEvent,
  type NursingRecord,
} from './nursing/nursingHelpers';
import { NursingNightDim } from './nursing/NursingNightDim';
import { FreshnessGuideSheet } from './nursing/FreshnessGuideSheet';
import { PumpScheduleSheet } from './nursing/PumpScheduleSheet';
import { NursingTodayStrip } from './nursing/NursingTodayStrip';
import { NursingStatusCards } from './nursing/NursingStatusCards';
import { NursingLiveTimer } from './nursing/NursingLiveTimer';
import { NursingLogSheet } from './nursing/NursingLogSheet';
import { NursingRecordsCard } from './nursing/NursingRecordsCard';
import { NursingStashCard } from './nursing/NursingStashCard';

export const BreastfeedingView: React.FC = () => {
  const {
    activeProfile,
    activeBreastfeedingSessions,
    addBreastfeedingSession,
    updateBreastfeedingSession,
    deleteBreastfeedingSession,
    activeMilkStashItems,
    addMilkStashItem,
    updateMilkStashItem,
    deleteMilkStashItem,
    breastfeedingSchedule,
    updateBreastfeedingSchedule,
    milkFreshnessConfig,
    updateMilkFreshnessConfig,
    resetMilkFreshnessConfig,
    addRoutineRecord,
    routineRecords,
    activeAlarms,
    isEditUnlocked,
    unlockEditing,
  } = useApp();

  const foldedLogLimit = APP_CONFIG.ui.foldedLogPreviewCount;
  const defaultLoggedBy = APP_CONFIG.breastfeeding.defaultLoggedBy;

  // Live clock tick (1s when any timer is active, 30s otherwise for countdowns & freshness)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // =========================================================================
  // Live Session Timer State (Latching L/R + Expression Hand/Pump)
  // =========================================================================
  const [timerMode, setTimerMode] = useState<BreastfeedingSessionType>('latch');
  const liveTimerRef = useRef<HTMLDivElement | null>(null);
  // Quick log "Latch" or "Pump" from any tab: show the live timer in that mode.
  useQuickLogIntent(['latch', 'pump'], (kind) => {
    setTimerMode(kind === 'latch' ? 'latch' : 'expression');
    liveTimerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  // Latching independent Left/Right clocks (seconds)
  // Clocks live in nursingTimerStore (wall-clock based, saved on this device), so they keep
  // counting through tab switches, refreshes and a locked phone.
  const timerState = useNursingTimerState();
  const latchActiveSide: 'left' | 'right' | null = isClockRunning(timerState.latchLeft)
    ? 'left'
    : isClockRunning(timerState.latchRight)
      ? 'right'
      : null;
  const latchLeftSec = clockSec(timerState.latchLeft, nowMs);
  const latchRightSec = clockSec(timerState.latchRight, nowMs);
  const [timerLatchAlsoLogRoutine, setTimerLatchAlsoLogRoutine] = useState<boolean>(false);
  // Expression timer
  // Pump/hand timer: independent Left/Right clocks that can run together (double pumping).
  // exprSec is the wall-clock session length while either side runs.
  const powerRun = timerState.power;
  const powerProgress = powerRun ? powerPumpProgress(powerRun, nowMs) : null;
  const powerPumping =
    powerProgress !== null && !powerProgress.done && !powerProgress.paused && powerProgress.isPump;
  const exprLeftOn =
    isClockRunning(timerState.exprLeft) || (powerPumping && powerProgress?.kind !== 'right');
  const exprRightOn =
    isClockRunning(timerState.exprRight) || (powerPumping && powerProgress?.kind !== 'left');
  const [isPowerSheetOpen, setIsPowerSheetOpen] = useState<boolean>(false);
  const exprLeftSec = exprClockSec(timerState, 'left', nowMs);
  const exprRightSec = exprClockSec(timerState, 'right', nowMs);
  const exprSec = exprClockSec(timerState, 'total', nowMs);
  const exprRunning = exprLeftOn || exprRightOn || powerRun !== null;
  const [isDimMode, setIsDimMode] = useState<boolean>(false);
  const [exprMethod, setExprMethod] = useState<ExpressionMethod>(breastfeedingSchedule.preferredMethod);
  const [exprQuickMl, setExprQuickMl] = useState<string>('');
  const [exprQuickStorage, setExprQuickStorage] = useState<MilkStorageLocation>('fridge');
  const [timerNotice, setTimerNotice] = useState<string | null>(null);
  const [isSavingTimer, setIsSavingTimer] = useState<boolean>(false);
  // Timer that filled the log sheet: reset only once that sheet is saved, so closing the sheet keeps the time
  const [pendingTimerReset, setPendingTimerReset] = useState<BreastfeedingSessionType | null>(null);

  const isAnyTimerRunning = latchActiveSide !== null || exprRunning;


  useEffect(() => {
    const intervalMs = isAnyTimerRunning
      ? APP_CONFIG.breastfeeding.timerTickActiveMs
      : APP_CONFIG.breastfeeding.clockRefreshIdleMs;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, intervalMs);
    // Catch up at once when the phone is unlocked or the app comes back to the front.
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [isAnyTimerRunning]);

  // Keep the screen awake while a timer runs (released when it stops or the tab is left).
  useEffect(() => {
    if (!isAnyTimerRunning) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock
        ?.request('screen')
        .then((l) => {
          if (cancelled) void l.release().catch(() => undefined);
          else lock = l;
        })
        .catch(() => undefined);
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [isAnyTimerRunning]);

  // Power pump: chime when a step changes, and close the run when the last step ends.
  const powerStepKey = powerProgress ? (powerProgress.done ? 'done' : String(powerProgress.stepIndex)) : null;
  const lastPowerStepKeyRef = useRef<string | null>(powerStepKey);
  const finishPowerPumpRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    const prev = lastPowerStepKeyRef.current;
    lastPowerStepKeyRef.current = powerStepKey;
    const soft = breastfeedingSchedule.powerPumpSoftChime === true;
    if (powerStepKey === 'done') {
      // Also runs on mount, when the last step ended while another tab was open.
      setTimerMode('expression');
      if (prev !== null && prev !== 'done') playStepChime(soft);
      // Straight to the log sheet so the volume is entered and saved in one step.
      finishPowerPumpRef.current();
      return;
    }
    if (powerStepKey === null || prev === powerStepKey) return;
    if (prev !== null) {
      playStepChime(soft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [powerStepKey]);

  useEffect(() => {
    if (!isAnyTimerRunning) setIsDimMode(false);
  }, [isAnyTimerRunning]);

  // =========================================================================
  // Header Telemetry: Next Expression, Last Expression, Last Latch
  // =========================================================================
  const latestExpression = useMemo(
    () => activeBreastfeedingSessions.find((s) => s.sessionType === 'expression') ?? null,
    [activeBreastfeedingSessions]
  );

  const latestLatch = useMemo(
    () => activeBreastfeedingSessions.find((s) => s.sessionType === 'latch') ?? null,
    [activeBreastfeedingSessions]
  );

  // Gap to the next expression: the night interval applies after one that starts in the night window.
  const effectiveIntervalHours = intervalHoursAfter(
    breastfeedingSchedule.intervalHours,
    breastfeedingSchedule,
    latestExpression?.time ?? getCurrentTimeStr()
  );
  // Weaning lowers the sessions target step by step.
  const effectiveSessionsTarget = breastfeedingSchedule.weaning
    ? weaningStatus(breastfeedingSchedule.weaning).targetSessions
    : breastfeedingSchedule.dailySessionsTarget;

  const nextExpressionStatus = useMemo(() => {
    const intervalMs = Math.max(0.5, effectiveIntervalHours) * 3_600_000;
    if (!latestExpression) {
      const todayStr = getCurrentDateStr();
      const firstDt = parseLocalDateTime(todayStr, breastfeedingSchedule.firstSessionTime);
      return {
        hasLast: false,
        nextTimeLabel: breastfeedingSchedule.firstSessionTime,
        nextDayLabel: null as string | null,
        nextDate: firstDt,
        isDue: false,
        staleLabel: null as string | null,
        countdownLabel: `Every ${breastfeedingSchedule.intervalHours}h`,
        lastElapsedLabel: null as string | null,
      };
    }
    const lastMs = parseLocalDateTimeMs(latestExpression.date, latestExpression.time);
    if (lastMs === null) {
      return {
        hasLast: true,
        nextTimeLabel: '—',
        nextDayLabel: null as string | null,
        nextDate: null as Date | null,
        isDue: false,
        staleLabel: null as string | null,
        countdownLabel: `Every ${breastfeedingSchedule.intervalHours}h`,
        lastElapsedLabel: null as string | null,
      };
    }
    const nextMs = lastMs + intervalMs;
    const nextDt = new Date(nextMs);
    const nextHHMM = `${String(nextDt.getHours()).padStart(2, '0')}:${String(nextDt.getMinutes()).padStart(2, '0')}`;
    const todayStr = getCurrentDateStr();
    const nextDateStr = `${nextDt.getFullYear()}-${String(nextDt.getMonth() + 1).padStart(2, '0')}-${String(nextDt.getDate()).padStart(2, '0')}`;
    const tomorrowDt = new Date();
    tomorrowDt.setDate(tomorrowDt.getDate() + 1);
    const tomorrowStr = `${tomorrowDt.getFullYear()}-${String(tomorrowDt.getMonth() + 1).padStart(2, '0')}-${String(tomorrowDt.getDate()).padStart(2, '0')}`;
    // "Tomorrow" is spelled out (no "Tmr"); it renders smaller than the time so it still fits.
    const nextDayLabel = nextDateStr === tomorrowStr ? 'Tomorrow' : null;
    const nextTimeLabel =
      nextDateStr === todayStr || nextDayLabel
        ? nextHHMM
        : `${formatDateWords(nextDateStr)} ${nextHHMM}`;

    const diffMs = nextMs - nowMs;
    // Logging paused for a while: say when the last one was instead of an old time marked due.
    if (isNextDueStale(nextMs, nowMs)) {
      return {
        hasLast: true,
        nextTimeLabel: '—',
        nextDayLabel: null as string | null,
        nextDate: null as Date | null,
        isDue: false,
        staleLabel: nothingSinceLabel(
          breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump',
          latestExpression.date,
          latestExpression.time
        ),
        countdownLabel: '',
        lastElapsedLabel: formatElapsedCompact(nowMs - lastMs),
      };
    }
    const isDue = diffMs <= 0;
    const countdownLabel = isDue
      ? `Due ${formatDurationRemaining(diffMs)} ago`
      : `in ${formatDurationRemaining(diffMs)}`;

    return {
      hasLast: true,
      nextTimeLabel,
      nextDayLabel,
      nextDate: nextDt,
      isDue,
      staleLabel: null as string | null,
      countdownLabel,
      lastElapsedLabel: formatElapsedCompact(nowMs - lastMs),
    };
  }, [latestExpression, breastfeedingSchedule, nowMs]);

  const [localExpressionAlarmTime, setLocalExpressionAlarmTime] = useState<string | null>(
    () => getActiveAlarmForCategory('expression')?.timeLabel ?? null
  );
  useEffect(() => {
    return subscribeScheduledAlarms(() => {
      setLocalExpressionAlarmTime(getActiveAlarmForCategory('expression')?.timeLabel ?? null);
    });
  }, []);
  const dbExpressionAlarm = useMemo(
    () => findActiveDbAlarmForCategory(activeAlarms, 'expression'),
    [activeAlarms]
  );
  const activeExpressionAlarmTime = dbExpressionAlarm?.alarm_time ?? localExpressionAlarmTime;

  const handleAddNextExpressionAlarm = () => {
    if (!nextExpressionStatus.nextDate) return;
    const babyLabel = activeProfile?.name ? ` — ${activeProfile.name}` : '';
    const methodLabel = breastfeedingSchedule.preferredMethod === 'hand' ? 'Hand expression' : 'Pump';
    openAlarmPrompt({
      category: 'expression',
      title: `Next pump${babyLabel}`,
      targetDate: nextExpressionStatus.nextDate,
      notes: `${methodLabel} schedule (every ${breastfeedingSchedule.intervalHours}h)`,
    });
  };

  const lastLatchInfo = useMemo(() => {
    if (!latestLatch) return null;
    const lastMs = parseLocalDateTimeMs(latestLatch.date, latestLatch.time);
    let nextSide = 'Alternate';
    if (latestLatch.side === 'left') nextSide = 'Right';
    else if (latestLatch.side === 'right') nextSide = 'Left';
    else if (
      latestLatch.leftDurationMin !== undefined &&
      latestLatch.rightDurationMin !== undefined &&
      latestLatch.leftDurationMin !== latestLatch.rightDurationMin
    ) {
      nextSide = latestLatch.leftDurationMin < latestLatch.rightDurationMin ? 'Left' : 'Right';
    }
    const todayStr = getCurrentDateStr();
    return {
      timeLabel:
        latestLatch.date === todayStr
          ? latestLatch.time
          : `${formatRecentDate(latestLatch.date)} ${latestLatch.time}`,
      durationLabel: formatSessionDuration(latestLatch.durationMin, latestLatch.durationSec),
      sideLabel: formatSideLabel(latestLatch.side),
      nextSide,
      elapsedLabel: lastMs !== null ? formatElapsedCompact(nowMs - lastMs) : null,
    };
  }, [latestLatch, nowMs]);

  // Status card leads with latch when latches outnumber expressions recently (mostly-latching mums).
  const latchLedHero = useMemo(() => {
    const cutoffMs = Date.now() - APP_CONFIG.breastfeeding.heroLookbackDays * 86_400_000;
    let latch = 0;
    let expr = 0;
    for (const s of activeBreastfeedingSessions) {
      const ms = parseLocalDateTimeMs(s.date, s.time);
      if (ms === null || ms < cutoffMs) continue;
      if (s.sessionType === 'latch') latch += 1;
      else expr += 1;
    }
    return latch > expr;
  }, [activeBreastfeedingSessions]);

  // =========================================================================
  // Foldable Log / Edit Breastfeeding Session Form State
  // =========================================================================
  const [isLogFormExpanded, setIsLogFormExpanded] = useState<boolean>(false);
  const { resetAutoFoldTimer: resetNursingAutoFold } = useAutoFoldTimer(
    isLogFormExpanded,
    () => setIsLogFormExpanded(false)
  );
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionType, setSessionType] = useState<BreastfeedingSessionType>('expression');
  const [formDate, setFormDate] = useState<string>(getCurrentDateStr);
  const [formTime, setFormTime] = useState<string>(getCurrentTimeStr);
  const [formLoggedBy, setFormLoggedBy] = useState<string>(defaultLoggedBy);
  const [formMethod, setFormMethod] = useState<ExpressionMethod>(breastfeedingSchedule.preferredMethod);
  const [formSide, setFormSide] = useState<BreastSide>('both');
  const [formDurationMin, setFormDurationMin] = useState<string>('15');
  // Exact seconds from the live timer (or the session being edited). Kept only while the minute
  // fields still show the values they came with; typing new minutes drops them.
  const [formTimerSecState, setFormTimerSecState] = useState<{
    total: number;
    left?: number;
    right?: number;
    forMinutes: string;
  } | null>(null);
  const minutesSignature = (total: number, left?: number, right?: number) =>
    `${total}|${left ?? ''}|${right ?? ''}`;
  const setFormTimerSec = (sec: { total: number; left?: number; right?: number } | null) => {
    if (!sec || sec.total <= 0) {
      setFormTimerSecState(null);
      return;
    }
    const toMin = (s?: number) => (s && s > 0 ? Math.max(1, Math.round(s / 60)) : undefined);
    setFormTimerSecState({
      ...sec,
      forMinutes: minutesSignature(toMin(sec.total) ?? 0, toMin(sec.left), toMin(sec.right)),
    });
  };
  const [formLeftDurMin, setFormLeftDurMin] = useState<string>('');
  const [formRightDurMin, setFormRightDurMin] = useState<string>('');
  const [formVolumeMl, setFormVolumeMl] = useState<string>('');
  const [formLeftVolMl, setFormLeftVolMl] = useState<string>('');
  const [formRightVolMl, setFormRightVolMl] = useState<string>('');
  const [formStorage, setFormStorage] = useState<MilkStorageLocation>('fridge');
  const [formAddToStash, setFormAddToStash] = useState<boolean>(true);
  const [formAlsoLogRoutine, setFormAlsoLogRoutine] = useState<boolean>(false);
  const [formComfort, setFormComfort] = useState<BreastComfortLevel>('comfortable');
  const [formNotes, setFormNotes] = useState<string>('');
  // Comfort and Remark fold under "More" unless they already hold something.
  const [isSheetMoreOpen, setIsSheetMoreOpen] = useState<boolean>(false);
  const showSheetMore = isSheetMoreOpen || formComfort !== 'comfortable' || formNotes.trim() !== '';
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState<boolean>(false);

  const resetSessionForm = (refreshClock = true) => {
    setEditingSessionId(null);
    if (refreshClock) {
      setFormDate(getCurrentDateStr());
      setFormTime(getCurrentTimeStr());
    }
    setFormDurationMin('15');
    setFormTimerSecState(null);
    setFormLeftDurMin('');
    setFormRightDurMin('');
    setFormVolumeMl('');
    setFormLeftVolMl('');
    setFormRightVolMl('');
    setFormStorage('fridge');
    setFormAddToStash(true);
    setFormAlsoLogRoutine(false);
    setFormComfort('comfortable');
    setFormNotes('');
    setIsSheetMoreOpen(false);
    setFormError(null);
  };

  // Auto-sum Left + Right volume when entered
  const handleLeftVolChange = (val: string) => {
    setFormLeftVolMl(val);
    const l = parseFloat(val);
    const r = parseFloat(formRightVolMl);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormVolumeMl(sum > 0 ? formatMl(sum) : '');
    }
  };

  const handleRightVolChange = (val: string) => {
    setFormRightVolMl(val);
    const l = parseFloat(formLeftVolMl);
    const r = parseFloat(val);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormVolumeMl(sum > 0 ? formatMl(sum) : '');
    }
  };

  const handleLeftDurChange = (val: string) => {
    setFormLeftDurMin(val);
    const l = parseFloat(val);
    const r = parseFloat(formRightDurMin);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormDurationMin(sum > 0 ? String(Math.round(sum)) : '');
    }
  };

  const handleRightDurChange = (val: string) => {
    setFormRightDurMin(val);
    const l = parseFloat(formLeftDurMin);
    const r = parseFloat(val);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormDurationMin(sum > 0 ? String(Math.round(sum)) : '');
    }
  };

  // =========================================================================
  // Auth Modal (bae_Key) for Editing Sessions or Stash Items
  // =========================================================================
  const [pendingAuthAction, setPendingAuthAction] = useState<(() => void) | null>(null);

  const runWithEditAuth = (action: () => void) => {
    if (isEditUnlocked) {
      action();
    } else {
      setPendingAuthAction(() => action);
    }
  };

  const loadSessionIntoForm = (s: BreastfeedingSession) => {
    setPendingTimerReset(null);
    setEditingSessionId(s.id);
    setSessionType(s.sessionType);
    setFormDate(s.date);
    setFormTime(s.time);
    setFormLoggedBy(s.loggedBy || defaultLoggedBy);
    setFormMethod(s.method || breastfeedingSchedule.preferredMethod);
    setFormSide(s.side);
    setFormDurationMin(String(s.durationMin));
    setFormTimerSecState(
      s.durationSec
        ? {
            total: s.durationSec,
            left: s.leftDurationSec,
            right: s.rightDurationSec,
            forMinutes: minutesSignature(s.durationMin, s.leftDurationMin, s.rightDurationMin),
          }
        : null
    );
    setFormLeftDurMin(s.leftDurationMin !== undefined ? String(s.leftDurationMin) : '');
    setFormRightDurMin(s.rightDurationMin !== undefined ? String(s.rightDurationMin) : '');
    setFormVolumeMl(s.volumeMl !== undefined ? String(s.volumeMl) : '');
    setFormLeftVolMl(s.leftVolumeMl !== undefined ? String(s.leftVolumeMl) : '');
    setFormRightVolMl(s.rightVolumeMl !== undefined ? String(s.rightVolumeMl) : '');
    setFormStorage(s.storageLocation || 'fridge');
    setFormAddToStash(false);
    setFormAlsoLogRoutine(false);
    setFormComfort(s.comfortLevel || 'comfortable');
    setFormNotes(s.notes || '');
    setFormError(null);
    setIsLogFormExpanded(true);
  };

  // Settings History: edit a session in this tab's log sheet (the edit lock was passed there).
  useRecordEditIntent('nursing', (session) => loadSessionIntoForm(session));

  const handleRetrieveLastSession = () => {
    const latest = activeBreastfeedingSessions[0];
    if (!latest) return;
    setPendingTimerReset(null);
    setEditingSessionId(null);
    setSessionType(latest.sessionType);
    setFormDate(getCurrentDateStr());
    setFormTime(getCurrentTimeStr());
    setFormLoggedBy(latest.loggedBy || defaultLoggedBy);
    setFormMethod(latest.method || breastfeedingSchedule.preferredMethod);
    setFormSide(latest.side);
    setFormDurationMin(String(latest.durationMin));
    setFormTimerSecState(null);
    setFormLeftDurMin(latest.leftDurationMin !== undefined ? String(latest.leftDurationMin) : '');
    setFormRightDurMin(latest.rightDurationMin !== undefined ? String(latest.rightDurationMin) : '');
    setFormVolumeMl(latest.volumeMl !== undefined ? String(latest.volumeMl) : '');
    setFormLeftVolMl(latest.leftVolumeMl !== undefined ? String(latest.leftVolumeMl) : '');
    setFormRightVolMl(latest.rightVolumeMl !== undefined ? String(latest.rightVolumeMl) : '');
    setFormStorage(latest.storageLocation || 'fridge');
    setFormAddToStash((latest.storageLocation || 'fridge') !== 'fed-fresh');
    setFormComfort(latest.comfortLevel || 'comfortable');
    setFormNotes(latest.notes || '');
    setFormNotice('Filled in from your last session, with the time set to now.');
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
        resetSessionForm(false);
        setIsLogFormExpanded(false);
        setFormNotice('Session updated.');
      } else {
        const res = await addBreastfeedingSession(payload);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        const savedSession = res.session;

        // Auto-add to Milk Storage Inventory when storing expressed milk
        if (
          sessionType === 'expression' &&
          formAddToStash &&
          formStorage !== 'fed-fresh' &&
          (volumeMl ?? 0) > 0
        ) {
          const autoContainerType: MilkContainerType =
            formStorage === 'freezer' || formStorage === 'deep-freezer' ? 'storage-bag' : 'bottle';
          const stashRes = await addMilkStashItem({
            expressedDate: payload.date,
            expressedTime: payload.time,
            initialVolumeMl: volumeMl ?? 0,
            remainingVolumeMl: volumeMl ?? 0,
            containerCount: 1,
            containerType: autoContainerType,
            containerLabel: buildDefaultBatchLabel(autoContainerType, payload.date, payload.time),
            location: formStorage,
            status: 'available',
            sourceSessionId: savedSession?.id,
            sourceMethod: formMethod,
            loggedBy: payload.loggedBy || defaultLoggedBy,
            notes: payload.notes,
          });
          if (!stashRes.error && stashRes.item && savedSession) {
            await updateBreastfeedingSession(savedSession.id, { stashItemId: stashRes.item.id });
          }
        }

        // Optional sync to Routine table
        if (formAlsoLogRoutine) {
          if (sessionType === 'expression' && formStorage === 'fed-fresh' && (volumeMl ?? 0) > 0) {
            await addRoutineRecord({
              profile_id: activeProfile?.id ?? null,
              date: payload.date,
              time: payload.time,
              emb_mL: volumeMl ?? 0,
              feeding_method: 'bottle',
              name: payload.loggedBy ?? null,
              remark: payload.notes ? `Fresh EBM · ${payload.notes}` : 'Fresh EBM',
            });
          } else if (sessionType === 'latch' && durationMin > 0) {
            await addRoutineRecord({
              profile_id: activeProfile?.id ?? null,
              date: payload.date,
              time: payload.time,
              feed_duration_min: durationMin,
              feeding_method: 'latch',
              name: payload.loggedBy ?? null,
              remark: payload.notes
                ? `Latch (${formatSideLabel(formSide)}) · ${payload.notes}`
                : `Latch (${formatSideLabel(formSide)})`,
            });
          }
        }

        const savedDraft = { status: 'completed' as const, recordTable: 'nursing', recordId: savedSession?.id ?? null };
        if (pendingTimerReset === 'latch') resetLatchTimer(savedDraft);
        else if (pendingTimerReset === 'expression') resetExprTimer(savedDraft);
        setPendingTimerReset(null);
        resetSessionForm(true);
        setIsLogFormExpanded(false);
        setFormNotice(
          sessionType === 'expression' && formAddToStash && formStorage !== 'fed-fresh' && (volumeMl ?? 0) > 0
            ? `Pump saved and ${volumeMl} mL added to the ${formatStorageLocationLabel(formStorage).toLowerCase()} stash.`
            : 'Session logged.'
        );
      }
    } finally {
      setIsSavingForm(false);
    }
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
      setEditingSessionId(null);
      setFormNotice(null);
      setFormError(null);
      setSessionType('latch');
      setFormDate(startDate);
      setFormTime(startTime);
      setFormSide(side);
      setFormDurationMin(String(totalMin));
      setFormLeftDurMin(leftMin > 0 ? String(leftMin) : '');
      setFormRightDurMin(rightMin > 0 ? String(rightMin) : '');
      setFormAlsoLogRoutine(timerLatchAlsoLogRoutine);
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
          await addRoutineRecord({
            profile_id: activeProfile?.id ?? null,
            date: startDate,
            time: startTime,
            feed_duration_min: totalMin,
            feeding_method: 'latch',
            name: resolvedLogger,
            remark: `Latch (${formatSideLabel(side)})`,
          });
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
      setEditingSessionId(null);
      setFormNotice(null);
      setFormError(null);
      setSessionType('expression');
      setFormMethod(exprMethod);
      setFormSide(exprSide);
      setFormDate(startDate);
      setFormTime(startTime);
      setFormDurationMin(String(totalMin || 15));
      setFormVolumeMl(parsedMl > 0 ? String(parsedMl) : '');
      setFormStorage(exprQuickStorage);
      setFormAddToStash(exprQuickStorage !== 'fed-fresh');
      if (paused.exprWasPower) setFormNotes(APP_CONFIG.breastfeeding.powerPump.noteTag);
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
          const autoContainerType: MilkContainerType =
            exprQuickStorage === 'freezer' || exprQuickStorage === 'deep-freezer'
              ? 'storage-bag'
              : 'bottle';
          const stashRes = await addMilkStashItem({
            expressedDate: startDate,
            expressedTime: startTime,
            initialVolumeMl: parsedMl,
            remainingVolumeMl: parsedMl,
            containerCount: 1,
            containerType: autoContainerType,
            containerLabel: buildDefaultBatchLabel(autoContainerType, startDate, startTime),
            location: exprQuickStorage,
            status: 'available',
            sourceSessionId: res.session?.id,
            sourceMethod: exprMethod,
            loggedBy: formLoggedBy.trim() || defaultLoggedBy,
          });
          if (!stashRes.error && stashRes.item && res.session) {
            await updateBreastfeedingSession(res.session.id, { stashItemId: stashRes.item.id });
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

  // =========================================================================
  // Breastmilk Storage & Inventory State & Derived Analytics
  // =========================================================================
  const [stashFilter, setStashFilter] = useState<StashFilterMode>('available');
  const [isStashTableExpanded, setIsStashTableExpanded] = useState<boolean>(false);
  const [isStashFormOpen, setIsStashFormOpen] = useState<boolean>(false);
  const [editingStashId, setEditingStashId] = useState<string | null>(null);
  const [editingStashOriginalLocation, setEditingStashOriginalLocation] =
    useState<MilkStashLocation | null>(null);
  const [stashDate, setStashDate] = useState<string>(getCurrentDateStr);
  const [stashTime, setStashTime] = useState<string>(getCurrentTimeStr);
  const [stashVolumeMl, setStashVolumeMl] = useState<string>('120');
  const [stashContainerCount, setStashContainerCount] = useState<string>('1');
  const [stashContainerType, setStashContainerType] = useState<MilkContainerType>('bottle');
  const [stashContainerLabel, setStashContainerLabel] = useState<string>(() =>
    buildDefaultBatchLabel('bottle', getCurrentDateStr(), getCurrentTimeStr())
  );
  const [isStashLabelOverridden, setIsStashLabelOverridden] = useState<boolean>(false);
  const [stashLocation, setStashLocation] = useState<MilkStashLocation>('fridge');
  const [stashMoveDate, setStashMoveDate] = useState<string>(getCurrentDateStr);
  const [stashMoveTime, setStashMoveTime] = useState<string>(getCurrentTimeStr);
  const [stashMethod, setStashMethod] = useState<ExpressionMethod>('pump');
  const [stashLoggedBy, setStashLoggedBy] = useState<string>(defaultLoggedBy);
  const [stashNotes, setStashNotes] = useState<string>('');
  const [stashFormError, setStashFormError] = useState<string | null>(null);
  const [isSavingStash, setIsSavingStash] = useState<boolean>(false);

  // Inline Use / Deduct & Move controls per stash row
  const [usingStashId, setUsingStashId] = useState<string | null>(null);
  const [useAmountMl, setUseAmountMl] = useState<string>('');
  const [useDate, setUseDate] = useState<string>(getCurrentDateStr);
  const [useTime, setUseTime] = useState<string>(getCurrentTimeStr);
  const [useLoggedBy, setUseLoggedBy] = useState<string>(defaultLoggedBy);
  const [useAlsoLogRoutine, setUseAlsoLogRoutine] = useState<boolean>(true);
  const [movingStashId, setMovingStashId] = useState<string | null>(null);
  const [moveDate, setMoveDate] = useState<string>(getCurrentDateStr);
  const [moveTime, setMoveTime] = useState<string>(getCurrentTimeStr);
  const [moveLoggedBy, setMoveLoggedBy] = useState<string>(defaultLoggedBy);
  // Select mode: tick several bags and apply one action to all (StashBatchBar).
  const [isStashSelectMode, setIsStashSelectMode] = useState<boolean>(false);
  const [selectedStashIds, setSelectedStashIds] = useState<Set<string>>(() => new Set());
  const [hiddenStashIds, setHiddenStashIds] = useState<Set<string>>(() => new Set());

  const editingStashItem = useMemo(
    () => (editingStashId ? activeMilkStashItems.find((i) => i.id === editingStashId) ?? null : null),
    [editingStashId, activeMilkStashItems]
  );

  // Keep batch label auto-synced to type_time unless manually overridden
  const syncAutoBatchLabel = (
    nextType: MilkContainerType,
    nextDate: string,
    nextTime: string,
    overridden = isStashLabelOverridden
  ) => {
    if (!overridden) {
      setStashContainerLabel(buildDefaultBatchLabel(nextType, nextDate, nextTime));
    }
  };

  const enrichedStash = useMemo(() => {
    return activeMilkStashItems.map((item) => ({
      item,
      freshness: computeStashFreshness(item, nowMs, milkFreshnessConfig),
    }));
  }, [activeMilkStashItems, nowMs, milkFreshnessConfig]);

  const activeStashEntries = useMemo(
    () =>
      enrichedStash
        .filter(({ item }) => item.status === 'available' || item.status === 'thawing')
        .sort((a, b) => a.freshness.expiresAtMs - b.freshness.expiresAtMs), // FIFO by earliest expiry!
    [enrichedStash]
  );

  const historyStashEntries = useMemo(
    () =>
      enrichedStash
        .filter(({ item }) => item.status === 'used' || item.status === 'discarded')
        .sort((a, b) =>
          (b.item.usedAt ?? `${b.item.expressedDate}T${b.item.expressedTime}`).localeCompare(
            a.item.usedAt ?? `${a.item.expressedDate}T${a.item.expressedTime}`
          )
        ),
    [enrichedStash]
  );

  const stashTotals = useMemo(() => {
    const byLoc: Record<MilkStashLocation, { ml: number; count: number; thawingCount: number }> = {
      room: { ml: 0, count: 0, thawingCount: 0 },
      fridge: { ml: 0, count: 0, thawingCount: 0 },
      freezer: { ml: 0, count: 0, thawingCount: 0 },
      'deep-freezer': { ml: 0, count: 0, thawingCount: 0 },
    };
    let totalMl = 0;
    let totalContainers = 0;
    let useSoonCount = 0;
    let expiredCount = 0;

    for (const { item, freshness } of activeStashEntries) {
      const vol = Math.max(0, item.remainingVolumeMl);
      const cnt = Math.max(1, item.containerCount ?? 1);
      byLoc[item.location].ml = roundMl(byLoc[item.location].ml + vol);
      byLoc[item.location].count += cnt;
      if (item.status === 'thawing' || freshness.isThawed) {
        byLoc[item.location].thawingCount += 1;
      }
      if (freshness.state === 'expired') {
        expiredCount += 1;
      } else {
        totalMl = roundMl(totalMl + vol);
        totalContainers += cnt;
        if (freshness.state === 'use-soon') {
          useSoonCount += 1;
        }
      }
    }

    return { byLoc, totalMl, totalContainers, useSoonCount, expiredCount };
  }, [activeStashEntries]);

  const filteredStashEntries = useMemo(() => {
    if (stashFilter === 'history') return historyStashEntries;
    // Bags waiting in a batch action's undo window are hidden.
    const activeShown =
      hiddenStashIds.size > 0
        ? activeStashEntries.filter(({ item }) => !hiddenStashIds.has(item.id))
        : activeStashEntries;
    if (stashFilter === 'available') return activeShown;
    if (stashFilter === 'use-soon') {
      return activeShown.filter(
        ({ freshness }) => freshness.state === 'use-soon' || freshness.state === 'expired'
      );
    }
    return activeShown.filter(({ item }) => item.location === stashFilter);
  }, [stashFilter, activeStashEntries, historyStashEntries, hiddenStashIds]);

  const canSelectStash = stashFilter !== 'history';
  const selectedStashItems = useMemo(
    () =>
      canSelectStash
        ? filteredStashEntries.filter(({ item }) => selectedStashIds.has(item.id)).map(({ item }) => item)
        : [],
    [canSelectStash, filteredStashEntries, selectedStashIds]
  );
  const toggleStashSelected = (id: string) =>
    setSelectedStashIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const exitStashSelectMode = () => {
    setIsStashSelectMode(false);
    setSelectedStashIds(new Set());
  };

  const resetStashForm = () => {
    const today = getCurrentDateStr();
    const nowT = getCurrentTimeStr();
    const defaultType: MilkContainerType = 'bottle';
    setEditingStashId(null);
    setEditingStashOriginalLocation(null);
    setStashDate(today);
    setStashTime(nowT);
    setStashVolumeMl('120');
    setStashContainerCount('1');
    setStashContainerType(defaultType);
    setStashContainerLabel(buildDefaultBatchLabel(defaultType, today, nowT));
    setIsStashLabelOverridden(false);
    setStashLocation('fridge');
    setStashMoveDate(today);
    setStashMoveTime(nowT);
    setStashMethod('pump');
    setStashLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
    setStashNotes('');
    setStashFormError(null);
  };

  const openEditStash = (item: MilkStashItem) => {
    const inferredType = inferContainerType(item);
    const autoLabel = buildDefaultBatchLabel(inferredType, item.expressedDate, item.expressedTime);
    const existingLabel = item.containerLabel?.trim() || autoLabel;
    setEditingStashId(item.id);
    setEditingStashOriginalLocation(item.location);
    setStashDate(item.expressedDate);
    setStashTime(item.expressedTime);
    setStashVolumeMl(String(item.remainingVolumeMl));
    setStashContainerCount(String(item.containerCount ?? 1));
    setStashContainerType(inferredType);
    setStashContainerLabel(existingLabel);
    setIsStashLabelOverridden(existingLabel !== autoLabel);
    setStashLocation(item.location);
    setStashMoveDate(getCurrentDateStr());
    setStashMoveTime(getCurrentTimeStr());
    setStashMethod(item.sourceMethod || 'pump');
    setStashLoggedBy(item.loggedBy || defaultLoggedBy);
    setStashNotes(item.notes || '');
    setStashFormError(null);
    setIsStashFormOpen(true);
  };

  const handleSaveStashBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setStashFormError(null);
    const vol = parseMl(stashVolumeMl) ?? 0;
    const cnt = Math.max(1, Math.round(parseFloat(stashContainerCount) || 1));
    if (vol <= 0) {
      setStashFormError('Enter a volume greater than 0 mL.');
      return;
    }

    const safeDate = stashDate || getCurrentDateStr();
    const safeTime = stashTime || getCurrentTimeStr();
    const resolvedLabel =
      stashContainerLabel.trim() || buildDefaultBatchLabel(stashContainerType, safeDate, safeTime);
    const resolvedLogger = stashLoggedBy.trim() || defaultLoggedBy;

    setIsSavingStash(true);
    try {
      if (editingStashId) {
        const updates: Partial<Omit<MilkStashItem, 'id' | 'profileId'>> = {
          expressedDate: safeDate,
          expressedTime: safeTime,
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerType: stashContainerType,
          containerLabel: resolvedLabel,
          location: stashLocation,
          sourceMethod: stashMethod,
          loggedBy: resolvedLogger,
          notes: stashNotes.trim() || undefined,
        };

        // If location changed during edit, append a movement record with user-editable timestamp
        if (editingStashOriginalLocation && editingStashOriginalLocation !== stashLocation) {
          const movedAt = `${stashMoveDate || getCurrentDateStr()}T${stashMoveTime || getCurrentTimeStr()}`;
          const movingFromFrozenToNonFrozen =
            (editingStashOriginalLocation === 'freezer' ||
              editingStashOriginalLocation === 'deep-freezer') &&
            (stashLocation === 'fridge' || stashLocation === 'room');
          const newMovement: MilkStashMovement = {
            id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            fromLocation: editingStashOriginalLocation,
            toLocation: stashLocation,
            movedAt,
            loggedBy: resolvedLogger,
          };
          updates.movementHistory = [...(editingStashItem?.movementHistory ?? []), newMovement];
          updates.lastMovedAt = movedAt;
          if (movingFromFrozenToNonFrozen) {
            updates.status = 'thawing';
            updates.thawedAt = movedAt;
          } else if (editingStashItem?.status === 'thawing') {
            updates.status = 'available';
          }
        }

        const res = await updateMilkStashItem(editingStashId, updates);
        if (res.error) {
          setStashFormError(res.error);
          return;
        }
      } else {
        const res = await addMilkStashItem({
          expressedDate: safeDate,
          expressedTime: safeTime,
          initialVolumeMl: vol,
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerType: stashContainerType,
          containerLabel: resolvedLabel,
          location: stashLocation,
          status: 'available',
          sourceMethod: stashMethod,
          loggedBy: resolvedLogger,
          notes: stashNotes.trim() || undefined,
        });
        if (res.error) {
          setStashFormError(res.error);
          return;
        }
      }
      resetStashForm();
      setIsStashFormOpen(false);
    } finally {
      setIsSavingStash(false);
    }
  };

  const handleConfirmUseStash = async (item: MilkStashItem) => {
    const deductMl = Math.min(
      item.remainingVolumeMl,
      Math.max(0.1, parseMl(useAmountMl) ?? item.remainingVolumeMl)
    );
    const nextRemaining = Math.max(0, roundMl(item.remainingVolumeMl - deductMl));
    const isFullyUsed = nextRemaining <= 0;
    const safeUseDate = useDate || getCurrentDateStr();
    const safeUseTime = useTime || getCurrentTimeStr();
    const usedTimestamp = `${safeUseDate}T${safeUseTime}`;
    const resolvedLogger = useLoggedBy.trim() || defaultLoggedBy;

    await updateMilkStashItem(item.id, {
      remainingVolumeMl: nextRemaining,
      status: isFullyUsed ? 'used' : item.status,
      usedAt: isFullyUsed ? usedTimestamp : item.usedAt,
    });

    if (useAlsoLogRoutine) {
      await addRoutineRecord({
        profile_id: activeProfile?.id ?? null,
        date: safeUseDate,
        time: safeUseTime,
        emb_mL: deductMl,
        feeding_method: 'bottle',
        name: resolvedLogger,
        remark: `From ${formatStorageLocationLabel(item.location)} stash (${item.containerLabel || item.expressedDate})`,
      });
    }

    setUsingStashId(null);
    setUseAmountMl('');
  };

  const handleMoveStashLocation = async (item: MilkStashItem, targetLoc: MilkStashLocation) => {
    if (item.location === targetLoc) return;
    const movingFromFrozenToNonFrozen =
      (item.location === 'freezer' || item.location === 'deep-freezer') &&
      (targetLoc === 'fridge' || targetLoc === 'room');
    const movedAt = `${moveDate || getCurrentDateStr()}T${moveTime || getCurrentTimeStr()}`;
    const resolvedLogger = moveLoggedBy.trim() || defaultLoggedBy;
    const newMovement: MilkStashMovement = {
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fromLocation: item.location,
      toLocation: targetLoc,
      movedAt,
      loggedBy: resolvedLogger,
    };

    await updateMilkStashItem(item.id, {
      location: targetLoc,
      status: movingFromFrozenToNonFrozen ? 'thawing' : 'available',
      thawedAt: movingFromFrozenToNonFrozen ? movedAt : item.thawedAt,
      lastMovedAt: movedAt,
      movementHistory: [...(item.movementHistory ?? []), newMovement],
    });
    setMovingStashId(null);
  };

  const handleDiscardStash = async (item: MilkStashItem) => {
    const safeUseDate = useDate || getCurrentDateStr();
    const safeUseTime = useTime || getCurrentTimeStr();
    await updateMilkStashItem(item.id, {
      status: 'discarded',
      usedAt: `${safeUseDate}T${safeUseTime}`,
    });
    setUsingStashId(null);
  };

  // =========================================================================
  // Foldable Logged Sessions Table State
  // =========================================================================
  const [sessionFilter, setSessionFilter] = useState<SessionFilterMode[]>([]);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);


  // =========================================================================
  // Modals: Schedule Config & CDC/AAP Storage Freshness Guide
  // =========================================================================
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState<boolean>(false);
  const [isStorageGuideOpen, setIsStorageGuideOpen] = useState<boolean>(false);

  const dailyScheduleSlots = useMemo(
    () =>
      generateDailyScheduleSlots(
        breastfeedingSchedule.firstSessionTime,
        breastfeedingSchedule.intervalHours,
        breastfeedingSchedule.dailySessionsTarget
      ),
    [breastfeedingSchedule]
  );

  const visibleStashRows = isStashTableExpanded
    ? filteredStashEntries
    : filteredStashEntries.slice(0, foldedLogLimit);


  // =========================================================================
  // Redesigned layout: quick-log sheet, today strip, compact stash, day log
  // =========================================================================
  const todayStr = getCurrentDateStr();

  const ageLine = activeProfile?.type === 'baby' ? formatProfileAge(activeProfile) : null;

  const availableLoggers = useMemo(() => {
    const seen: string[] = [];
    for (const s of activeBreastfeedingSessions) {
      const n = (s.loggedBy || '').trim();
      if (n && !seen.includes(n)) seen.push(n);
    }
    if (seen.length === 0 && defaultLoggedBy) seen.push(defaultLoggedBy);
    return seen;
  }, [activeBreastfeedingSessions, defaultLoggedBy]);

  const todayStats = useMemo(() => {
    let pumpedMl = 0;
    let exprCount = 0;
    let latchCount = 0;
    let latchMin = 0;
    let leftMin = 0;
    let rightMin = 0;
    for (const s of activeBreastfeedingSessions) {
      if (s.date !== todayStr) continue;
      if (s.sessionType === 'expression') {
        exprCount += 1;
        pumpedMl = roundMl(pumpedMl + (s.volumeMl ?? 0));
      } else {
        latchCount += 1;
        latchMin += s.durationMin || 0;
        leftMin += s.leftDurationMin ?? 0;
        rightMin += s.rightDurationMin ?? 0;
      }
    }
    const lrTotal = leftMin + rightMin;
    return {
      pumpedMl,
      exprCount,
      latchCount,
      latchMin,
      avgMl: exprCount > 0 ? Math.round(pumpedMl / exprCount) : null,
      leftPct: lrTotal > 0 ? Math.round((leftMin / lrTotal) * 100) : null,
    };
  }, [activeBreastfeedingSessions, todayStr]);

  const openLogSheet = (type: BreastfeedingSessionType) => {
    resetSessionForm(true);
    setPendingTimerReset(null);
    setSessionType(type);
    setFormMethod(breastfeedingSchedule.preferredMethod);
    setFormSide('both');
    setFormLoggedBy(availableLoggers[0] || defaultLoggedBy);
    setFormDurationMin(type === 'latch' ? '' : '15');
    setFormNotice(null);
    setIsLogFormExpanded(true);
  };

  const closeLogSheet = () => {
    setIsLogFormExpanded(false);
    setFormNotice(null);
    if (editingSessionId) resetSessionForm(true);
  };

  const stepNumeric = (value: string, delta: number) => {
    const n = parseFloat(value);
    const next = Math.max(0, (Number.isFinite(n) ? n : 0) + delta);
    return next > 0 ? formatMl(next) : '';
  };

  const latestSession = activeBreastfeedingSessions[0] ?? null;
  const lastSessionSummary = latestSession
    ? latestSession.sessionType === 'expression'
      ? `${latestSession.method === 'hand' ? 'hand' : 'pump'}${
          latestSession.volumeMl ? ` ${latestSession.volumeMl} mL` : ` ${latestSession.durationMin} min`
        }`
      : `latch ${latestSession.durationMin} min ${formatSideLabel(latestSession.side).toLowerCase()}`
    : null;

  const sheetTitle = editingSessionId
    ? sessionType === 'latch'
      ? 'Edit latch'
      : 'Edit pump'
    : sessionType === 'latch'
      ? 'Log latch'
      : formMethod === 'hand'
        ? 'Log hand expression'
        : 'Log pump';

  // Compact stash: next batch to use (FIFO by earliest expiry) and the full-panel toggle
  const [isStashPanelOpen, setIsStashPanelOpen] = useState<boolean>(false);
  const [isAskGeminiOpen, setIsAskGeminiOpen] = useState(false);
  const nextStashEntry = activeStashEntries[0] ?? null;

  // Baby's logged feeds for the active profile (stash planner and insights).
  const profileRoutineRecords = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  const avgDailyEbmMl = useMemo(() => averageDailyEbmIntake(profileRoutineRecords), [profileRoutineRecords]);

  const openStashAction = (item: MilkStashItem, action: 'use' | 'move') => {
    setStashFilter('available');
    setIsStashPanelOpen(true);
    if (action === 'use') {
      setMovingStashId(null);
      setUseDate(getCurrentDateStr());
      setUseTime(getCurrentTimeStr());
      setUseLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
      setUseAmountMl(String(item.remainingVolumeMl));
      setUsingStashId(item.id);
    } else {
      setUsingStashId(null);
      setMoveDate(getCurrentDateStr());
      setMoveTime(getCurrentTimeStr());
      setMoveLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
      setMovingStashId(item.id);
    }
  };

  // History list (Growth-tab style): caregiver filter on top of the type filter, newest first
  const [historyLoggerFilter, setHistoryLoggerFilter] = useState<string[]>([]);
  const [isSessionTableExpanded, setIsSessionTableExpanded] = useState<boolean>(false);
  // Records card: the latest days are listed, each folded until tapped.
  const recordDayLimit = APP_CONFIG.ui.foldedRecordDaysCount;
  const recordDayFolds = useDayFolds();
  const loggerFilteredSessions = useMemo(
    () =>
      historyLoggerFilter.length === 0
        ? activeBreastfeedingSessions
        : activeBreastfeedingSessions.filter((s) => matchesCaregiverFilter(s.loggedBy, historyLoggerFilter)),
    [activeBreastfeedingSessions, historyLoggerFilter]
  );
  const historySessions = useMemo(
    () =>
      loggerFilteredSessions.filter((s) => {
        if (sessionFilter.length === 0) return true;
        if (s.sessionType === 'expression') return sessionFilter.includes('expression');
        if (s.sessionType === 'latch') return sessionFilter.includes('latch');
        return false;
      }),
    [loggerFilteredSessions, sessionFilter]
  );

  // Stash movements for Records: stored, moved between places, used or discarded.
  const stashEvents = useMemo<StashEvent[]>(() => {
    const out: StashEvent[] = [];
    const byCaregiver = (name?: string) =>
      historyLoggerFilter.length === 0 || matchesCaregiverFilter(name ?? null, historyLoggerFilter);
    for (const item of activeMilkStashItems) {
      const label = item.containerLabel?.trim() || `${item.initialVolumeMl} mL batch`;
      if (byCaregiver(item.loggedBy)) {
        out.push({
          key: `st-${item.id}`,
          item,
          kind: 'stored',
          date: item.expressedDate,
          time: (item.expressedTime || '').slice(0, 5),
          title: `Stored ${item.initialVolumeMl} mL`,
          detail: [label, (item.movementHistory?.[0]?.fromLocation ?? item.location) ? formatStorageLocationLabel(item.movementHistory?.[0]?.fromLocation ?? item.location) : null]
            .filter(Boolean)
            .join(' · '),
          loggedBy: item.loggedBy,
        });
      }
      for (const mv of item.movementHistory ?? []) {
        if (!byCaregiver(mv.loggedBy)) continue;
        const at = splitStamp(mv.movedAt);
        out.push({
          key: `mv-${item.id}-${mv.id}`,
          item,
          kind: 'moved',
          date: at.date,
          time: at.time,
          title: `Moved to ${formatStorageLocationLabel(mv.toLocation).toLowerCase()}`,
          detail: [label, `from ${formatStorageLocationLabel(mv.fromLocation).toLowerCase()}`].join(' · '),
          loggedBy: mv.loggedBy,
        });
      }
      if ((item.status === 'used' || item.status === 'discarded') && item.usedAt && byCaregiver(item.loggedBy)) {
        const at = splitStamp(item.usedAt);
        out.push({
          key: `us-${item.id}`,
          item,
          kind: item.status,
          date: at.date,
          time: at.time,
          title: item.status === 'used' ? 'Used' : `Discarded ${item.remainingVolumeMl > 0 ? `${item.remainingVolumeMl} mL` : ''}`.trim(),
          detail: label,
          loggedBy: item.loggedBy,
        });
      }
    }
    return out;
  }, [activeMilkStashItems, historyLoggerFilter]);

  // Sessions and stash events in one newest-first list. "All" leaves out a batch stored from a
  // logged expression, since the expression row already shows it.
  const isPendingDelete = useIsPendingDelete();
  const nursingRecords = useMemo<NursingRecord[]>(() => {
    const rows: NursingRecord[] = historySessions.map((s) => ({
      key: `s-${s.id}`,
      date: s.date,
      sortKey: `${s.date}T${(s.time || '00:00').slice(0, 5)}`,
      type: 'session' as const,
      s,
    }));
    if (sessionFilter.length === 0 || sessionFilter.includes('stash')) {
      // While expressions are listed too, a batch stored from a logged expression is already on that row.
      const expressionsShown = sessionFilter.length === 0 || sessionFilter.includes('expression');
      for (const e of stashEvents) {
        if (expressionsShown && e.kind === 'stored' && e.item.sourceSessionId) continue;
        rows.push({ key: e.key, date: e.date, sortKey: `${e.date}T${e.time || '00:00'}`, type: 'stash', e });
      }
    }
    return rows
      .filter((r) => r.type !== 'session' || !isPendingDelete(`nursing:${r.s.id}`))
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [historySessions, stashEvents, sessionFilter, isPendingDelete]);



  return (
    <div className="space-y-3">
      {/* Header: title, age line, Schedule + Freshness, Ask Gemini */}
      <TabHeader
        title="Nursing"
        subtitle={
          activeProfile && (
            <>
              {activeProfile.name}
              {ageLine && <span className="font-mono"> · {ageLine}</span>}
            </>
          )
        }
        tools={
          <>
            <button
              type="button"
              onClick={() => setIsScheduleModalOpen(true)}
              title="Pump schedule and daily goals"
              aria-label="Schedule"
              className={TAB_TOOL_BUTTON}
            >
              <SlidersHorizontal className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span className="hidden sm:inline">Schedule</span>
            </button>
            <button
              type="button"
              onClick={() => setIsStorageGuideOpen(true)}
              title="Milk freshness rules"
              aria-label="Freshness"
              className={TAB_TOOL_BUTTON}
            >
              <Beaker className="w-4 h-4 text-sky-700 dark:text-sky-400" />
              <span className="hidden sm:inline">Freshness</span>
            </button>
          </>
        }
        onAskGemini={() => setIsAskGeminiOpen(true)}
      />

      {/* Status: Next expression, Last expression, Last latch */}
      <NursingStatusCards
        activeBreastfeedingSessions={activeBreastfeedingSessions}
        activeExpressionAlarmTime={activeExpressionAlarmTime}
        breastfeedingSchedule={breastfeedingSchedule}
        effectiveIntervalHours={effectiveIntervalHours}
        effectiveSessionsTarget={effectiveSessionsTarget}
        handleAddNextExpressionAlarm={handleAddNextExpressionAlarm}
        lastLatchInfo={lastLatchInfo}
        latchLedHero={latchLedHero}
        latestExpression={latestExpression}
        nextExpressionStatus={nextExpressionStatus}
        nowMs={nowMs}
        todayStats={todayStats}
        todayStr={todayStr}
        updateBreastfeedingSchedule={updateBreastfeedingSchedule}
      />

      {/* Quick log: Pump / Latch tiles open the log sheet (kept above the live timer) */}
      <div className="space-y-1.5">
        <div data-log-tiles className="grid grid-cols-2 gap-2">
          {/* Same log tiles as Routine: kind colour, icon over the name (harmonisation H3) */}
          {(['pump', 'latch'] as const).map((kind) => {
            const style = DATA_KINDS[kind];
            const Icon = style.icon;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => openLogSheet(kind === 'pump' ? 'expression' : 'latch')}
                className={`h-[4.5rem] min-w-0 rounded-2xl border flex flex-col items-center justify-center gap-1 text-sm font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${style.solid}`}
              >
                <Icon className="w-5 h-5" />
                {style.label}
              </button>
            );
          })}
        </div>
        {latestSession && (
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                handleRetrieveLastSession();
                setIsLogFormExpanded(true);
              }}
              className="min-h-9 text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 cursor-pointer min-w-0"
              title="Copy values from the latest session into a new log"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Repeat last{lastSessionSummary ? ` (${lastSessionSummary})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => runWithEditAuth(() => loadSessionIntoForm(latestSession))}
              className="min-h-9 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer shrink-0"
              title="Edit the latest session"
            >
              <Lock className="w-3 h-3" />
              Edit last
            </button>
          </div>
        )}
        {formNotice && !isLogFormExpanded && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{formNotice}</span>
            <button
              type="button"
              onClick={() => setFormNotice(null)}
              aria-label="Dismiss"
              className="bae-close -my-3 -mr-3 text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Log sheet (new session or edit) */}
      <NursingLogSheet
        availableLoggers={availableLoggers}
        closeLogSheet={closeLogSheet}
        editingSessionId={editingSessionId}
        formAddToStash={formAddToStash}
        formAlsoLogRoutine={formAlsoLogRoutine}
        formComfort={formComfort}
        formDate={formDate}
        formDurationMin={formDurationMin}
        formError={formError}
        formLeftDurMin={formLeftDurMin}
        formLeftVolMl={formLeftVolMl}
        formLoggedBy={formLoggedBy}
        formMethod={formMethod}
        formNotes={formNotes}
        formNotice={formNotice}
        formRightDurMin={formRightDurMin}
        formRightVolMl={formRightVolMl}
        formSide={formSide}
        formStorage={formStorage}
        formTime={formTime}
        formVolumeMl={formVolumeMl}
        handleLeftDurChange={handleLeftDurChange}
        handleLeftVolChange={handleLeftVolChange}
        handleRightDurChange={handleRightDurChange}
        handleRightVolChange={handleRightVolChange}
        handleSaveSessionForm={handleSaveSessionForm}
        isLogFormExpanded={isLogFormExpanded}
        isSavingForm={isSavingForm}
        resetNursingAutoFold={resetNursingAutoFold}
        sessionType={sessionType}
        setFormAddToStash={setFormAddToStash}
        setFormAlsoLogRoutine={setFormAlsoLogRoutine}
        setFormComfort={setFormComfort}
        setFormDate={setFormDate}
        setFormDurationMin={setFormDurationMin}
        setFormLoggedBy={setFormLoggedBy}
        setFormMethod={setFormMethod}
        setFormNotes={setFormNotes}
        setFormSide={setFormSide}
        setFormStorage={setFormStorage}
        setFormTime={setFormTime}
        setFormVolumeMl={setFormVolumeMl}
        setIsSheetMoreOpen={setIsSheetMoreOpen}
        setSessionType={setSessionType}
        sheetTitle={sheetTitle}
        showSheetMore={showSheetMore}
        stepNumeric={stepNumeric}
      />

      {/* Live timer: always open. Finish opens the log sheet filled in from the timer */}
      <NursingLiveTimer
        activeBreastfeedingSessions={activeBreastfeedingSessions}
        activeProfile={activeProfile}
        breastfeedingSchedule={breastfeedingSchedule}
        exprLeftOn={exprLeftOn}
        exprLeftSec={exprLeftSec}
        exprRightOn={exprRightOn}
        exprRightSec={exprRightSec}
        exprRunning={exprRunning}
        exprSec={exprSec}
        isAnyTimerRunning={isAnyTimerRunning}
        isPowerSheetOpen={isPowerSheetOpen}
        lastLatchInfo={lastLatchInfo}
        latchActiveSide={latchActiveSide}
        latchLeftSec={latchLeftSec}
        latchRightSec={latchRightSec}
        liveTimerRef={liveTimerRef}
        powerProgress={powerProgress}
        powerRun={powerRun}
        resetExprTimer={resetExprTimer}
        resetLatchTimer={resetLatchTimer}
        saveExprTimerSession={saveExprTimerSession}
        saveLatchTimerSession={saveLatchTimerSession}
        setExprMethod={setExprMethod}
        setIsDimMode={setIsDimMode}
        setIsPowerSheetOpen={setIsPowerSheetOpen}
        setTimerMode={setTimerMode}
        setTimerNotice={setTimerNotice}
        timerMode={timerMode}
        timerNotice={timerNotice}
        toggleExprSide={toggleExprSide}
        toggleLatchSide={toggleLatchSide}
        updateBreastfeedingSchedule={updateBreastfeedingSchedule}
      />

      {/* Night dim: black screen with low-contrast clocks; the screen stays awake while a timer runs */}
      <NursingNightDim
        exprLeftOn={exprLeftOn}
        exprLeftSec={exprLeftSec}
        exprRightOn={exprRightOn}
        exprRightSec={exprRightSec}
        exprRunning={exprRunning}
        isDimMode={isDimMode}
        latchActiveSide={latchActiveSide}
        latchLeftSec={latchLeftSec}
        latchRightSec={latchRightSec}
        powerProgress={powerProgress}
        powerRun={powerRun}
        setIsDimMode={setIsDimMode}
        toggleExprSide={toggleExprSide}
        toggleLatchSide={toggleLatchSide}
      />

      {/* Today strip */}
      <NursingTodayStrip
        breastfeedingSchedule={breastfeedingSchedule}
        effectiveSessionsTarget={effectiveSessionsTarget}
        todayStats={todayStats}
      />

      {/* Milk stash: compact summary; full inventory and filters behind "All" (used batches are in Records) */}
      <NursingStashCard
        activeProfile={activeProfile}
        activeStashEntries={activeStashEntries}
        addRoutineRecord={addRoutineRecord}
        avgDailyEbmMl={avgDailyEbmMl}
        canSelectStash={canSelectStash}
        defaultLoggedBy={defaultLoggedBy}
        deleteMilkStashItem={deleteMilkStashItem}
        editingStashId={editingStashId}
        editingStashItem={editingStashItem}
        editingStashOriginalLocation={editingStashOriginalLocation}
        exitStashSelectMode={exitStashSelectMode}
        filteredStashEntries={filteredStashEntries}
        foldedLogLimit={foldedLogLimit}
        formLoggedBy={formLoggedBy}
        handleConfirmUseStash={handleConfirmUseStash}
        handleDiscardStash={handleDiscardStash}
        handleMoveStashLocation={handleMoveStashLocation}
        handleSaveStashBatch={handleSaveStashBatch}
        isPendingDelete={isPendingDelete}
        isSavingStash={isSavingStash}
        isStashFormOpen={isStashFormOpen}
        isStashLabelOverridden={isStashLabelOverridden}
        isStashPanelOpen={isStashPanelOpen}
        isStashSelectMode={isStashSelectMode}
        isStashTableExpanded={isStashTableExpanded}
        milkFreshnessConfig={milkFreshnessConfig}
        moveDate={moveDate}
        moveLoggedBy={moveLoggedBy}
        moveTime={moveTime}
        movingStashId={movingStashId}
        nextStashEntry={nextStashEntry}
        openEditStash={openEditStash}
        openStashAction={openStashAction}
        resetStashForm={resetStashForm}
        runWithEditAuth={runWithEditAuth}
        selectedStashIds={selectedStashIds}
        selectedStashItems={selectedStashItems}
        setHiddenStashIds={setHiddenStashIds}
        setIsStashFormOpen={setIsStashFormOpen}
        setIsStashLabelOverridden={setIsStashLabelOverridden}
        setIsStashPanelOpen={setIsStashPanelOpen}
        setIsStashSelectMode={setIsStashSelectMode}
        setIsStashTableExpanded={setIsStashTableExpanded}
        setMoveDate={setMoveDate}
        setMoveLoggedBy={setMoveLoggedBy}
        setMoveTime={setMoveTime}
        setMovingStashId={setMovingStashId}
        setSelectedStashIds={setSelectedStashIds}
        setStashContainerCount={setStashContainerCount}
        setStashContainerLabel={setStashContainerLabel}
        setStashContainerType={setStashContainerType}
        setStashDate={setStashDate}
        setStashFilter={setStashFilter}
        setStashLocation={setStashLocation}
        setStashLoggedBy={setStashLoggedBy}
        setStashMoveDate={setStashMoveDate}
        setStashMoveTime={setStashMoveTime}
        setStashNotes={setStashNotes}
        setStashTime={setStashTime}
        setStashVolumeMl={setStashVolumeMl}
        setUseAlsoLogRoutine={setUseAlsoLogRoutine}
        setUseAmountMl={setUseAmountMl}
        setUseDate={setUseDate}
        setUseLoggedBy={setUseLoggedBy}
        setUseTime={setUseTime}
        setUsingStashId={setUsingStashId}
        stashContainerCount={stashContainerCount}
        stashContainerLabel={stashContainerLabel}
        stashContainerType={stashContainerType}
        stashDate={stashDate}
        stashFilter={stashFilter}
        stashFormError={stashFormError}
        stashLocation={stashLocation}
        stashLoggedBy={stashLoggedBy}
        stashMoveDate={stashMoveDate}
        stashMoveTime={stashMoveTime}
        stashNotes={stashNotes}
        stashTime={stashTime}
        stashTotals={stashTotals}
        stashVolumeMl={stashVolumeMl}
        syncAutoBatchLabel={syncAutoBatchLabel}
        toggleStashSelected={toggleStashSelected}
        updateMilkStashItem={updateMilkStashItem}
        useAlsoLogRoutine={useAlsoLogRoutine}
        useAmountMl={useAmountMl}
        useDate={useDate}
        useLoggedBy={useLoggedBy}
        useTime={useTime}
        usingStashId={usingStashId}
        visibleStashRows={visibleStashRows}
      />

      {/* Expression & Latching Interactive Trend Charts */}
      <BreastfeedingTrendCharts
        sessions={activeBreastfeedingSessions}
        schedule={breastfeedingSchedule}
        stashSlot={
          activeMilkStashItems.length > 0 ? (
            <StashTrend items={activeMilkStashItems} inStashMl={stashTotals.totalMl} />
          ) : undefined
        }
      />

      <NursingInsights
        sessions={activeBreastfeedingSessions}
        routine={profileRoutineRecords}
        schedule={breastfeedingSchedule}
      />

      {/* History: one list like the Growth tab, newest first, folded to the latest few */}
      <NursingRecordsCard
        activeProfile={activeProfile}
        availableLoggers={availableLoggers}
        deleteBreastfeedingSession={deleteBreastfeedingSession}
        foldedLogLimit={foldedLogLimit}
        historyLoggerFilter={historyLoggerFilter}
        isSessionTableExpanded={isSessionTableExpanded}
        loadSessionIntoForm={loadSessionIntoForm}
        loggerFilteredSessions={loggerFilteredSessions}
        nursingRecords={nursingRecords}
        openEditStash={openEditStash}
        recordDayFolds={recordDayFolds}
        recordDayLimit={recordDayLimit}
        runWithEditAuth={runWithEditAuth}
        sessionFilter={sessionFilter}
        setHistoryLoggerFilter={setHistoryLoggerFilter}
        setIsSessionTableExpanded={setIsSessionTableExpanded}
        setIsStashPanelOpen={setIsStashPanelOpen}
        setSessionFilter={setSessionFilter}
        stashEvents={stashEvents}
      />

      {/* Pump schedule settings */}
      <PumpScheduleSheet
        breastfeedingSchedule={breastfeedingSchedule}
        dailyScheduleSlots={dailyScheduleSlots}
        isScheduleModalOpen={isScheduleModalOpen}
        setExprMethod={setExprMethod}
        setFormMethod={setFormMethod}
        setIsScheduleModalOpen={setIsScheduleModalOpen}
        updateBreastfeedingSchedule={updateBreastfeedingSchedule}
      />

      {/* Freshness Formula Config & Storage Guide Modal */}
      <FreshnessGuideSheet
        isStorageGuideOpen={isStorageGuideOpen}
        milkFreshnessConfig={milkFreshnessConfig}
        resetMilkFreshnessConfig={resetMilkFreshnessConfig}
        setIsStorageGuideOpen={setIsStorageGuideOpen}
        updateMilkFreshnessConfig={updateMilkFreshnessConfig}
      />

      {/* Confirmation Edit Auth Modal */}
      <EditAuthModal
        isOpen={Boolean(pendingAuthAction)}
        title="Confirm Edit Nursing Record"
        description="Check the box below to edit existing nursing sessions or milk stash batches."
        onClose={() => setPendingAuthAction(null)}
        onAuthenticated={() => {
          unlockEditing();
          const action = pendingAuthAction;
          setPendingAuthAction(null);
          if (action) action();
        }}
      />

      <AskGeminiModal isOpen={isAskGeminiOpen} onClose={() => setIsAskGeminiOpen(false)} focus="nursing" />
    </div>
  );
};
