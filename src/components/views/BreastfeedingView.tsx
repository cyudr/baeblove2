import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Beaker,
  Check,
  ChevronDown,
  Clock,
  Droplets,
  Filter,
  Heart,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Square,
  Thermometer,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { EditAuthModal } from '../modals/EditAuthModal';
import { RemarkTooltipCell } from '../common/RemarkTooltipCell';
import { BreastfeedingTrendCharts } from '../charts/BreastfeedingTrendCharts';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkStashItem,
  MilkStashLocation,
  MilkStorageLocation,
} from '../../types';

function getCurrentDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function parseLocalDateTimeMs(dateStr: string, timeStr: string): number | null {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatElapsedCompact(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000));
  if (totalMin < 60) return `${totalMin}m ago`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m ago` : `${h}h ago`;
  const days = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${days}d ${remH}h ago` : `${days}d ago`;
}

function formatDurationRemaining(ms: number): string {
  const absMin = Math.round(Math.abs(ms) / 60_000);
  if (absMin < 60) return `${absMin}m`;
  const totalHours = Math.floor(absMin / 60);
  const remMin = absMin % 60;
  if (totalHours < 48) {
    return remMin > 0 ? `${totalHours}h ${remMin}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remH = totalHours % 24;
  if (days < 60) {
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  }
  const months = Math.floor(days / 30);
  const remD = days % 30;
  return remD > 0 ? `${months}mo ${remD}d` : `${months}mo`;
}

function formatStorageLocationLabel(loc?: MilkStorageLocation | MilkStashLocation): string {
  switch (loc) {
    case 'fed-fresh':
      return 'Fed Fresh';
    case 'room':
      return 'Room Temp';
    case 'fridge':
      return 'Fridge';
    case 'freezer':
      return 'Freezer';
    case 'deep-freezer':
      return 'Deep Freezer';
    default:
      return '—';
  }
}

function formatSideLabel(side: BreastSide): string {
  if (side === 'left') return 'Left';
  if (side === 'right') return 'Right';
  return 'Both';
}

function formatComfortLabel(comfort?: BreastComfortLevel): string {
  switch (comfort) {
    case 'comfortable':
      return 'Comfortable';
    case 'tender':
      return 'Tender';
    case 'engorged':
      return 'Engorged';
    case 'clogged':
      return 'Clogged / Firm';
    default:
      return '—';
  }
}

interface StashFreshnessInfo {
  expiresAtMs: number;
  remainingMs: number;
  state: 'expired' | 'use-soon' | 'fresh';
  label: string;
  detail: string;
  isThawed: boolean;
}

function computeStashFreshness(item: MilkStashItem, nowMs: number): StashFreshnessInfo {
  const shelfLife = APP_CONFIG.breastfeeding.storageShelfLifeHours;
  const warnThreshold = APP_CONFIG.breastfeeding.expiringSoonThresholdHours;

  const isThawed = item.status === 'thawing' || Boolean(item.thawedAt);
  let anchorMs = parseLocalDateTimeMs(item.expressedDate, item.expressedTime) ?? nowMs;
  let maxHours: number = shelfLife[item.location];
  let warnHours: number = warnThreshold[item.location];

  if (isThawed && item.thawedAt) {
    const thawedMs = Date.parse(item.thawedAt);
    if (!Number.isNaN(thawedMs)) {
      anchorMs = thawedMs;
      maxHours = shelfLife.thawedInFridge;
      warnHours = warnThreshold.thawedInFridge;
    }
  }

  const expiresAtMs = anchorMs + maxHours * 3_600_000;
  const remainingMs = expiresAtMs - nowMs;

  if (remainingMs <= 0) {
    return {
      expiresAtMs,
      remainingMs,
      state: 'expired',
      label: 'Expired',
      detail: `${formatDurationRemaining(remainingMs)} ago`,
      isThawed,
    };
  }
  if (remainingMs <= warnHours * 3_600_000) {
    return {
      expiresAtMs,
      remainingMs,
      state: 'use-soon',
      label: isThawed ? 'Thawed · Use Soon' : 'Use Soon',
      detail: `${formatDurationRemaining(remainingMs)} left`,
      isThawed,
    };
  }
  return {
    expiresAtMs,
    remainingMs,
    state: 'fresh',
    label: isThawed ? 'Thawed' : 'Fresh',
    detail: `${formatDurationRemaining(remainingMs)} left`,
    isThawed,
  };
}

function generateDailyScheduleSlots(firstTimeHHMM: string, intervalHours: number, count: number): string[] {
  const [hRaw = 6, mRaw = 0] = (firstTimeHHMM || APP_CONFIG.breastfeeding.defaultSchedule.firstSessionTime)
    .split(':')
    .map((n) => parseInt(n, 10));
  const startMin = (Number.isFinite(hRaw) ? hRaw : 6) * 60 + (Number.isFinite(mRaw) ? mRaw : 0);
  const stepMin = Math.max(
    APP_CONFIG.breastfeeding.minScheduleSlotGapMin,
    Math.round(intervalHours * 60)
  );
  const safeCount = Math.min(APP_CONFIG.breastfeeding.maxScheduleSlots, Math.max(1, count));
  const slots: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    const t = (startMin + i * stepMin) % 1440;
    const hh = String(Math.floor(t / 60)).padStart(2, '0');
    const mm = String(t % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots;
}

type StashFilterMode = 'available' | 'use-soon' | 'room' | 'fridge' | 'freezer' | 'deep-freezer' | 'history';
type SessionFilterMode = 'all' | 'expression' | 'latch' | 'pump' | 'hand';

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
    addRoutineRecord,
    isEditUnlocked,
    unlockEditing,
  } = useApp();

  const foldedLogLimit = APP_CONFIG.ui.foldedLogPreviewCount;

  // Live clock tick (1s when any timer is active, 30s otherwise for countdowns & freshness)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // =========================================================================
  // Live Session Timer State (Latching L/R + Expression Hand/Pump)
  // =========================================================================
  const [timerMode, setTimerMode] = useState<BreastfeedingSessionType>('latch');
  // Latching independent Left/Right clocks (seconds)
  const [latchActiveSide, setLatchActiveSide] = useState<'left' | 'right' | null>(null);
  const [latchLeftSec, setLatchLeftSec] = useState<number>(0);
  const [latchRightSec, setLatchRightSec] = useState<number>(0);
  const [latchStartedAt, setLatchStartedAt] = useState<{ date: string; time: string } | null>(null);
  // Expression timer
  const [exprRunning, setExprRunning] = useState<boolean>(false);
  const [exprSec, setExprSec] = useState<number>(0);
  const [exprMethod, setExprMethod] = useState<ExpressionMethod>(breastfeedingSchedule.preferredMethod);
  const [exprSide, setExprSide] = useState<BreastSide>('both');
  const [exprQuickMl, setExprQuickMl] = useState<string>('');
  const [exprQuickStorage, setExprQuickStorage] = useState<MilkStorageLocation>('fridge');
  const [exprStartedAt, setExprStartedAt] = useState<{ date: string; time: string } | null>(null);
  const [timerNotice, setTimerNotice] = useState<string | null>(null);
  const [isSavingTimer, setIsSavingTimer] = useState<boolean>(false);

  const isAnyTimerRunning = latchActiveSide !== null || exprRunning;

  useEffect(() => {
    const intervalMs = isAnyTimerRunning
      ? APP_CONFIG.breastfeeding.timerTickActiveMs
      : APP_CONFIG.breastfeeding.clockRefreshIdleMs;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      if (latchActiveSide === 'left') {
        setLatchLeftSec((s) => s + 1);
      } else if (latchActiveSide === 'right') {
        setLatchRightSec((s) => s + 1);
      }
      if (exprRunning) {
        setExprSec((s) => s + 1);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isAnyTimerRunning, latchActiveSide, exprRunning]);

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

  const nextExpressionStatus = useMemo(() => {
    const intervalMs = Math.max(0.5, breastfeedingSchedule.intervalHours) * 3_600_000;
    if (!latestExpression) {
      return {
        hasLast: false,
        nextTimeLabel: breastfeedingSchedule.firstSessionTime,
        isDue: false,
        countdownLabel: `Every ${breastfeedingSchedule.intervalHours}h`,
        lastElapsedLabel: null as string | null,
      };
    }
    const lastMs = parseLocalDateTimeMs(latestExpression.date, latestExpression.time);
    if (lastMs === null) {
      return {
        hasLast: true,
        nextTimeLabel: '—',
        isDue: false,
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
    const nextTimeLabel =
      nextDateStr === todayStr
        ? nextHHMM
        : nextDateStr === tomorrowStr
          ? `Tmr ${nextHHMM}`
          : `${nextDateStr.slice(5)} ${nextHHMM}`;

    const diffMs = nextMs - nowMs;
    const isDue = diffMs <= 0;
    const countdownLabel = isDue
      ? `Due ${formatDurationRemaining(diffMs)} ago`
      : `in ${formatDurationRemaining(diffMs)}`;

    return {
      hasLast: true,
      nextTimeLabel,
      isDue,
      countdownLabel,
      lastElapsedLabel: formatElapsedCompact(nowMs - lastMs),
    };
  }, [latestExpression, breastfeedingSchedule, nowMs]);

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
          : `${latestLatch.date.slice(5)} ${latestLatch.time}`,
      durationMin: latestLatch.durationMin,
      sideLabel: formatSideLabel(latestLatch.side),
      nextSide,
      elapsedLabel: lastMs !== null ? formatElapsedCompact(nowMs - lastMs) : null,
    };
  }, [latestLatch, nowMs]);

  // =========================================================================
  // Foldable Log / Edit Breastfeeding Session Form State
  // =========================================================================
  const [isLogFormExpanded, setIsLogFormExpanded] = useState<boolean>(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionType, setSessionType] = useState<BreastfeedingSessionType>('expression');
  const [formDate, setFormDate] = useState<string>(getCurrentDateStr);
  const [formTime, setFormTime] = useState<string>(getCurrentTimeStr);
  const [formLoggedBy, setFormLoggedBy] = useState<string>('Mama');
  const [formMethod, setFormMethod] = useState<ExpressionMethod>(breastfeedingSchedule.preferredMethod);
  const [formSide, setFormSide] = useState<BreastSide>('both');
  const [formDurationMin, setFormDurationMin] = useState<string>('15');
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
    setFormError(null);
  };

  // Auto-sum Left + Right volume when entered
  const handleLeftVolChange = (val: string) => {
    setFormLeftVolMl(val);
    const l = parseFloat(val);
    const r = parseFloat(formRightVolMl);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormVolumeMl(sum > 0 ? String(Math.round(sum)) : '');
    }
  };

  const handleRightVolChange = (val: string) => {
    setFormRightVolMl(val);
    const l = parseFloat(formLeftVolMl);
    const r = parseFloat(val);
    if (Number.isFinite(l) || Number.isFinite(r)) {
      const sum = (Number.isFinite(l) ? l : 0) + (Number.isFinite(r) ? r : 0);
      setFormVolumeMl(sum > 0 ? String(Math.round(sum)) : '');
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
    setEditingSessionId(s.id);
    setSessionType(s.sessionType);
    setFormDate(s.date);
    setFormTime(s.time);
    setFormLoggedBy(s.loggedBy || 'Mama');
    setFormMethod(s.method || breastfeedingSchedule.preferredMethod);
    setFormSide(s.side);
    setFormDurationMin(String(s.durationMin));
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

  const handleRetrieveLastSession = () => {
    const latest = activeBreastfeedingSessions[0];
    if (!latest) return;
    setEditingSessionId(null);
    setSessionType(latest.sessionType);
    setFormDate(getCurrentDateStr());
    setFormTime(getCurrentTimeStr());
    setFormLoggedBy(latest.loggedBy || 'Mama');
    setFormMethod(latest.method || breastfeedingSchedule.preferredMethod);
    setFormSide(latest.side);
    setFormDurationMin(String(latest.durationMin));
    setFormLeftDurMin(latest.leftDurationMin !== undefined ? String(latest.leftDurationMin) : '');
    setFormRightDurMin(latest.rightDurationMin !== undefined ? String(latest.rightDurationMin) : '');
    setFormVolumeMl(latest.volumeMl !== undefined ? String(latest.volumeMl) : '');
    setFormLeftVolMl(latest.leftVolumeMl !== undefined ? String(latest.leftVolumeMl) : '');
    setFormRightVolMl(latest.rightVolumeMl !== undefined ? String(latest.rightVolumeMl) : '');
    setFormStorage(latest.storageLocation || 'fridge');
    setFormAddToStash((latest.storageLocation || 'fridge') !== 'fed-fresh');
    setFormComfort(latest.comfortLevel || 'comfortable');
    setFormNotes(latest.notes || '');
    setFormNotice('Loaded values from your latest session with the current date & time.');
  };

  const handleSaveSessionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const durationMin = Math.max(0, Math.round(parseFloat(formDurationMin) || 0));
    const leftDurationMin = formLeftDurMin.trim() ? Math.max(0, Math.round(parseFloat(formLeftDurMin) || 0)) : undefined;
    const rightDurationMin = formRightDurMin.trim() ? Math.max(0, Math.round(parseFloat(formRightDurMin) || 0)) : undefined;
    const volumeMl = formVolumeMl.trim() ? Math.max(0, Math.round(parseFloat(formVolumeMl) || 0)) : undefined;
    const leftVolumeMl = formLeftVolMl.trim() ? Math.max(0, Math.round(parseFloat(formLeftVolMl) || 0)) : undefined;
    const rightVolumeMl = formRightVolMl.trim() ? Math.max(0, Math.round(parseFloat(formRightVolMl) || 0)) : undefined;

    if (sessionType === 'latch' && durationMin <= 0) {
      setFormError('Enter a latching duration greater than 0 minutes.');
      return;
    }
    if (sessionType === 'expression' && durationMin <= 0 && (!volumeMl || volumeMl <= 0)) {
      setFormError('Enter expression duration (min) or expressed volume (mL).');
      return;
    }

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
        volumeMl: sessionType === 'expression' ? volumeMl ?? 0 : undefined,
        leftVolumeMl: sessionType === 'expression' ? leftVolumeMl : undefined,
        rightVolumeMl: sessionType === 'expression' ? rightVolumeMl : undefined,
        storageLocation: sessionType === 'expression' ? formStorage : undefined,
        comfortLevel: formComfort,
        loggedBy: formLoggedBy.trim() || undefined,
        notes: formNotes.trim() || undefined,
      };

      if (editingSessionId) {
        const res = await updateBreastfeedingSession(editingSessionId, payload);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        resetSessionForm(false);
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
          const stashRes = await addMilkStashItem({
            expressedDate: payload.date,
            expressedTime: payload.time,
            initialVolumeMl: volumeMl ?? 0,
            remainingVolumeMl: volumeMl ?? 0,
            containerCount: 1,
            containerLabel: formStorage === 'freezer' || formStorage === 'deep-freezer' ? 'Storage Bag' : 'Bottle',
            location: formStorage,
            status: 'available',
            sourceSessionId: savedSession?.id,
            sourceMethod: formMethod,
            loggedBy: payload.loggedBy,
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

        resetSessionForm(true);
        setFormNotice(
          sessionType === 'expression' && formAddToStash && formStorage !== 'fed-fresh' && (volumeMl ?? 0) > 0
            ? `Expression logged & ${volumeMl} mL added to ${formatStorageLocationLabel(formStorage)} inventory.`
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
    if (!latchStartedAt) {
      setLatchStartedAt({ date: getCurrentDateStr(), time: getCurrentTimeStr() });
    }
    setLatchActiveSide((prev) => (prev === side ? null : side));
  };

  const resetLatchTimer = () => {
    setLatchActiveSide(null);
    setLatchLeftSec(0);
    setLatchRightSec(0);
    setLatchStartedAt(null);
    setTimerNotice(null);
  };

  const saveLatchTimerSession = async (copyToFormOnly = false) => {
    const totalSec = latchLeftSec + latchRightSec;
    if (totalSec <= 0) return;
    setLatchActiveSide(null);

    const leftMin = latchLeftSec > 0 ? Math.max(1, Math.round(latchLeftSec / 60)) : 0;
    const rightMin = latchRightSec > 0 ? Math.max(1, Math.round(latchRightSec / 60)) : 0;
    const totalMin = Math.max(1, leftMin + rightMin);
    const side: BreastSide = leftMin > 0 && rightMin > 0 ? 'both' : leftMin > 0 ? 'left' : 'right';
    const startDate = latchStartedAt?.date ?? getCurrentDateStr();
    const startTime = latchStartedAt?.time ?? getCurrentTimeStr();

    if (copyToFormOnly) {
      setEditingSessionId(null);
      setSessionType('latch');
      setFormDate(startDate);
      setFormTime(startTime);
      setFormSide(side);
      setFormDurationMin(String(totalMin));
      setFormLeftDurMin(leftMin > 0 ? String(leftMin) : '');
      setFormRightDurMin(rightMin > 0 ? String(rightMin) : '');
      setIsLogFormExpanded(true);
      resetLatchTimer();
      return;
    }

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
        comfortLevel: 'comfortable',
        loggedBy: formLoggedBy.trim() || 'Mama',
      });
      if (res.error) {
        setTimerNotice(res.error);
      } else {
        resetLatchTimer();
        setTimerNotice(`Saved ${totalMin}m latch session (${formatSideLabel(side)}).`);
      }
    } finally {
      setIsSavingTimer(false);
    }
  };

  const toggleExprTimer = () => {
    setTimerNotice(null);
    if (!exprStartedAt) {
      setExprStartedAt({ date: getCurrentDateStr(), time: getCurrentTimeStr() });
    }
    setExprRunning((r) => !r);
  };

  const resetExprTimer = () => {
    setExprRunning(false);
    setExprSec(0);
    setExprQuickMl('');
    setExprStartedAt(null);
    setTimerNotice(null);
  };

  const saveExprTimerSession = async (copyToFormOnly = false) => {
    const parsedMl = exprQuickMl.trim() ? Math.max(0, Math.round(parseFloat(exprQuickMl) || 0)) : 0;
    if (exprSec <= 0 && parsedMl <= 0) return;
    setExprRunning(false);

    const totalMin = exprSec > 0 ? Math.max(1, Math.round(exprSec / 60)) : 0;
    const startDate = exprStartedAt?.date ?? getCurrentDateStr();
    const startTime = exprStartedAt?.time ?? getCurrentTimeStr();

    if (copyToFormOnly) {
      setEditingSessionId(null);
      setSessionType('expression');
      setFormMethod(exprMethod);
      setFormSide(exprSide);
      setFormDate(startDate);
      setFormTime(startTime);
      setFormDurationMin(String(totalMin || 15));
      setFormVolumeMl(parsedMl > 0 ? String(parsedMl) : '');
      setFormStorage(exprQuickStorage);
      setFormAddToStash(exprQuickStorage !== 'fed-fresh');
      setIsLogFormExpanded(true);
      resetExprTimer();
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
        volumeMl: parsedMl,
        storageLocation: exprQuickStorage,
        comfortLevel: 'comfortable',
        loggedBy: formLoggedBy.trim() || 'Mama',
      });
      if (res.error) {
        setTimerNotice(res.error);
      } else {
        if (exprQuickStorage !== 'fed-fresh' && parsedMl > 0) {
          const stashRes = await addMilkStashItem({
            expressedDate: startDate,
            expressedTime: startTime,
            initialVolumeMl: parsedMl,
            remainingVolumeMl: parsedMl,
            containerCount: 1,
            containerLabel:
              exprQuickStorage === 'freezer' || exprQuickStorage === 'deep-freezer'
                ? 'Storage Bag'
                : 'Bottle',
            location: exprQuickStorage,
            status: 'available',
            sourceSessionId: res.session?.id,
            sourceMethod: exprMethod,
            loggedBy: formLoggedBy.trim() || 'Mama',
          });
          if (!stashRes.error && stashRes.item && res.session) {
            await updateBreastfeedingSession(res.session.id, { stashItemId: stashRes.item.id });
          }
        }
        resetExprTimer();
        setTimerNotice(
          parsedMl > 0 && exprQuickStorage !== 'fed-fresh'
            ? `Saved ${totalMin}m ${exprMethod} expression (${parsedMl} mL) & added to ${formatStorageLocationLabel(exprQuickStorage)}.`
            : `Saved ${totalMin}m ${exprMethod} expression${parsedMl > 0 ? ` (${parsedMl} mL)` : ''}.`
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
  const [stashDate, setStashDate] = useState<string>(getCurrentDateStr);
  const [stashTime, setStashTime] = useState<string>(getCurrentTimeStr);
  const [stashVolumeMl, setStashVolumeMl] = useState<string>('120');
  const [stashContainerCount, setStashContainerCount] = useState<string>('1');
  const [stashContainerLabel, setStashContainerLabel] = useState<string>('Storage Bag');
  const [stashLocation, setStashLocation] = useState<MilkStashLocation>('fridge');
  const [stashMethod, setStashMethod] = useState<ExpressionMethod>('pump');
  const [stashNotes, setStashNotes] = useState<string>('');
  const [stashFormError, setStashFormError] = useState<string | null>(null);
  const [isSavingStash, setIsSavingStash] = useState<boolean>(false);

  // Inline Use / Deduct & Move controls per stash row
  const [usingStashId, setUsingStashId] = useState<string | null>(null);
  const [useAmountMl, setUseAmountMl] = useState<string>('');
  const [useAlsoLogRoutine, setUseAlsoLogRoutine] = useState<boolean>(true);
  const [movingStashId, setMovingStashId] = useState<string | null>(null);
  const [confirmDeleteStashId, setConfirmDeleteStashId] = useState<string | null>(null);

  const enrichedStash = useMemo(() => {
    return activeMilkStashItems.map((item) => ({
      item,
      freshness: computeStashFreshness(item, nowMs),
    }));
  }, [activeMilkStashItems, nowMs]);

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
      byLoc[item.location].ml += vol;
      byLoc[item.location].count += cnt;
      if (item.status === 'thawing' || item.thawedAt) {
        byLoc[item.location].thawingCount += 1;
      }
      if (freshness.state === 'expired') {
        expiredCount += 1;
      } else {
        totalMl += vol;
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
    if (stashFilter === 'available') return activeStashEntries;
    if (stashFilter === 'use-soon') {
      return activeStashEntries.filter(
        ({ freshness }) => freshness.state === 'use-soon' || freshness.state === 'expired'
      );
    }
    return activeStashEntries.filter(({ item }) => item.location === stashFilter);
  }, [stashFilter, activeStashEntries, historyStashEntries]);

  const resetStashForm = () => {
    setEditingStashId(null);
    setStashDate(getCurrentDateStr());
    setStashTime(getCurrentTimeStr());
    setStashVolumeMl('120');
    setStashContainerCount('1');
    setStashContainerLabel('Storage Bag');
    setStashLocation('fridge');
    setStashMethod('pump');
    setStashNotes('');
    setStashFormError(null);
  };

  const openEditStash = (item: MilkStashItem) => {
    setEditingStashId(item.id);
    setStashDate(item.expressedDate);
    setStashTime(item.expressedTime);
    setStashVolumeMl(String(item.remainingVolumeMl));
    setStashContainerCount(String(item.containerCount ?? 1));
    setStashContainerLabel(item.containerLabel || 'Storage Bag');
    setStashLocation(item.location);
    setStashMethod(item.sourceMethod || 'pump');
    setStashNotes(item.notes || '');
    setStashFormError(null);
    setIsStashFormOpen(true);
  };

  const handleSaveStashBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setStashFormError(null);
    const vol = Math.round(parseFloat(stashVolumeMl) || 0);
    const cnt = Math.max(1, Math.round(parseFloat(stashContainerCount) || 1));
    if (vol <= 0) {
      setStashFormError('Enter a volume greater than 0 mL.');
      return;
    }

    setIsSavingStash(true);
    try {
      if (editingStashId) {
        const res = await updateMilkStashItem(editingStashId, {
          expressedDate: stashDate || getCurrentDateStr(),
          expressedTime: stashTime || getCurrentTimeStr(),
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerLabel: stashContainerLabel.trim() || 'Bottle',
          location: stashLocation,
          sourceMethod: stashMethod,
          notes: stashNotes.trim() || undefined,
        });
        if (res.error) {
          setStashFormError(res.error);
          return;
        }
      } else {
        const res = await addMilkStashItem({
          expressedDate: stashDate || getCurrentDateStr(),
          expressedTime: stashTime || getCurrentTimeStr(),
          initialVolumeMl: vol,
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerLabel: stashContainerLabel.trim() || 'Storage Bag',
          location: stashLocation,
          status: 'available',
          sourceMethod: stashMethod,
          loggedBy: formLoggedBy.trim() || 'Mama',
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
      Math.max(1, Math.round(parseFloat(useAmountMl) || item.remainingVolumeMl))
    );
    const nextRemaining = Math.max(0, item.remainingVolumeMl - deductMl);
    const isFullyUsed = nextRemaining <= 0;

    await updateMilkStashItem(item.id, {
      remainingVolumeMl: nextRemaining,
      status: isFullyUsed ? 'used' : item.status,
      usedAt: isFullyUsed ? new Date().toISOString() : item.usedAt,
    });

    if (useAlsoLogRoutine) {
      await addRoutineRecord({
        profile_id: activeProfile?.id ?? null,
        date: getCurrentDateStr(),
        time: getCurrentTimeStr(),
        emb_mL: deductMl,
        feeding_method: 'bottle',
        name: formLoggedBy.trim() || null,
        remark: `From ${formatStorageLocationLabel(item.location)} stash (${item.expressedDate})`,
      });
    }

    setUsingStashId(null);
    setUseAmountMl('');
  };

  const handleMoveStashLocation = async (item: MilkStashItem, targetLoc: MilkStashLocation) => {
    const movingFromFrozenToFridge =
      (item.location === 'freezer' || item.location === 'deep-freezer') &&
      (targetLoc === 'fridge' || targetLoc === 'room');

    await updateMilkStashItem(item.id, {
      location: targetLoc,
      status: movingFromFrozenToFridge ? 'thawing' : 'available',
      thawedAt: movingFromFrozenToFridge ? new Date().toISOString() : item.thawedAt,
    });
    setMovingStashId(null);
  };

  const handleDiscardStash = async (item: MilkStashItem) => {
    await updateMilkStashItem(item.id, {
      status: 'discarded',
      usedAt: new Date().toISOString(),
    });
  };

  // =========================================================================
  // Foldable Logged Sessions Table State
  // =========================================================================
  const [sessionFilter, setSessionFilter] = useState<SessionFilterMode>('all');
  const [isSessionTableExpanded, setIsSessionTableExpanded] = useState<boolean>(false);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  const filteredSessions = useMemo(() => {
    return activeBreastfeedingSessions.filter((s) => {
      if (sessionFilter === 'all') return true;
      if (sessionFilter === 'expression') return s.sessionType === 'expression';
      if (sessionFilter === 'latch') return s.sessionType === 'latch';
      if (sessionFilter === 'pump') return s.sessionType === 'expression' && s.method !== 'hand';
      if (sessionFilter === 'hand') return s.sessionType === 'expression' && s.method === 'hand';
      return true;
    });
  }, [activeBreastfeedingSessions, sessionFilter]);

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
  const visibleSessionRows = isSessionTableExpanded
    ? filteredSessions
    : filteredSessions.slice(0, foldedLogLimit);

  return (
    <div className="space-y-6">
      {/* Header Card — harmonized with RoutineView */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shadow-2xs shrink-0">
              <Heart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-stone-900 dark:text-white">
                Breastfeeding &amp; Expression
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Pump &amp; hand expression, latching timers, and breastmilk storage inventory
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            {/* Live Telemetry Stack (Next Expression / Last Expression / Last Latch) */}
            <div className="flex flex-col items-start md:items-end gap-0.5 select-none">
              {/* Row 1: Next Expression */}
              <div className="inline-flex items-center gap-1.5 text-xs tabular-nums">
                <Clock
                  className={`w-3.5 h-3.5 shrink-0 ${
                    nextExpressionStatus.isDue
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-sky-600 dark:text-sky-300'
                  }`}
                />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Next Expression
                </span>
                <span
                  className={`font-mono font-bold whitespace-nowrap ${
                    nextExpressionStatus.isDue
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  {nextExpressionStatus.nextTimeLabel}
                </span>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span
                  className={`text-[11px] font-mono font-semibold whitespace-nowrap ${
                    nextExpressionStatus.isDue
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {nextExpressionStatus.countdownLabel}
                </span>
              </div>

              {/* Row 2: Last Expression */}
              {latestExpression && (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                    Last Expression
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                    {latestExpression.date === getCurrentDateStr()
                      ? latestExpression.time
                      : `${latestExpression.date.slice(5)} ${latestExpression.time}`}
                  </span>
                  <span className="text-stone-300 dark:text-stone-600">·</span>
                  <span className="font-mono font-semibold text-stone-700 dark:text-stone-300 whitespace-nowrap">
                    {latestExpression.volumeMl ? `${latestExpression.volumeMl} mL` : `${latestExpression.durationMin}m`}
                  </span>
                  <span className="text-stone-400 dark:text-stone-500 whitespace-nowrap">
                    {latestExpression.method === 'hand' ? 'Hand' : 'Pump'}
                  </span>
                  {nextExpressionStatus.lastElapsedLabel && (
                    <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500 whitespace-nowrap">
                      ({nextExpressionStatus.lastElapsedLabel})
                    </span>
                  )}
                </div>
              )}

              {/* Row 3: Last Latch */}
              {lastLatchInfo && (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                    Last Latch
                  </span>
                  <span className="font-mono font-semibold text-stone-700 dark:text-stone-300 whitespace-nowrap">
                    {lastLatchInfo.timeLabel}
                  </span>
                  <span className="text-stone-300 dark:text-stone-600">·</span>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                    {lastLatchInfo.durationMin}m {lastLatchInfo.sideLabel}
                  </span>
                  <span className="text-stone-300 dark:text-stone-600">·</span>
                  <span className="text-stone-600 dark:text-stone-300 whitespace-nowrap">
                    Next: <strong className="text-stone-900 dark:text-white">{lastLatchInfo.nextSide}</strong>
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsStorageGuideOpen(true)}
                className="px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Beaker className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Storage Guide</span>
              </button>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(true)}
                className="px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Schedule</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Session Timer Card (Latching L/R Stopwatch & Expression Stopwatch) */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Timer className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                Live Session Timer
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Track active latching per side or time a hand/pump expression session
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
            <button
              type="button"
              onClick={() => setTimerMode('latch')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                timerMode === 'latch'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              Latching Timer
            </button>
            <button
              type="button"
              onClick={() => setTimerMode('expression')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                timerMode === 'expression'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              Expression Timer
            </button>
          </div>
        </div>

        {timerMode === 'latch' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            {/* Left & Right Independent Breast Buttons */}
            <div className="md:col-span-7 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => toggleLatchSide('left')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  latchActiveSide === 'left'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-600'
                    : 'bg-stone-50/70 dark:bg-stone-800/40 border-stone-200 dark:border-stone-700 hover:border-amber-300 dark:hover:border-amber-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Left Side
                    {lastLatchInfo?.nextSide === 'Left' && latchLeftSec === 0 && latchRightSec === 0 && (
                      <span className="ml-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        · Suggested
                      </span>
                    )}
                  </span>
                  {latchActiveSide === 'left' ? (
                    <Pause className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Play className="w-4 h-4 text-stone-500 dark:text-stone-400" />
                  )}
                </div>
                <div className="mt-2 text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatTimerClock(latchLeftSec)}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  {latchActiveSide === 'left' ? 'Timing left · tap to pause' : 'Tap to start left'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => toggleLatchSide('right')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  latchActiveSide === 'right'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-600'
                    : 'bg-stone-50/70 dark:bg-stone-800/40 border-stone-200 dark:border-stone-700 hover:border-amber-300 dark:hover:border-amber-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Right Side
                    {lastLatchInfo?.nextSide === 'Right' && latchLeftSec === 0 && latchRightSec === 0 && (
                      <span className="ml-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        · Suggested
                      </span>
                    )}
                  </span>
                  {latchActiveSide === 'right' ? (
                    <Pause className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Play className="w-4 h-4 text-stone-500 dark:text-stone-400" />
                  )}
                </div>
                <div className="mt-2 text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatTimerClock(latchRightSec)}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  {latchActiveSide === 'right' ? 'Timing right · tap to pause' : 'Tap to start right'}
                </div>
              </button>
            </div>

            {/* Total & Finish Actions */}
            <div className="md:col-span-5 flex flex-col justify-between gap-3 md:pl-4 md:border-l border-stone-100 dark:border-stone-800">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  Total Latch Time
                </span>
                <span className="text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatTimerClock(latchLeftSec + latchRightSec)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={latchLeftSec + latchRightSec === 0 || isSavingTimer}
                  onClick={() => void saveLatchTimerSession(false)}
                  className="flex-1 px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingTimer ? 'Saving...' : 'Finish & Save'}</span>
                </button>
                <button
                  type="button"
                  disabled={latchLeftSec + latchRightSec === 0}
                  onClick={() => void saveLatchTimerSession(true)}
                  className="px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Edit in Form
                </button>
                <button
                  type="button"
                  disabled={latchLeftSec + latchRightSec === 0}
                  onClick={resetLatchTimer}
                  className="p-2 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200 dark:border-stone-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  aria-label="Reset latch timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            {/* Expression Timer Controls */}
            <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/40">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="inline-flex p-0.5 rounded-lg bg-stone-200/70 dark:bg-stone-700/70">
                    {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setExprMethod(m.value)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          exprMethod === m.value
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                            : 'text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        {m.value === 'pump' ? 'Pump' : 'Hand'}
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex p-0.5 rounded-lg bg-stone-200/70 dark:bg-stone-700/70">
                    {APP_CONFIG.breastfeeding.breastSides.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setExprSide(s.value)}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          exprSide === s.value
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                            : 'text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatTimerClock(exprSec)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleExprTimer}
                  className={`px-4 py-2.5 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer ${
                    exprRunning
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {exprRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{exprRunning ? 'Pause' : exprSec > 0 ? 'Resume' : 'Start'}</span>
                </button>
                <button
                  type="button"
                  disabled={exprSec === 0 && !exprQuickMl}
                  onClick={resetExprTimer}
                  className="p-2.5 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  aria-label="Reset expression timer"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quick Volume & Storage Destination on Finish */}
            <div className="md:col-span-6 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Volume (mL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={exprQuickMl}
                    onChange={(e) => setExprQuickMl(e.target.value)}
                    placeholder="e.g. 120"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Store In
                  </label>
                  <select
                    value={exprQuickStorage}
                    onChange={(e) => setExprQuickStorage(e.target.value as MilkStorageLocation)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  >
                    {APP_CONFIG.breastfeeding.storageLocations.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={(exprSec === 0 && !exprQuickMl.trim()) || isSavingTimer}
                  onClick={() => void saveExprTimerSession(false)}
                  className="flex-1 px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {isSavingTimer
                      ? 'Saving...'
                      : exprQuickStorage !== 'fed-fresh' && exprQuickMl.trim()
                        ? 'Save & Add to Stash'
                        : 'Finish & Save'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={exprSec === 0 && !exprQuickMl.trim()}
                  onClick={() => void saveExprTimerSession(true)}
                  className="px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Edit in Form
                </button>
              </div>
            </div>
          </div>
        )}

        {timerNotice && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{timerNotice}</span>
            <button
              type="button"
              onClick={() => setTimerNotice(null)}
              className="text-emerald-700 dark:text-emerald-300 hover:opacity-80 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Foldable Log / Edit Breastfeeding Session Form — matches RoutineView */}
      <form
        onSubmit={handleSaveSessionForm}
        className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
      >
        <button
          type="button"
          onClick={() => setIsLogFormExpanded((prev) => !prev)}
          aria-expanded={isLogFormExpanded}
          className={`w-full p-5 md:p-6 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer ${
            isLogFormExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
              <Plus className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {editingSessionId ? 'Edit Breastfeeding Session' : 'Log Breastfeeding Session'}
              </span>
            </h3>
            {activeProfile && (
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 whitespace-nowrap">
                · Profile: {activeProfile.name}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 shrink-0">
            <span className="hidden sm:inline">{isLogFormExpanded ? 'Fold' : 'Expand'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isLogFormExpanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {isLogFormExpanded && (
          <div className="p-5 md:p-6 space-y-4">
            {/* Session Type Segmented Toggle + Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => setSessionType('expression')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sessionType === 'expression'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  Expression (Pump / Hand)
                </button>
                <button
                  type="button"
                  onClick={() => setSessionType('latch')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sessionType === 'latch'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  Direct Latching
                </button>
              </div>

              {(activeBreastfeedingSessions.length > 0 || editingSessionId) && (
                <div className="flex flex-wrap items-center gap-2">
                  {activeBreastfeedingSessions[0] && (
                    <>
                      <button
                        type="button"
                        onClick={handleRetrieveLastSession}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Retrieve Last</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runWithEditAuth(() => loadSessionIntoForm(activeBreastfeedingSessions[0]))
                        }
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Edit Last</span>
                      </button>
                    </>
                  )}
                  {editingSessionId && (
                    <button
                      type="button"
                      onClick={() => resetSessionForm(false)}
                      className="px-2 py-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel edit</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {formNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                <span>{formNotice}</span>
                <button
                  type="button"
                  onClick={() => setFormNotice(null)}
                  className="text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Common Date / Time / Logged By */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Logged By
                </label>
                <input
                  type="text"
                  value={formLoggedBy}
                  onChange={(e) => setFormLoggedBy(e.target.value)}
                  placeholder="e.g. Mama"
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  value={formTime}
                  onChange={(e) => setFormTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            {sessionType === 'expression' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Expression Method
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setFormMethod(m.value)}
                          className={`py-2 px-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                            formMethod === m.value
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {m.value === 'pump' ? 'Pump' : 'Hand'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Breast Side
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {APP_CONFIG.breastfeeding.breastSides.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => setFormSide(s.value)}
                          className={`py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                            formSide === s.value
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Duration (min)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formDurationMin}
                      onChange={(e) => setFormDurationMin(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Total Volume (mL)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={formVolumeMl}
                      onChange={(e) => setFormVolumeMl(e.target.value)}
                      placeholder="e.g. 120"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Left Volume (mL, opt.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formLeftVolMl}
                      onChange={(e) => handleLeftVolChange(e.target.value)}
                      placeholder="e.g. 60"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Right Volume (mL, opt.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formRightVolMl}
                      onChange={(e) => handleRightVolChange(e.target.value)}
                      placeholder="e.g. 60"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Storage Destination
                    </label>
                    <select
                      value={formStorage}
                      onChange={(e) => {
                        const val = e.target.value as MilkStorageLocation;
                        setFormStorage(val);
                        setFormAddToStash(val !== 'fed-fresh');
                      }}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    >
                      {APP_CONFIG.breastfeeding.storageLocations.map((loc) => (
                        <option key={loc.value} value={loc.value}>
                          {loc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Breast Comfort
                    </label>
                    <select
                      value={formComfort}
                      onChange={(e) => setFormComfort(e.target.value as BreastComfortLevel)}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    >
                      {APP_CONFIG.breastfeeding.comfortLevels.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!editingSessionId && (
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    {formStorage !== 'fed-fresh' && (
                      <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formAddToStash}
                          onChange={(e) => setFormAddToStash(e.target.checked)}
                          className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Add expressed milk directly to Storage Inventory</span>
                      </label>
                    )}
                    {formStorage === 'fed-fresh' && (
                      <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formAlsoLogRoutine}
                          onChange={(e) => setFormAlsoLogRoutine(e.target.checked)}
                          className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Also log fresh EBM bottle in Routine tab</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Breast Side
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {APP_CONFIG.breastfeeding.breastSides.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => setFormSide(s.value)}
                          className={`py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                            formSide === s.value
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Total Duration (min)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={formDurationMin}
                      onChange={(e) => setFormDurationMin(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Left Side (min, opt.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formLeftDurMin}
                      onChange={(e) => handleLeftDurChange(e.target.value)}
                      placeholder="e.g. 10"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Right Side (min, opt.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formRightDurMin}
                      onChange={(e) => handleRightDurChange(e.target.value)}
                      placeholder="e.g. 10"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Breast Comfort
                    </label>
                    <select
                      value={formComfort}
                      onChange={(e) => setFormComfort(e.target.value as BreastComfortLevel)}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    >
                      {APP_CONFIG.breastfeeding.comfortLevels.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!editingSessionId && (
                    <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer sm:mt-4">
                      <input
                        type="checkbox"
                        checked={formAlsoLogRoutine}
                        onChange={(e) => setFormAlsoLogRoutine(e.target.checked)}
                        className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Also log latching duration in Routine tab</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Notes + Submit */}
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Remark / Notes
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional notes (e.g. let-down timing, flange size, sleepy latch)"
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingForm}
                className="px-5 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {editingSessionId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>
                  {isSavingForm
                    ? 'Saving...'
                    : editingSessionId
                      ? 'Update Session'
                      : 'Save Session'}
                </span>
              </button>
            </div>

            {formError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
            )}
          </div>
        )}
      </form>

      {/* Breastmilk Storage & Inventory Card */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="p-5 md:p-6 space-y-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Snowflake className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                  Breastmilk Storage &amp; Inventory
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                  Available fresh stash:{' '}
                  <strong className="font-mono text-stone-800 dark:text-stone-200">
                    {stashTotals.totalMl} mL
                  </strong>{' '}
                  · {stashTotals.totalContainers} container{stashTotals.totalContainers === 1 ? '' : 's'} (FIFO order)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isStashFormOpen && !editingStashId) {
                    setIsStashFormOpen(false);
                  } else {
                    resetStashForm();
                    setIsStashFormOpen(true);
                  }
                }}
                className="px-3.5 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stash Batch</span>
              </button>
            </div>
          </div>

          {/* 4-Location Inventory Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                {
                  key: 'room' as const,
                  label: 'Room Temp',
                  limit: '4h max',
                  icon: Thermometer,
                  accent: 'text-amber-700 dark:text-amber-300',
                },
                {
                  key: 'fridge' as const,
                  label: 'Fridge',
                  limit: '4d max',
                  icon: Droplets,
                  accent: 'text-emerald-700 dark:text-emerald-300',
                },
                {
                  key: 'freezer' as const,
                  label: 'Freezer',
                  limit: '6m optimal',
                  icon: Snowflake,
                  accent: 'text-sky-700 dark:text-sky-300',
                },
                {
                  key: 'deep-freezer' as const,
                  label: 'Deep Freezer',
                  limit: '12m max',
                  icon: Archive,
                  accent: 'text-indigo-700 dark:text-indigo-300',
                },
              ] as const
            ).map(({ key, label, limit, icon: Icon, accent }) => {
              const stat = stashTotals.byLoc[key];
              const isSelected = stashFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStashFilter((prev) => (prev === key ? 'available' : key))}
                  className={`rounded-2xl border px-3.5 py-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/25'
                      : 'border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="font-semibold text-stone-800 dark:text-stone-200 inline-flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 ${accent}`} />
                      {label}
                    </span>
                    <span className="font-mono text-[10px]">{limit}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-xl font-black font-mono text-stone-900 dark:text-white">
                      {stat.ml} <span className="text-[11px] font-semibold text-stone-500">mL</span>
                    </span>
                    <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                      {stat.count}x
                      {stat.thawingCount > 0 ? ` · ${stat.thawingCount} thawed` : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Expiring / Expired FIFO Alert Banner */}
          {(stashTotals.useSoonCount > 0 || stashTotals.expiredCount > 0) && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {stashTotals.expiredCount > 0 && (
                    <strong>
                      {stashTotals.expiredCount} expired batch{stashTotals.expiredCount === 1 ? '' : 'es'}
                    </strong>
                  )}
                  {stashTotals.expiredCount > 0 && stashTotals.useSoonCount > 0 && ' · '}
                  {stashTotals.useSoonCount > 0 && (
                    <strong>
                      {stashTotals.useSoonCount} batch{stashTotals.useSoonCount === 1 ? '' : 'es'} expiring soon
                    </strong>
                  )}{' '}
                  — prioritize oldest batches first (FIFO).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStashFilter('use-soon')}
                className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap"
              >
                Show priority batches
              </button>
            </div>
          )}

          {/* Inline Add / Edit Stash Batch Form */}
          {isStashFormOpen && (
            <form
              onSubmit={handleSaveStashBatch}
              className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                  {editingStashId ? 'Edit Stash Batch' : 'Add Breastmilk Stash Batch'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsStashFormOpen(false);
                    resetStashForm();
                  }}
                  className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Date
                  </label>
                  <input
                    type="date"
                    value={stashDate}
                    onChange={(e) => setStashDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Time
                  </label>
                  <input
                    type="time"
                    value={stashTime}
                    onChange={(e) => setStashTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Volume (mL)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={stashVolumeMl}
                    onChange={(e) => setStashVolumeMl(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Containers
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={stashContainerCount}
                    onChange={(e) => setStashContainerCount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Location
                  </label>
                  <select
                    value={stashLocation}
                    onChange={(e) => setStashLocation(e.target.value as MilkStashLocation)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  >
                    {APP_CONFIG.breastfeeding.stashLocations.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Label
                  </label>
                  <input
                    type="text"
                    value={stashContainerLabel}
                    onChange={(e) => setStashContainerLabel(e.target.value)}
                    placeholder="e.g. Bag #4"
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  value={stashNotes}
                  onChange={(e) => setStashNotes(e.target.value)}
                  placeholder="Optional batch note (e.g. morning pump, hindmilk-rich)"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                />
                <button
                  type="submit"
                  disabled={isSavingStash}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isSavingStash ? 'Saving...' : editingStashId ? 'Update Batch' : 'Save Batch'}
                </button>
              </div>
              {stashFormError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{stashFormError}</p>
              )}
            </form>
          )}
        </div>

        {/* Inventory Filter & Expand Bar */}
        <div className="px-5 py-3 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
            {(
              [
                { value: 'available', label: `Available (${activeStashEntries.length})` },
                {
                  value: 'use-soon',
                  label: `Priority (${stashTotals.useSoonCount + stashTotals.expiredCount})`,
                },
                { value: 'room', label: 'Room' },
                { value: 'fridge', label: 'Fridge' },
                { value: 'freezer', label: 'Freezer' },
                { value: 'deep-freezer', label: 'Deep' },
                { value: 'history', label: `Used / Discarded (${historyStashEntries.length})` },
              ] as Array<{ value: StashFilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStashFilter(tab.value)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  stashFilter === tab.value
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredStashEntries.length > foldedLogLimit && (
            <button
              type="button"
              onClick={() => setIsStashTableExpanded((prev) => !prev)}
              aria-expanded={isStashTableExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isStashTableExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isStashTableExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>

        {/* Inventory Table */}
        {filteredStashEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
            {stashFilter === 'history'
              ? 'No used or discarded batches yet.'
              : 'No milk stash batches in this view. Log an expression session or click Add Stash Batch above.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[11px] font-semibold">
                  <th className="py-3 px-4">Expressed</th>
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Volume</th>
                  <th className="py-3 px-4">Freshness / Status</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {visibleStashRows.map(({ item, freshness }) => {
                  const isActive = item.status === 'available' || item.status === 'thawing';
                  const isUsing = usingStashId === item.id;
                  const isMoving = movingStashId === item.id;
                  const isConfirmDelete = confirmDeleteStashId === item.id;

                  return (
                    <React.Fragment key={item.id}>
                      <tr className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white tabular-nums">
                          <span>{item.expressedDate}</span>
                          {item.expressedTime && (
                            <span className="ml-1.5 font-mono text-[11px] text-stone-500 dark:text-stone-400 font-normal">
                              {item.expressedTime.slice(0, 5)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-stone-800 dark:text-stone-200">
                            {item.containerLabel || 'Batch'}
                          </span>
                          <span className="text-stone-400 dark:text-stone-500 ml-1.5 font-mono text-[11px]">
                            ×{item.containerCount ?? 1}
                            {item.sourceMethod ? ` · ${item.sourceMethod === 'hand' ? 'Hand' : 'Pump'}` : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-semibold text-stone-700 dark:text-stone-200">
                          {formatStorageLocationLabel(item.location)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {item.remainingVolumeMl} mL
                          {item.remainingVolumeMl !== item.initialVolumeMl && (
                            <span className="text-[10px] font-normal text-stone-400 dark:text-stone-500 ml-1">
                              / {item.initialVolumeMl}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          {isActive ? (
                            <span
                              className={`font-semibold ${
                                freshness.state === 'expired'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : freshness.state === 'use-soon'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {freshness.label}
                              <span className="font-mono font-normal text-stone-500 dark:text-stone-400 ml-1.5">
                                · {freshness.detail}
                              </span>
                            </span>
                          ) : (
                            <span className="text-stone-500 dark:text-stone-400 font-semibold">
                              {item.status === 'used' ? 'Used' : 'Discarded'}
                              {item.usedAt && (
                                <span className="font-mono font-normal ml-1.5 text-[11px]">
                                  · {item.usedAt.slice(0, 10)}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[180px]">
                          <RemarkTooltipCell remark={item.notes || null} label="Notes" />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isActive && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMovingStashId(null);
                                    setUsingStashId(isUsing ? null : item.id);
                                    setUseAmountMl(String(item.remainingVolumeMl));
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors cursor-pointer"
                                >
                                  Use
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUsingStashId(null);
                                    setMovingStashId(isMoving ? null : item.id);
                                  }}
                                  className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                                  title="Move location / Thaw"
                                  aria-label="Move storage location"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => runWithEditAuth(() => openEditStash(item))}
                              className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                              title="Edit batch (requires bae_Key)"
                              aria-label="Edit batch"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {isConfirmDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void deleteMilkStashItem(item.id);
                                    setConfirmDeleteStashId(null);
                                  }}
                                  className="px-2 py-1 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteStashId(null)}
                                  className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                                  aria-label="Cancel delete"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteStashId(item.id)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                aria-label="Delete batch"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Inline Use / Deduct Bar */}
                      {isUsing && (
                        <tr className="bg-emerald-50/50 dark:bg-emerald-950/20">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Use from batch:
                                </span>
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min="1"
                                    max={item.remainingVolumeMl}
                                    value={useAmountMl}
                                    onChange={(e) => setUseAmountMl(e.target.value)}
                                    className="w-20 px-2.5 py-1 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <span className="text-xs text-stone-500">
                                    / {item.remainingVolumeMl} mL
                                  </span>
                                </div>
                                <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={useAlsoLogRoutine}
                                    onChange={(e) => setUseAlsoLogRoutine(e.target.checked)}
                                    className="rounded border-stone-300 text-emerald-600"
                                  />
                                  <span>Log fed EBM to Routine tab</span>
                                </label>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleDiscardStash(item)}
                                  className="px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-lg cursor-pointer"
                                >
                                  Mark Discarded
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setUsingStashId(null)}
                                  className="px-2.5 py-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmUseStash(item)}
                                  className="px-3 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                                >
                                  Confirm Use
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Inline Move / Thaw Bar */}
                      {isMoving && (
                        <tr className="bg-sky-50/50 dark:bg-sky-950/20">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Move batch to:
                                </span>
                                {APP_CONFIG.breastfeeding.stashLocations.map((loc) => {
                                  const isCurrent = item.location === loc.value;
                                  const willThaw =
                                    (item.location === 'freezer' || item.location === 'deep-freezer') &&
                                    loc.value === 'fridge';
                                  return (
                                    <button
                                      key={loc.value}
                                      type="button"
                                      disabled={isCurrent}
                                      onClick={() => void handleMoveStashLocation(item, loc.value)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-sky-400 text-stone-800 dark:text-stone-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      {willThaw ? 'Thaw in Fridge (24h)' : loc.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() => setMovingStashId(null)}
                                className="px-2.5 py-1 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                              >
                                Close
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filteredStashEntries.length > foldedLogLimit && !isStashTableExpanded && (
          <button
            type="button"
            onClick={() => setIsStashTableExpanded(true)}
            className="w-full py-2.5 px-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              Expand all {filteredStashEntries.length} batches (+
              {filteredStashEntries.length - foldedLogLimit} more)
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Expression & Latching Interactive Trend Charts */}
      <BreastfeedingTrendCharts
        sessions={activeBreastfeedingSessions}
        schedule={breastfeedingSchedule}
      />

      {/* Foldable Logged Breastfeeding Sessions Table (last 5 before Expand) */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Logged Breastfeeding Sessions ({filteredSessions.length})
            </h3>
            {filteredSessions.length > foldedLogLimit && !isSessionTableExpanded && (
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {filteredSessions.length} entries
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs">
              <Filter className="w-3.5 h-3.5 text-stone-400" />
              <select
                aria-label="Filter breastfeeding sessions"
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value as SessionFilterMode)}
                className="bg-transparent text-stone-700 dark:text-stone-200 font-semibold focus:outline-hidden cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-stone-900">All Sessions</option>
                <option value="expression" className="bg-white dark:bg-stone-900">Expression Only</option>
                <option value="pump" className="bg-white dark:bg-stone-900">Pump Only</option>
                <option value="hand" className="bg-white dark:bg-stone-900">Hand Expression Only</option>
                <option value="latch" className="bg-white dark:bg-stone-900">Latching Only</option>
              </select>
            </div>

            {filteredSessions.length > foldedLogLimit && (
              <button
                type="button"
                onClick={() => setIsSessionTableExpanded((prev) => !prev)}
                aria-expanded={isSessionTableExpanded}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                <span>{isSessionTableExpanded ? 'Fold' : 'Expand'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isSessionTableExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
            No breastfeeding or expression sessions logged yet. Start a live timer or log a session above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[11px] font-semibold">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Type &amp; Method</th>
                  <th className="py-3 px-4">Side</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Volume</th>
                  <th className="py-3 px-4">Storage</th>
                  <th className="py-3 px-4">Comfort</th>
                  <th className="py-3 px-4">Remark</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {visibleSessionRows.map((s) => {
                  const isConfirmDelete = confirmDeleteSessionId === s.id;
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white tabular-nums">
                        <span>{s.date}</span>
                        {s.time && (
                          <span className="ml-1.5 font-mono text-[11px] text-stone-500 dark:text-stone-400 font-normal">
                            {s.time.slice(0, 5)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {s.sessionType === 'expression' ? (
                          <span
                            className={
                              s.method === 'hand'
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }
                          >
                            {s.method === 'hand' ? 'Hand Expression' : 'Pump Expression'}
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300">Direct Latch</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{formatSideLabel(s.side)}</td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                        {s.durationMin > 0 ? `${s.durationMin}m` : '—'}
                        {s.sessionType === 'latch' &&
                          (s.leftDurationMin !== undefined || s.rightDurationMin !== undefined) && (
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 ml-1">
                              (L{s.leftDurationMin ?? 0}/R{s.rightDurationMin ?? 0})
                            </span>
                          )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {s.sessionType === 'expression' && s.volumeMl !== undefined
                          ? `${s.volumeMl} mL`
                          : '—'}
                        {s.sessionType === 'expression' &&
                          (s.leftVolumeMl !== undefined || s.rightVolumeMl !== undefined) && (
                            <span className="text-[10px] font-normal text-stone-400 dark:text-stone-500 ml-1">
                              (L{s.leftVolumeMl ?? 0}/R{s.rightVolumeMl ?? 0})
                            </span>
                          )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {s.sessionType === 'expression'
                          ? formatStorageLocationLabel(s.storageLocation)
                          : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-stone-500 dark:text-stone-400">
                        {formatComfortLabel(s.comfortLevel)}
                      </td>
                      <td className="py-3 px-4 max-w-[180px]">
                        <RemarkTooltipCell remark={s.notes || null} label="Notes" />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => runWithEditAuth(() => loadSessionIntoForm(s))}
                            className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                            title="Edit session (requires bae_Key)"
                            aria-label="Edit session"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {isConfirmDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteBreastfeedingSession(s.id);
                                  setConfirmDeleteSessionId(null);
                                }}
                                className="px-2 py-1 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSessionId(null)}
                                className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                                aria-label="Cancel delete"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSessionId(s.id)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              aria-label="Delete session"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filteredSessions.length > foldedLogLimit && !isSessionTableExpanded && (
          <button
            type="button"
            onClick={() => setIsSessionTableExpanded(true)}
            className="w-full py-2.5 px-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              Expand all {filteredSessions.length} entries (+
              {filteredSessions.length - foldedLogLimit} more)
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Expression Schedule Configuration Modal */}
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setIsScheduleModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 w-full max-w-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                  Expression Schedule &amp; Daily Goals
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expression Interval (hours)
                  </label>
                  <input
                    type="number"
                    min={APP_CONFIG.breastfeeding.intervalHoursBounds.min}
                    max={APP_CONFIG.breastfeeding.intervalHoursBounds.max}
                    step={APP_CONFIG.breastfeeding.intervalHoursBounds.step}
                    value={breastfeedingSchedule.intervalHours}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      const { min, max } = APP_CONFIG.breastfeeding.intervalHoursBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        updateBreastfeedingSchedule({ intervalHours: val });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    First Session Time
                  </label>
                  <input
                    type="time"
                    value={breastfeedingSchedule.firstSessionTime}
                    onChange={(e) =>
                      updateBreastfeedingSchedule({
                        firstSessionTime:
                          e.target.value || APP_CONFIG.breastfeeding.defaultSchedule.firstSessionTime,
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Daily Sessions Target
                  </label>
                  <input
                    type="number"
                    min={APP_CONFIG.breastfeeding.sessionsTargetBounds.min}
                    max={APP_CONFIG.breastfeeding.sessionsTargetBounds.max}
                    step={APP_CONFIG.breastfeeding.sessionsTargetBounds.step}
                    value={breastfeedingSchedule.dailySessionsTarget}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const { min, max } = APP_CONFIG.breastfeeding.sessionsTargetBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        updateBreastfeedingSchedule({ dailySessionsTarget: val });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Daily Output Goal (mL)
                  </label>
                  <input
                    type="number"
                    min={APP_CONFIG.breastfeeding.volumeTargetBounds.min}
                    max={APP_CONFIG.breastfeeding.volumeTargetBounds.max}
                    step={APP_CONFIG.breastfeeding.volumeTargetBounds.step}
                    value={breastfeedingSchedule.dailyVolumeTargetMl}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const { min, max } = APP_CONFIG.breastfeeding.volumeTargetBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        updateBreastfeedingSchedule({ dailyVolumeTargetMl: val });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                  Default Expression Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => {
                        updateBreastfeedingSchedule({ preferredMethod: m.value });
                        setExprMethod(m.value);
                        setFormMethod(m.value);
                      }}
                      className={`py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                        breastfeedingSchedule.preferredMethod === m.value
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                <div className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                  Suggested 24-Hour Schedule Slots
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-mono font-bold text-stone-800 dark:text-stone-200 tabular-nums">
                  {dailyScheduleSlots.map((slot, i) => (
                    <span key={`${slot}-${i}`}>
                      {slot}
                      {i < dailyScheduleSlots.length - 1 && (
                        <span className="ml-3 text-stone-300 dark:text-stone-600 font-normal">·</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Breastmilk Storage & Freshness Reference Modal */}
      {isStorageGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setIsStorageGuideOpen(false)}
        >
          <div
            className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 w-full max-w-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Beaker className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                  Breastmilk Storage &amp; Freshness Reference (CDC / AAP)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsStorageGuideOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                      <th className="py-2.5 px-3.5">Storage Location</th>
                      <th className="py-2.5 px-3.5">Freshly Expressed</th>
                      <th className="py-2.5 px-3.5">Previously Frozen (Thawed)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                    <tr>
                      <td className="py-2.5 px-3.5 font-semibold text-stone-900 dark:text-white">
                        Room Temp (&le; 25°C / 77°F)
                      </td>
                      <td className="py-2.5 px-3.5 font-mono">Up to 4 hours</td>
                      <td className="py-2.5 px-3.5 font-mono">1 – 2 hours</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-semibold text-stone-900 dark:text-white">
                        Refrigerator (4°C / 40°F)
                      </td>
                      <td className="py-2.5 px-3.5 font-mono">Up to 4 days</td>
                      <td className="py-2.5 px-3.5 font-mono">Up to 24 hours</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-semibold text-stone-900 dark:text-white">
                        Standard Freezer (-18°C / 0°F)
                      </td>
                      <td className="py-2.5 px-3.5 font-mono">Best within 6 months</td>
                      <td className="py-2.5 px-3.5 text-rose-600 dark:text-rose-400 font-semibold">
                        Never refreeze
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-semibold text-stone-900 dark:text-white">
                        Deep Freezer (-20°C / -4°F)
                      </td>
                      <td className="py-2.5 px-3.5 font-mono">Up to 12 months</td>
                      <td className="py-2.5 px-3.5 text-rose-600 dark:text-rose-400 font-semibold">
                        Never refreeze
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="space-y-1.5 text-[11px] text-stone-600 dark:text-stone-300">
                <p>
                  <strong className="text-stone-900 dark:text-white">FIFO Rotation:</strong>{' '}
                  Always thaw and feed the oldest milk first. Moving a frozen batch to Fridge in the inventory automatically starts the 24-hour thawed countdown.
                </p>
                <p>
                  <strong className="text-stone-900 dark:text-white">Safe Warming:</strong>{' '}
                  Swirl gently rather than shaking; warm in lukewarm water and avoid microwaving. Leftover milk from a feed should be used within 2 hours.
                </p>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsStorageGuideOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* bae_Key Edit Auth Modal */}
      <EditAuthModal
        isOpen={Boolean(pendingAuthAction)}
        title="Authenticate to Edit Breastfeeding Record"
        description="Enter your bae_Key passkey to edit existing breastfeeding sessions or milk stash batches."
        onClose={() => setPendingAuthAction(null)}
        onAuthenticated={() => {
          unlockEditing();
          const action = pendingAuthAction;
          setPendingAuthAction(null);
          if (action) action();
        }}
      />
    </div>
  );
};
