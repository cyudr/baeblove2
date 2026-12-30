import React, { useEffect, useMemo, useRef, useState } from 'react';
import { careToday } from '../../lib/dayTimes';
import { useQuickLogIntent } from '../../lib/quickLogIntent';
import { useRecordEditIntent } from '../../lib/recordEditIntent';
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
import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { linkedRoutineRow, removeFeedFromRow, sessionsInRoutine } from '../../lib/nursingLinks';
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
import { canJoinBottle, openFridgeBottle } from '../../utils/openBottle';
import { SeveralPumpsSheet } from './nursing/SeveralPumpsSheet';
import { storePumpedMilk } from './nursing/storePumpedMilk';
import { sessionDay, averageDailyEbmIntake, nursingGoals, intervalHoursAfter, nextPumpAnchor, weaningStatus } from '../../utils/nursingInsights';
import { StashTrend } from './nursing/StashTrend';
import { TabHeader, TAB_TOOL_BUTTON } from '../common/TabHeader';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { DATA_KINDS } from '../../lib/dataKinds';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import {
  useNursingTimerState,
  clockSec,
  isClockRunning,
  exprClockSec,
  powerPumpProgress,
} from '../../lib/nursingTimerStore';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkStashItem,
  MilkStorageLocation,
} from '../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../utils/ageCalculator';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../../utils/nextDue';
import { formatMl, roundMl } from '../../utils/mlAmount';
import {
  playStepChime,
  formatSessionDuration,
  parseLocalDateTimeMs,
  formatElapsedCompact,
  formatDurationRemaining,
  formatSideLabel,
  generateDailyScheduleSlots,
  type SessionFilterMode,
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
import { useNursingRecordsList } from './nursing/useNursingRecordsList';
import { useNursingStash } from './nursing/useNursingStash';
import { useNursingSessionActions } from './nursing/useNursingSessionActions';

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
    dayTimes,
    breastfeedingSchedule,
    updateBreastfeedingSchedule,
    milkFreshnessConfig,
    updateMilkFreshnessConfig,
    resetMilkFreshnessConfig,
    addRoutineRecord,
    editRoutineRecord,
    removeRoutineRecord,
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

  // What the next expression is timed from: the last one, or a later latch when the schedule counts them.
  const pumpAnchor = useMemo(
    () => nextPumpAnchor(activeBreastfeedingSessions, breastfeedingSchedule.latchCountsForNextPump === true),
    [activeBreastfeedingSessions, breastfeedingSchedule.latchCountsForNextPump]
  );

  // Gap to the next expression: the night interval applies after one that starts in the night window.
  const effectiveIntervalHours = intervalHoursAfter(
    breastfeedingSchedule.intervalHours,
    {
      nightIntervalHours: breastfeedingSchedule.nightIntervalHours,
      nightStart: dayTimes.nightStart,
      nightEnd: dayTimes.dayStart,
    },
    pumpAnchor?.time ?? getCurrentTimeStr()
  );
  // Goals: typed in Schedule, else from the last 7 days.
  const goals = useMemo(
    () => nursingGoals(breastfeedingSchedule, activeBreastfeedingSessions),
    [breastfeedingSchedule, activeBreastfeedingSessions, careToday()]
  );
  // Weaning lowers the sessions target step by step.
  const effectiveSessionsTarget = breastfeedingSchedule.weaning
    ? weaningStatus(breastfeedingSchedule.weaning).targetSessions
    : goals.sessions;

  const nextExpressionStatus = useMemo(() => {
    const intervalMs = Math.max(0.5, effectiveIntervalHours) * 3_600_000;
    const pumpMs = latestExpression ? parseLocalDateTimeMs(latestExpression.date, latestExpression.time) : null;
    const lastElapsedLabel = pumpMs !== null ? formatElapsedCompact(nowMs - pumpMs) : null;
    const afterLatchTime = pumpAnchor?.sessionType === 'latch' ? pumpAnchor.time : null;
    if (!pumpAnchor) {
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
        lastElapsedLabel,
        afterLatchTime,
      };
    }
    const lastMs = parseLocalDateTimeMs(pumpAnchor.date, pumpAnchor.time);
    if (lastMs === null) {
      return {
        hasLast: true,
        nextTimeLabel: '—',
        nextDayLabel: null as string | null,
        nextDate: null as Date | null,
        isDue: false,
        staleLabel: null as string | null,
        countdownLabel: `Every ${breastfeedingSchedule.intervalHours}h`,
        lastElapsedLabel,
        afterLatchTime,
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
          afterLatchTime ? 'latch' : breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump',
          pumpAnchor.date,
          pumpAnchor.time
        ),
        countdownLabel: '',
        lastElapsedLabel,
        afterLatchTime,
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
      lastElapsedLabel,
      afterLatchTime,
    };
  }, [latestExpression, pumpAnchor, breastfeedingSchedule, nowMs, effectiveIntervalHours]);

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
  const [formNewBottle, setFormNewBottle] = useState<boolean>(false);
  const [isSeveralOpen, setIsSeveralOpen] = useState<boolean>(false);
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
    setFormNewBottle(false);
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
    setFormNotice(null);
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

  // Baby's logged feeds for the active profile (linked feeds, stash planner and insights).
  const profileRoutineRecords = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  // The session open in the form as it was saved, and the feed logged with it in Routine.
  const editingSession = editingSessionId
    ? activeBreastfeedingSessions.find((s) => s.id === editingSessionId) ?? null
    : null;
  const editingRoutineRow = useMemo(
    () => (editingSession ? linkedRoutineRow(editingSession, profileRoutineRecords) : null),
    [editingSession, profileRoutineRecords]
  );
  // An old session: its feed may be in Routine rows that are not loaded yet.
  const { ready: routineLoaded } = useHistoryNeed(editingSession?.date ?? null);
  const routineSessionIds = useMemo(
    () => sessionsInRoutine(activeBreastfeedingSessions, profileRoutineRecords),
    [activeBreastfeedingSessions, profileRoutineRecords]
  );

  // Deleting a session takes its feed out of Routine too (owner, Dec 28 2026). The delete runs after
  // the undo time, so it reads the Routine rows as they are then.
  const routineRowsRef = useRef(profileRoutineRecords);
  routineRowsRef.current = profileRoutineRecords;
  const deleteSessionDetail = (s: BreastfeedingSession): string | undefined => {
    const row = linkedRoutineRow(s, profileRoutineRecords);
    if (!row) return undefined;
    return removeFeedFromRow(s, row) === 'delete'
      ? `Its feed ${(row.time ?? '').slice(0, 5)} in Routine is deleted too.`
      : `Its feed ${(row.time ?? '').slice(0, 5)} is taken out of Routine too. What else is on that Routine record stays.`;
  };
  const deleteSession = async (s: BreastfeedingSession) => {
    const row = linkedRoutineRow(s, routineRowsRef.current);
    const res = await deleteBreastfeedingSession(s.id);
    if (res.error) {
      setFormNotice(`The session was not deleted: ${res.error}`);
      return;
    }
    if (!row) return;
    const change = removeFeedFromRow(s, row);
    const feed = change === 'delete' ? await removeRoutineRecord(row.id) : await editRoutineRecord(row.id, change);
    if (feed.error) setFormNotice(`The session was deleted, but not its feed in Routine: ${feed.error}`);
  };

  const openBottle = useMemo(
    () => openFridgeBottle(activeMilkStashItems, nowMs, milkFreshnessConfig),
    [activeMilkStashItems, nowMs, milkFreshnessConfig]
  );

  const {
    handleSaveSessionForm,
    removeLinkedFeed,
    resetExprTimer,
    resetLatchTimer,
    saveExprTimerSession,
    saveLatchTimerSession,
    toggleExprSide,
    toggleLatchSide,
  } = useNursingSessionActions({
    activeMilkStashItems,
    updateMilkStashItem,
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
  });

  const {
    activeStashEntries,
    canSelectStash,
    editingStashId,
    editingStashItem,
    editingStashOriginalLocation,
    exitStashSelectMode,
    filteredStashEntries,
    handleConfirmUseStash,
    handleDiscardStash,
    handleMoveStashLocation,
    handleSaveStashBatch,
    isSavingStash,
    isStashFormOpen,
    isStashLabelOverridden,
    isStashSelectMode,
    isStashTableExpanded,
    moveDate,
    moveLoggedBy,
    moveTime,
    movingStashId,
    openEditStash,
    resetStashForm,
    selectedStashIds,
    selectedStashItems,
    setHiddenStashIds,
    setIsStashFormOpen,
    setIsStashLabelOverridden,
    setIsStashSelectMode,
    setIsStashTableExpanded,
    setMoveDate,
    setMoveLoggedBy,
    setMoveTime,
    setMovingStashId,
    setSelectedStashIds,
    setStashContainerCount,
    setStashContainerLabel,
    setStashContainerType,
    setStashDate,
    setStashFilter,
    setStashLocation,
    setStashLoggedBy,
    setStashMoveDate,
    setStashMoveTime,
    setStashNotes,
    setStashTime,
    setStashVolumeMl,
    setUseAlsoLogRoutine,
    setUseAmountMl,
    setUseDate,
    setUseLoggedBy,
    setUseTime,
    setUsingStashId,
    stashContainerCount,
    stashContainerLabel,
    stashContainerType,
    stashDate,
    stashFilter,
    stashFormError,
    stashLocation,
    stashLoggedBy,
    stashMoveDate,
    stashMoveTime,
    stashNotes,
    stashTime,
    stashTotals,
    stashVolumeMl,
    syncAutoBatchLabel,
    toggleStashSelected,
    useAlsoLogRoutine,
    useAmountMl,
    useDate,
    useLoggedBy,
    useTime,
    usingStashId,
  } = useNursingStash({
    activeMilkStashItems,
    activeProfile,
    addMilkStashItem,
    addRoutineRecord,
    defaultLoggedBy,
    formLoggedBy,
    milkFreshnessConfig,
    nowMs,
    updateMilkStashItem,
  });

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
        goals.sessions ?? breastfeedingSchedule.dailySessionsTarget
      ),
    [breastfeedingSchedule, goals.sessions]
  );

  const visibleStashRows = isStashTableExpanded
    ? filteredStashEntries
    : filteredStashEntries.slice(0, foldedLogLimit);


  // =========================================================================
  // Redesigned layout: quick-log sheet, today strip, compact stash, day log
  // =========================================================================
  const todayStr = getCurrentDateStr();
  const countingDay = careToday();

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
      if (sessionDay(s) !== countingDay) continue;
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
  }, [activeBreastfeedingSessions, countingDay]);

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
  const nextStashEntry = activeStashEntries.find(({ freshness }) => freshness.state !== 'expired') ?? null;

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

  const {
    historyLoggerFilter,
    isPendingDelete,
    isSessionTableExpanded,
    loggerFilteredSessions,
    nursingRecords,
    recordDayFolds,
    recordDayLimit,
    setHistoryLoggerFilter,
    setIsSessionTableExpanded,
    stashEvents,
  } = useNursingRecordsList({
    activeBreastfeedingSessions,
    activeMilkStashItems,
    sessionFilter,
  });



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
        editingRoutineRow={editingRoutineRow}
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
        formNewBottle={formNewBottle}
        setFormNewBottle={setFormNewBottle}
        openBottle={openBottle}
        openSeveral={() => {
          closeLogSheet();
          setIsSeveralOpen(true);
        }}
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
        removeLinkedFeed={removeLinkedFeed}
        resetNursingAutoFold={resetNursingAutoFold}
        routineLoaded={routineLoaded}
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

      {isSeveralOpen && (
        <SeveralPumpsSheet
          onClose={() => setIsSeveralOpen(false)}
          loggers={availableLoggers}
          defaultLoggedBy={defaultLoggedBy}
          method={breastfeedingSchedule.preferredMethod}
          sessions={activeBreastfeedingSessions}
          addBreastfeedingSession={addBreastfeedingSession}
          openBottle={openBottle}
          store={(sessions, location, loggedBy) => {
            const pumps = sessions
              .filter((s) => (s.volumeMl ?? 0) > 0)
              .map((s) => ({ date: s.date, time: s.time, ml: s.volumeMl ?? 0 }));
            const joins =
              location === 'fridge' && openBottle !== null && canJoinBottle(openBottle, pumps, Date.now(), milkFreshnessConfig);
            return storePumpedMilk({
              sessions,
              bottle: joins ? openBottle : null,
              location,
              method: breastfeedingSchedule.preferredMethod,
              loggedBy,
              addMilkStashItem,
              updateMilkStashItem,
              updateBreastfeedingSession,
            });
          }}
          onSaved={(notice) => {
            setIsSeveralOpen(false);
            setFormNotice(notice);
          }}
        />
      )}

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
        goals={goals}
        onChangeGoals={() => setIsScheduleModalOpen(true)}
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
        schedule={{ ...breastfeedingSchedule, dailyVolumeTargetMl: goals.volumeMl ?? 0, dailySessionsTarget: goals.sessions ?? 0 }}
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
        deleteSession={deleteSession}
        deleteSessionDetail={deleteSessionDetail}
        foldedLogLimit={foldedLogLimit}
        historyLoggerFilter={historyLoggerFilter}
        isSessionTableExpanded={isSessionTableExpanded}
        loadSessionIntoForm={loadSessionIntoForm}
        loggerFilteredSessions={loggerFilteredSessions}
        nursingRecords={nursingRecords}
        openEditStash={openEditStash}
        recordDayFolds={recordDayFolds}
        recordDayLimit={recordDayLimit}
        routineSessionIds={routineSessionIds}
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
        goals={goals}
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
