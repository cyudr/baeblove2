import { OlderHistoryNote } from '../common/OlderHistoryNote';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuickLogIntent } from '../../lib/quickLogIntent';
import { useRecordEditIntent } from '../../lib/recordEditIntent';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { CaregiverFilter } from '../common/CaregiverFilter';
import {
  AlarmClock,
  ArrowRightLeft,
  Beaker,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  Lock,
  Minus,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  Trash2,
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
import { RemarkTooltipCell } from '../common/RemarkTooltipCell';
import { BreastfeedingTrendCharts } from '../charts/BreastfeedingTrendCharts';
import { NursingInsights } from '../charts/NursingInsights';
import { StashPlanner } from './nursing/StashPlanner';
import { PowerPumpCourseLine, PowerPumpRunBanner, PowerPumpSetupSheet } from './nursing/PowerPump';
import { averageDailyEbmIntake, intervalHoursAfter, toLocalYmd, weaningStatus } from '../../utils/nursingInsights';
import { NursingNotes } from './nursing/NursingNotes';
import { StashTrend } from './nursing/StashTrend';
import { StashBatchBar } from './nursing/StashBatchBar';
import { KindToggle } from '../common/KindToggle';
import { TabHeader, TAB_TOOL_BUTTON } from '../common/TabHeader';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { formatDayLabel } from '../../utils/dayLabel';
import { NURSING_GUIDANCE, NURSING_SOURCES, SG_HEALTHHUB_FRESHNESS_RULES } from '../../data/nursingGuidance';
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
  setExprBoth,
  exprClockSec,
  startPowerPump,
  endPowerPump,
  powerPumpProgress,
} from '../../lib/nursingTimerStore';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkContainerType,
  MilkFreshnessCalculationMode,
  MilkFreshnessConfig,
  MilkStashItem,
  MilkStashLocation,
  MilkStashMovement,
  MilkStorageConditionKey,
  MilkStorageLocation,
} from '../../types';
import {
  computeExactAgeFromBirth,
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
  formatAgeFromBirthDate,
} from '../../utils/ageCalculator';
import { deleteWithUndo, useIsPendingDelete } from '../../lib/undoStore';
import { TimeShortcuts } from '../common/TimeShortcuts';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../../utils/nextDue';
import type { DraftEnd } from '../../lib/timerDrafts';
import { DraftRecords, NURSING_DRAFT_FORMS } from './routine/DraftRecords';
import { DayFoldHeading, TodayShowAllButton, UnfoldAllButton, countDays, limitToDays, useDayFolds } from '../common/RecordDayFold';
import { formatMl, parseMl, roundMl } from '../../utils/mlAmount';

/** Short chime + vibration for power pump step changes (silent if the browser blocks audio). */
function playStepChime(soft = false) {
  try {
    if (!soft) navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Vibration not supported.
  }
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.25].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 660 : 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(soft ? 0.05 : 0.25, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.24);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 800);
  } catch {
    // Audio blocked until the user interacts with the page.
  }
}

/** "40s", "12m", "12m 05s": exact when the timer saved seconds, whole minutes otherwise. */
function formatSessionDuration(min: number | undefined, sec: number | undefined, longUnit = false): string {
  if (sec !== undefined && sec > 0) {
    if (sec < 60) return `${sec} s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s === 0 ? `${m} min` : `${m} min ${String(s).padStart(2, '0')} s`;
  }
  return longUnit ? `${min ?? 0} min` : `${min ?? 0} min`;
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
  if (totalMin < 1) return 'just now';
  if (totalMin < 60) return `${totalMin} min ago`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h < 24) return m > 0 ? `${h} h ${m} min ago` : `${h} h ago`;
  const days = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${days} ${days === 1 ? 'day' : 'days'} ${remH} h ago` : `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

function formatDurationRemaining(ms: number): string {
  const absMin = Math.round(Math.abs(ms) / 60_000);
  if (absMin < 60) return `${absMin} min`;
  const totalHours = Math.floor(absMin / 60);
  const remMin = absMin % 60;
  if (totalHours < 48) {
    return remMin > 0 ? `${totalHours} h ${remMin} min` : `${totalHours} h`;
  }
  const days = Math.floor(totalHours / 24);
  const remH = totalHours % 24;
  if (days < 60) {
    return remH > 0 ? `${days}d ${remH} h` : `${days}d`;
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

function formatShortDurationLimit(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0h';
  if (hours < 48) {
    return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))} h`;
  }
  const days = hours / 24;
  if (days < 60) {
    return `${Number.isInteger(days) ? days : Number(days.toFixed(1))}d`;
  }
  const months = days / 30;
  return `${Number.isInteger(months) ? months : Number(months.toFixed(1))}mo`;
}

function getContainerTypeMeta(type?: MilkContainerType) {
  const list = APP_CONFIG.breastfeeding.containerTypes;
  return list.find((c) => c.value === type) ?? list[0];
}

function inferContainerType(
  item: Pick<MilkStashItem, 'containerType' | 'containerLabel' | 'location'>
): MilkContainerType {
  if (item.containerType) return item.containerType;
  const label = (item.containerLabel || '').toLowerCase();
  if (label.includes('bottle')) return 'bottle';
  if (label.includes('jar') || label.includes('glass')) return 'glass-jar';
  if (label.includes('pouch') || label.includes('silicone')) return 'silicone-pouch';
  if (label.includes('tray') || label.includes('cube')) return 'cube-tray';
  if (label.includes('bag')) return 'storage-bag';
  return item.location === 'freezer' || item.location === 'deep-freezer'
    ? 'storage-bag'
    : 'bottle';
}

function buildDefaultBatchLabel(
  containerType: MilkContainerType,
  dateStr: string,
  timeStr: string
): string {
  const code = getContainerTypeMeta(containerType).code;
  const safeDate = (dateStr || getCurrentDateStr()).replace(/-/g, '');
  const safeTime = (timeStr || getCurrentTimeStr()).slice(0, 5).replace(':', '');
  return `${code}_${safeDate}-${safeTime}`;
}

function parseTimestampMs(raw?: string): number | null {
  if (!raw) return null;
  // Support local "YYYY-MM-DDTHH:mm" without timezone suffix as local wall clock
  const localMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (localMatch && !raw.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(raw)) {
    return parseLocalDateTimeMs(localMatch[1], localMatch[2]);
  }
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatCompactTimestamp(raw?: string): string {
  const ms = parseTimestampMs(raw);
  if (ms === null) return raw ?? '—';
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const today = getCurrentDateStr();
  const datePart = `${y}-${mo}-${d}`;
  return datePart === today ? `${hh}:${mm}` : `${mo}-${d} ${hh}:${mm}`;
}

function getActiveConditionKey(
  location: MilkStashLocation,
  isThawed: boolean
): MilkStorageConditionKey {
  if (isThawed && location === 'fridge') return 'thawedInFridge';
  if (isThawed && location === 'room') return 'thawedAtRoom';
  return location;
}

interface StashFreshnessInfo {
  expiresAtMs: number;
  remainingMs: number;
  state: 'expired' | 'use-soon' | 'fresh';
  label: string;
  detail: string;
  formulaSummary: string;
  isThawed: boolean;
  refrozenWarning: boolean;
}

function computeStashFreshness(
  item: MilkStashItem,
  nowMs: number,
  config: MilkFreshnessConfig
): StashFreshnessInfo {
  const expressedMs = parseLocalDateTimeMs(item.expressedDate, item.expressedTime) ?? nowMs;

  const sortedMovements = [...(item.movementHistory ?? [])]
    .map((m) => ({ m, ms: parseTimestampMs(m.movedAt) }))
    .filter((entry): entry is { m: MilkStashMovement; ms: number } => entry.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  type Segment = { loc: MilkStashLocation; startMs: number; endMs: number; wasThawed: boolean };
  const segments: Segment[] = [];

  let currentLoc: MilkStashLocation =
    sortedMovements.length > 0 ? sortedMovements[0].m.fromLocation : item.location;
  let cursorMs = expressedMs;
  let isThawed = false;
  let thawedAnchorMs: number | null = null;
  let refrozenWarning = false;
  let lastMovementMs: number | null = null;

  for (const { m, ms } of sortedMovements) {
    const segEnd = Math.min(ms, nowMs);
    if (segEnd > cursorMs) {
      segments.push({ loc: currentLoc, startMs: cursorMs, endMs: segEnd, wasThawed: isThawed });
    }
    const movingFromFrozenToNonFrozen =
      (currentLoc === 'freezer' || currentLoc === 'deep-freezer') &&
      (m.toLocation === 'fridge' || m.toLocation === 'room');
    if (movingFromFrozenToNonFrozen) {
      isThawed = true;
      thawedAnchorMs = ms;
    }
    if (isThawed && (m.toLocation === 'freezer' || m.toLocation === 'deep-freezer')) {
      refrozenWarning = true;
    }
    currentLoc = m.toLocation;
    cursorMs = Math.max(cursorMs, ms);
    lastMovementMs = ms;
  }

  // Fallback for legacy batches with thawedAt / lastMovedAt but no movementHistory
  if (sortedMovements.length === 0) {
    const legacyThawMs = parseTimestampMs(item.thawedAt);
    if ((item.status === 'thawing' || Boolean(item.thawedAt)) && legacyThawMs !== null) {
      isThawed = true;
      thawedAnchorMs = legacyThawMs;
      lastMovementMs = legacyThawMs;
      cursorMs = legacyThawMs;
    } else if (item.lastMovedAt) {
      const movedMs = parseTimestampMs(item.lastMovedAt);
      if (movedMs !== null) {
        lastMovementMs = movedMs;
      }
    }
  }

  // Ensure final active segment reflects item's current location up to nowMs
  if (nowMs > cursorMs) {
    segments.push({
      loc: item.location,
      startMs: cursorMs,
      endMs: nowMs,
      wasThawed: isThawed,
    });
  }

  const activeConditionKey = getActiveConditionKey(item.location, isThawed);
  const activeRule = config.rules[activeConditionKey];
  const safeMaxHours = Math.max(0.25, activeRule.maxHours);

  let remainingHours: number;
  let formulaSummary: string;

  if (config.calculationMode === 'cumulative_fraction') {
    let usedFraction = 0;
    for (const seg of segments) {
      const segKey = getActiveConditionKey(seg.loc, seg.wasThawed);
      const segMax = Math.max(0.25, config.rules[segKey].maxHours);
      const durHours = Math.max(0, seg.endMs - seg.startMs) / 3_600_000;
      usedFraction += durHours / segMax;
    }
    const remainingFraction = 1 - usedFraction;
    remainingHours = remainingFraction * safeMaxHours;

    // Thawed milk in fridge/room can never exceed its configured thawed window
    if (isThawed && (item.location === 'fridge' || item.location === 'room') && thawedAnchorMs !== null) {
      const thawedRemHours = safeMaxHours - (nowMs - thawedAnchorMs) / 3_600_000;
      remainingHours = Math.min(remainingHours, thawedRemHours);
    }

    const budgetPct = Math.max(0, Math.min(100, Math.round((remainingHours / safeMaxHours) * 100)));
    formulaSummary =
      isThawed && (item.location === 'fridge' || item.location === 'room')
        ? `Thawed · ${budgetPct}%`
        : `${budgetPct}% budget`;
  } else {
    // Latest-Movement Anchor mode
    const anchorMs =
      isThawed && (item.location === 'fridge' || item.location === 'room') && thawedAnchorMs !== null
        ? thawedAnchorMs
        : lastMovementMs ?? expressedMs;
    const elapsedHours = (nowMs - anchorMs) / 3_600_000;
    remainingHours = safeMaxHours - elapsedHours;
    formulaSummary =
      lastMovementMs !== null
        ? `Moved ${formatCompactTimestamp(new Date(anchorMs).toISOString())}`
        : `From ${item.expressedTime.slice(0, 5)}`;
  }

  const remainingMs = remainingHours * 3_600_000;
  const expiresAtMs = nowMs + remainingMs;

  if (remainingHours <= 0) {
    return {
      expiresAtMs,
      remainingMs,
      state: 'expired',
      label: refrozenWarning ? 'Refrozen · Expired' : 'Expired',
      detail: `${formatDurationRemaining(remainingMs)} ago`,
      formulaSummary,
      isThawed,
      refrozenWarning,
    };
  }
  if (remainingHours <= activeRule.warnHours) {
    return {
      expiresAtMs,
      remainingMs,
      state: 'use-soon',
      label: refrozenWarning
        ? 'Refrozen · Caution'
        : isThawed
          ? 'Thawed · Use Soon'
          : 'Use Soon',
      detail: `${formatDurationRemaining(remainingMs)} left`,
      formulaSummary,
      isThawed,
      refrozenWarning,
    };
  }
  return {
    expiresAtMs,
    remainingMs,
    state: 'fresh',
    label: refrozenWarning ? 'Refrozen · Check' : isThawed ? 'Thawed' : 'Fresh',
    detail: `${formatDurationRemaining(remainingMs)} left`,
    formulaSummary,
    isThawed,
    refrozenWarning,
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
/** Kinds in the Nursing Records toggle; several can be picked at once (empty shows all). */
type SessionFilterMode = 'expression' | 'latch' | 'stash';

/** One stash event in Records: a batch stored, moved, or finished (used or discarded). */
interface StashEvent {
  key: string;
  item: MilkStashItem;
  kind: 'stored' | 'moved' | 'used' | 'discarded';
  date: string;
  time: string;
  title: string;
  detail: string;
  loggedBy?: string;
}

type NursingRecord =
  | { key: string; date: string; sortKey: string; type: 'session'; s: BreastfeedingSession }
  | { key: string; date: string; sortKey: string; type: 'stash'; e: StashEvent };

const NURSING_RECORD_TOGGLE: Array<{ id: SessionFilterMode; kind: DataKind; label: string }> = [
  { id: 'latch', kind: 'latch', label: 'Latch' },
  { id: 'expression', kind: 'pump', label: 'Pump' },
  { id: 'stash', kind: 'stash', label: 'Stash' },
];

/** Splits a stored timestamp ("YYYY-MM-DDTHH:mm" or ISO) into local date and time. */
function splitStamp(stamp: string): { date: string; time: string } {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(stamp)) return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
  const d = new Date(stamp);
  if (Number.isNaN(d.getTime())) return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

const RecordKindTile: React.FC<{ kind: DataKind }> = ({ kind }) => {
  const style = DATA_KINDS[kind];
  const Icon = style.icon;
  return (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
      <Icon className={`w-4 h-4 ${style.text}`} />
    </span>
  );
};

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
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors">
        {latchLedHero && lastLatchInfo ? (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Since last latch
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[1.625rem] leading-tight font-black font-mono tabular-nums text-amber-800 dark:text-amber-200">
                {(lastLatchInfo.elapsedLabel ?? '—').replace(/ ago$/, '')}
              </span>
              <span className="text-xs font-mono text-stone-500 dark:text-stone-400">at {lastLatchInfo.timeLabel}</span>
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
              {lastLatchInfo.durationLabel} {lastLatchInfo.sideLabel.toLowerCase()} · start next on{' '}
              <strong className="text-stone-900 dark:text-white">{lastLatchInfo.nextSide}</strong> ·{' '}
              {todayStats.latchCount} latch{todayStats.latchCount === 1 ? '' : 'es'} today
            </div>
          </div>
        ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div
              className={`flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide ${
                nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-300' : 'text-sky-700 dark:text-sky-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Next {breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump'}
            </div>
            {nextExpressionStatus.staleLabel ? (
              <div className="text-sm font-bold text-stone-800 dark:text-stone-100 mt-0.5">
                {nextExpressionStatus.staleLabel}.
              </div>
            ) : (
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span
                className={`text-[1.625rem] leading-tight font-black font-mono tabular-nums ${
                  nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-300' : 'text-sky-900 dark:text-sky-200'
                }`}
              >
                {nextExpressionStatus.nextDayLabel && (
                  <span className="text-base font-bold mr-1.5">{nextExpressionStatus.nextDayLabel}</span>
                )}
                {nextExpressionStatus.nextTimeLabel}
              </span>
              <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                {nextExpressionStatus.countdownLabel}
              </span>
            </div>
            )}
            <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
              every {effectiveIntervalHours}h
              {effectiveIntervalHours !== breastfeedingSchedule.intervalHours ? ' (night)' : ''} ·{' '}
              {todayStats.exprCount} of {effectiveSessionsTarget} today
            </div>
          </div>
          {nextExpressionStatus.nextDate && (
            <button
              type="button"
              onClick={handleAddNextExpressionAlarm}
              aria-label={
                activeExpressionAlarmTime
                  ? `Pump alarm set for ${activeExpressionAlarmTime}, tap to edit or cancel`
                  : `Add alarm for next pump at ${nextExpressionStatus.nextDayLabel ? `${nextExpressionStatus.nextDayLabel} ` : ''}${nextExpressionStatus.nextTimeLabel}`
              }
              className={`h-12 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                activeExpressionAlarmTime
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                  : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
              }`}
            >
              {activeExpressionAlarmTime ? <Check className="w-4 h-4" /> : <AlarmClock className="w-4 h-4" />}
              <span>{activeExpressionAlarmTime ? `Alarm ${activeExpressionAlarmTime}` : 'Alarm'}</span>
            </button>
          )}
        </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
            <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Last pump
            </div>
            {latestExpression ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {latestExpression.date === todayStr
                    ? latestExpression.time
                    : `${formatRecentDate(latestExpression.date)} ${latestExpression.time}`}
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums truncate">
                  {latestExpression.volumeMl ? `${latestExpression.volumeMl} mL` : `${latestExpression.durationMin}m`}{' '}
                  {latestExpression.method === 'hand' ? 'hand' : 'pump'}
                  {nextExpressionStatus.lastElapsedLabel && ` · ${nextExpressionStatus.lastElapsedLabel}`}
                </div>
              </>
            ) : (
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
            )}
          </div>
          {latchLedHero && lastLatchInfo ? (
            <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
              <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Next {breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump'}
              </div>
              <div
                className={`text-lg font-bold font-mono tabular-nums ${
                  nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-400' : 'text-sky-800 dark:text-sky-300'
                }`}
              >
                {nextExpressionStatus.nextTimeLabel}
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums">
                {nextExpressionStatus.staleLabel ?? nextExpressionStatus.countdownLabel}
              </div>
            </div>
          ) : (
          <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
            <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Last latch
            </div>
            {lastLatchInfo ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {lastLatchInfo.timeLabel}
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums truncate">
                  {lastLatchInfo.durationLabel} {lastLatchInfo.sideLabel.toLowerCase()} · next{' '}
                  <strong className="text-stone-900 dark:text-white">{lastLatchInfo.nextSide}</strong>
                </div>
              </>
            ) : (
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
            )}
          </div>
          )}
        </div>
      </div>

      <NursingNotes
        sessions={activeBreastfeedingSessions}
        schedule={breastfeedingSchedule}
        nowMs={nowMs}
        onUpdateSchedule={updateBreastfeedingSchedule}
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
      {isLogFormExpanded && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={closeLogSheet}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle}
        >
          <form
            onSubmit={handleSaveSessionForm}
            onClick={(e) => e.stopPropagation()}
            onInput={resetNursingAutoFold}
            onFocusCapture={resetNursingAutoFold}
            onPointerDownCapture={resetNursingAutoFold}
            className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">{sheetTitle}</h3>
              <button
                type="button"
                onClick={closeLogSheet}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingSessionId && (
              <KindToggle
                label="What to log"
                dense
                items={[{ kind: 'pump', label: 'Pump' }, { kind: 'latch' }]}
                selected={[sessionType === 'latch' ? 'latch' : 'pump']}
                onToggle={(kind) => setSessionType(kind === 'latch' ? 'latch' : 'expression')}
              />
            )}

            {formNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
                {formNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Date
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Time
                <input
                  type="time"
                  value={formTime}
                  onChange={(e) => setFormTime(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
            </div>
            <TimeShortcuts
              onPick={(d, t) => {
                setFormDate(d);
                setFormTime(t);
              }}
            />

            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Caregiver</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {availableLoggers.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFormLoggedBy(formLoggedBy === n ? '' : n)}
                    aria-pressed={formLoggedBy === n}
                    className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                      formLoggedBy === n
                        ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="text"
                  value={availableLoggers.includes(formLoggedBy) ? '' : formLoggedBy}
                  onChange={(e) => setFormLoggedBy(e.target.value)}
                  placeholder="Other…"
                  aria-label="Caregiver name"
                  className="flex-1 min-w-[6.25rem] px-3 h-9 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-full focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            {sessionType === 'expression' && (
              <div className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800" role="group" aria-label="Pump method">
                {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={formMethod === m.value}
                    onClick={() => setFormMethod(m.value)}
                    className={`h-9 flex-1 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      formMethod === m.value
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    {m.value === 'pump' ? 'Pump' : 'Hand'}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(sessionType === 'expression'
                ? ([
                    { key: 'L', label: 'Left', value: formLeftVolMl, set: handleLeftVolChange, unit: 'mL', step: APP_CONFIG.breastfeeding.quickStepMl },
                    { key: 'R', label: 'Right', value: formRightVolMl, set: handleRightVolChange, unit: 'mL', step: APP_CONFIG.breastfeeding.quickStepMl },
                  ] as const)
                : ([
                    { key: 'L', label: 'Left', value: formLeftDurMin, set: handleLeftDurChange, unit: 'min', step: APP_CONFIG.breastfeeding.quickStepMin },
                    { key: 'R', label: 'Right', value: formRightDurMin, set: handleRightDurChange, unit: 'min', step: APP_CONFIG.breastfeeding.quickStepMin },
                  ] as const)
              ).map((f) => (
                <div key={f.key} className="min-w-0">
                  <div
                    className={`text-[0.6875rem] font-bold mb-1 ${
                      sessionType === 'expression' ? 'text-emerald-700 dark:text-emerald-400' : 'text-violet-700 dark:text-violet-400'
                    }`}
                  >
                    {f.label} ({f.unit})
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => f.set(stepNumeric(f.value, -f.step))}
                      aria-label={`Less ${f.label}`}
                      className="w-10 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode={f.unit === 'mL' ? 'decimal' : 'numeric'}
                      min="0"
                      step={f.unit === 'mL' ? '0.1' : '1'}
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      placeholder="0"
                      aria-label={`${f.label} ${f.unit}`}
                      className="flex-1 min-w-0 w-full h-11 px-1 text-center text-lg font-bold font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => f.set(stepNumeric(f.value, f.step))}
                      aria-label={`More ${f.label}`}
                      className="w-10 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {sessionType === 'expression' && (
                <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                  Total (mL)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    inputMode="decimal"
                    value={formVolumeMl}
                    onChange={(e) => setFormVolumeMl(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full min-w-0 px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </label>
              )}
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                {sessionType === 'expression' ? 'Duration (min)' : 'Total (min)'}
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={formDurationMin}
                  onChange={(e) => setFormDurationMin(e.target.value)}
                  placeholder="0"
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              {sessionType === 'latch' && (
                <div className="min-w-0">
                  <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">Side</div>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {APP_CONFIG.breastfeeding.breastSides.map((sd) => (
                      <button
                        key={sd.value}
                        type="button"
                        aria-pressed={formSide === sd.value}
                        onClick={() => setFormSide(sd.value)}
                        className={`h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formSide === sd.value
                            ? 'bg-violet-700 text-white border-violet-700'
                            : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {sd.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {sessionType === 'expression' && (
              <div>
                <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Where did it go?
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Milk destination">
                  {APP_CONFIG.breastfeeding.storageLocations.map((loc) => (
                    <button
                      key={loc.value}
                      type="button"
                      aria-pressed={formStorage === loc.value}
                      onClick={() => {
                        setFormStorage(loc.value);
                        setFormAddToStash(loc.value !== 'fed-fresh');
                      }}
                      className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                        formStorage === loc.value
                          ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {loc.value === 'fed-fresh' ? 'Fed now' : loc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!editingSessionId && (
              <div className="space-y-1.5">
                {sessionType === 'expression' && formStorage !== 'fed-fresh' && (
                  <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAddToStash}
                      onChange={(e) => setFormAddToStash(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Add to milk stash ({formatStorageLocationLabel(formStorage)})</span>
                  </label>
                )}
                {(sessionType === 'latch' || formStorage === 'fed-fresh') && (
                  <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAlsoLogRoutine}
                      onChange={(e) => setFormAlsoLogRoutine(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>{sessionType === 'latch' ? 'Also log in Routine' : 'Also log fresh EBM bottle in Routine'}</span>
                  </label>
                )}
              </div>
            )}

            {!showSheetMore && (
              <button
                type="button"
                onClick={() => setIsSheetMoreOpen(true)}
                aria-expanded={false}
                className="w-full min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span>More: comfort and remark</span>
                <ChevronDown className="w-4 h-4" />
              </button>
            )}

            {showSheetMore && (
            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Comfort</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Breast comfort">
                {APP_CONFIG.breastfeeding.comfortLevels.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={formComfort === c.value}
                    onClick={() => setFormComfort(c.value)}
                    className={`h-8 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                      formComfort === c.value
                        ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            )}

            {showSheetMore && (
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
              Remark
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Optional (e.g. let-down timing, flange size, sleepy latch)"
                className="mt-1 w-full px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
              />
            </label>
            )}

            {/* Save stays in reach at the bottom of the sheet while the form scrolls */}
            <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white dark:bg-stone-900 border-t border-stone-100 dark:border-stone-800 space-y-2">
              {formError && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>}
              <button
                type="submit"
                disabled={isSavingForm}
                className="w-full h-[3.25rem] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSavingForm ? 'Saving…' : editingSessionId ? 'Update' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Live timer: always open. Finish opens the log sheet filled in from the timer */}
      <div ref={liveTimerRef} className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 space-y-3 transition-colors">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
            <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            Live timer
          </h3>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800 w-40" role="group" aria-label="Timer mode">
            {(
              [
                { key: 'latch', label: 'Latch' },
                { key: 'expression', label: breastfeedingSchedule.preferredMethod === 'hand' ? 'Hand' : 'Pump' },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={timerMode === m.key}
                onClick={() => setTimerMode(m.key)}
                className={`h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  timerMode === m.key
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {timerMode === 'latch' ? (
          <div className="grid grid-cols-2 gap-2">
            {(['left', 'right'] as const).map((side) => {
              const isOn = latchActiveSide === side;
              const sec = side === 'left' ? latchLeftSec : latchRightSec;
              const label = side === 'left' ? 'Left' : 'Right';
              const suggested =
                lastLatchInfo?.nextSide === label && latchLeftSec === 0 && latchRightSec === 0;
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() => toggleLatchSide(side)}
                  className={`h-[5.25rem] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    isOn
                      ? 'bg-violet-700 border-violet-700 text-white'
                      : suggested
                        ? 'bg-violet-50 dark:bg-violet-950/40 border-violet-400 dark:border-violet-600 text-violet-900 dark:text-violet-200'
                        : 'bg-stone-50 dark:bg-stone-800/50 border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-200'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    {isOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {label}
                  </span>
                  <span className="text-2xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold opacity-90">
                    {isOn ? 'Tap to pause' : suggested ? 'Start here (suggested)' : 'Tap to start'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(['left', 'right'] as const).map((side) => {
              const isOn = side === 'left' ? exprLeftOn : exprRightOn;
              const sec = side === 'left' ? exprLeftSec : exprRightSec;
              const label = side === 'left' ? 'Left' : 'Right';
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  disabled={powerRun !== null}
                  onClick={() => {
                    if (!exprRunning && exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
                    toggleExprSide(side);
                  }}
                  className={`h-[5.25rem] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:cursor-default ${
                    isOn
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    {isOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {label}
                  </span>
                  <span className="text-2xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold opacity-90">
                    {powerRun !== null
                      ? isOn
                        ? 'Pumping'
                        : powerProgress?.paused
                          ? 'Paused'
                          : 'Resting'
                      : isOn
                        ? 'Tap to pause'
                        : sec > 0
                          ? 'Tap to resume'
                          : 'Tap to start'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {timerMode === 'expression' &&
          (powerRun !== null && powerProgress ? (
            <PowerPumpRunBanner
              run={powerRun}
              progress={powerProgress}
              onStop={() => {
                endPowerPump();
                setTimerNotice('Power pump stopped. The pumped time is kept.');
              }}
            />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!exprRunning && exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
                  setTimerNotice(null);
                  setExprBoth(!(exprLeftOn && exprRightOn), {
                    date: getCurrentDateStr(),
                    time: getCurrentTimeStr(),
                  });
                }}
                className="h-10 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {exprLeftOn && exprRightOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {exprLeftOn && exprRightOn ? 'Pause both' : 'Start both'}
              </button>
              <button
                type="button"
                onClick={() => setIsPowerSheetOpen(true)}
                title="Guided power pump: choose a mode"
                className="h-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-100 flex items-center justify-center gap-1.5 cursor-pointer min-w-0"
              >
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Power pump
                </span>
              </button>
            </div>
          ))}

        {timerMode === 'expression' && (
          <PowerPumpCourseLine schedule={breastfeedingSchedule} sessions={activeBreastfeedingSessions} />
        )}

        {isPowerSheetOpen && (
          <PowerPumpSetupSheet
            schedule={breastfeedingSchedule}
            sessions={activeBreastfeedingSessions}
            onUpdateSchedule={updateBreastfeedingSchedule}
            onClose={() => setIsPowerSheetOpen(false)}
            onSetReminder={(timeHHMM) => {
              const [hh = 20, mm = 0] = timeHHMM.split(':').map((n) => parseInt(n, 10));
              const target = new Date();
              target.setHours(hh, mm, 0, 0);
              if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
              setIsPowerSheetOpen(false);
              openAlarmPrompt({
                category: 'custom',
                title: `Power pump${activeProfile?.name ? ` — ${activeProfile.name}` : ''}`,
                targetDate: target,
                repeatRule: 'daily',
                notes: 'Power pump course',
              });
            }}
            onStart={(plan) => {
              if (exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
              setTimerNotice(null);
              setIsPowerSheetOpen(false);
              startPowerPump(plan, { date: getCurrentDateStr(), time: getCurrentTimeStr() });
            }}
          />
        )}

        <div className="flex items-center gap-2">
          <span className="flex-1 text-xs text-stone-600 dark:text-stone-300">
            Total{' '}
            <strong className="font-mono tabular-nums text-stone-900 dark:text-white">
              {formatTimerClock(timerMode === 'latch' ? latchLeftSec + latchRightSec : exprSec)}
            </strong>
          </span>
          {isAnyTimerRunning && (
            <button
              type="button"
              onClick={() => setIsDimMode(true)}
              aria-label="Dim the screen for night feeds"
              title="Dim the screen for night feeds"
              className="h-10 w-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              <Moon className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            disabled={timerMode === 'latch' ? latchLeftSec + latchRightSec === 0 : exprSec === 0}
            onClick={() => (timerMode === 'latch' ? resetLatchTimer() : resetExprTimer())}
            className="h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={timerMode === 'latch' ? latchLeftSec + latchRightSec === 0 : exprSec === 0}
            onClick={() =>
              void (timerMode === 'latch' ? saveLatchTimerSession(true) : saveExprTimerSession(true))
            }
            className="h-10 px-4 rounded-xl bg-stone-900 dark:bg-white text-xs font-bold text-white dark:text-stone-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Finish &amp; save
          </button>
        </div>

        {timerNotice && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{timerNotice}</span>
            <button
              type="button"
              onClick={() => setTimerNotice(null)}
              aria-label="Dismiss"
              className="bae-close -my-3 -mr-3 text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Night dim: black screen with low-contrast clocks; the screen stays awake while a timer runs */}
      {isDimMode && (
        <div
          className="fixed inset-0 z-[70] bg-black flex flex-col items-center justify-center gap-6 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Dimmed timer"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-stone-600">
            {latchActiveSide !== null || (latchLeftSec + latchRightSec > 0 && !exprRunning)
              ? 'Latch'
              : powerRun !== null && powerProgress
                ? powerProgress.isPump
                  ? `Power pump ${powerProgress.pumpRound} of ${powerProgress.pumpRounds} · ${formatTimerClock(Math.ceil(powerProgress.stepRemainingMs / 1000))} left`
                  : `Rest · ${formatTimerClock(Math.ceil(powerProgress.stepRemainingMs / 1000))} left`
                : 'Pump'}
          </div>
          <div className="grid grid-cols-2 gap-4 w-full max-w-sm">
            {(['left', 'right'] as const).map((side) => {
              const latchShown = latchActiveSide !== null || (latchLeftSec + latchRightSec > 0 && !exprRunning);
              const isOn = latchShown ? latchActiveSide === side : side === 'left' ? exprLeftOn : exprRightOn;
              const sec = latchShown
                ? side === 'left'
                  ? latchLeftSec
                  : latchRightSec
                : side === 'left'
                  ? exprLeftSec
                  : exprRightSec;
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  disabled={!latchShown && powerRun !== null}
                  onClick={() => (latchShown ? toggleLatchSide(side) : toggleExprSide(side))}
                  className={`h-32 rounded-3xl border flex flex-col items-center justify-center gap-1 cursor-pointer disabled:cursor-default ${
                    isOn ? 'border-stone-600 text-stone-400' : 'border-stone-800 text-stone-600'
                  }`}
                >
                  <span className="text-xs font-bold">{side === 'left' ? 'Left' : 'Right'}</span>
                  <span className="text-3xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold">{isOn ? 'Running' : 'Paused'}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setIsDimMode(false)}
            className="h-12 px-6 rounded-2xl border border-stone-800 text-sm font-bold text-stone-500 cursor-pointer"
          >
            Back to full screen
          </button>
        </div>
      )}

      {/* Today strip */}
      <div className="grid grid-cols-3 gap-2" aria-label="Today">
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Expressed</div>
          <div className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-white leading-none">
            {todayStats.pumpedMl}
            {breastfeedingSchedule.dailyVolumeTargetMl > 0 && (
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                {' '}
                / {breastfeedingSchedule.dailyVolumeTargetMl}
              </span>
            )}
          </div>
          {breastfeedingSchedule.dailyVolumeTargetMl > 0 && (
            <div className="h-1.5 rounded-full bg-stone-200 dark:bg-stone-700 overflow-hidden">
              <div
                className="h-full bg-emerald-500"
                style={{
                  width: `${Math.min(100, Math.round((todayStats.pumpedMl / breastfeedingSchedule.dailyVolumeTargetMl) * 100))}%`,
                }}
              />
            </div>
          )}
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            mL
            {breastfeedingSchedule.dailyVolumeTargetMl > 0 &&
              ` · ${Math.round((todayStats.pumpedMl / breastfeedingSchedule.dailyVolumeTargetMl) * 100)}%`}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Sessions</div>
          <div className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-white leading-none">
            {todayStats.exprCount}
            <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
              {' '}
              / {effectiveSessionsTarget}
            </span>
          </div>
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            {todayStats.exprCount} {todayStats.exprCount === 1 ? 'expression' : 'expressions'} · {todayStats.latchCount} {todayStats.latchCount === 1 ? 'latch' : 'latches'}
          </div>
          {todayStats.avgMl !== null && (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">average {todayStats.avgMl} mL</div>
          )}
        </div>
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Latch</div>
          <div className="text-xl font-bold font-mono tabular-nums text-violet-700 dark:text-violet-400 leading-none">
            {todayStats.latchMin} min
          </div>
          {todayStats.leftPct !== null ? (
            <>
              <div className="flex h-1.5 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700">
                <div className="bg-violet-600" style={{ width: `${todayStats.leftPct}%` }} />
                <div className="flex-1 bg-violet-300" />
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Left {todayStats.leftPct}% · Right {100 - todayStats.leftPct}%
              </div>
            </>
          ) : (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              {todayStats.latchCount} session{todayStats.latchCount === 1 ? '' : 's'}
            </div>
          )}
        </div>
      </div>

      {/* Milk stash: compact summary; full inventory and filters behind "All" (used batches are in Records) */}
      <div id="nursing-stash" className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">Milk stash</h3>
            <span className="text-[0.8125rem] font-bold font-mono tabular-nums text-stone-900 dark:text-white whitespace-nowrap">
              {stashTotals.totalContainers === 0 ? 'Empty' : `${stashTotals.totalMl} mL`}
            </span>
            <span className="flex-1 min-w-0 text-xs text-stone-500 dark:text-stone-400 truncate">
              {stashTotals.totalContainers > 0 &&
                `${stashTotals.totalContainers} ${stashTotals.totalContainers === 1 ? 'batch' : 'batches'}`}
              {stashTotals.expiredCount > 0 && (
                <span className="text-rose-700 dark:text-rose-400 font-semibold"> · {stashTotals.expiredCount} expired</span>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                resetStashForm();
                setIsStashFormOpen(true);
                setIsStashPanelOpen(true);
              }}
              aria-label="Add stash batch"
              title="Add stash batch"
              className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsStashPanelOpen((v) => !v)}
              aria-expanded={isStashPanelOpen}
              className="h-9 px-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              All
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isStashPanelOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'room', label: 'Room', dot: 'bg-amber-600' },
                { key: 'fridge', label: 'Fridge', dot: 'bg-emerald-600' },
                { key: 'freezer', label: 'Freezer', dot: 'bg-sky-600' },
                { key: 'deep-freezer', label: 'Deep', dot: 'bg-indigo-600' },
              ] as const
            ).map((loc) => {
              const stat = stashTotals.byLoc[loc.key];
              const isSelected = isStashPanelOpen && stashFilter === loc.key;
              return (
                <button
                  key={loc.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setStashFilter(isSelected ? 'available' : loc.key);
                    setIsStashPanelOpen(true);
                  }}
                  title={`${loc.label}: ${stat.count} container${stat.count === 1 ? '' : 's'}${
                    stat.thawingCount > 0 ? `, ${stat.thawingCount} thawed` : ''
                  }`}
                  className={`h-7 px-2.5 rounded-full text-[0.6875rem] flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${loc.dot}`} aria-hidden="true" />
                  {loc.label}
                  <strong className="font-mono tabular-nums">{stat.ml}</strong>
                </button>
              );
            })}
          </div>

          {nextStashEntry ? (
            (() => {
              const { item, freshness } = nextStashEntry;
              const tone =
                freshness.state === 'expired'
                  ? {
                      box: 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60',
                      track: 'bg-rose-200 dark:bg-rose-900/60',
                      bar: 'bg-rose-600',
                      text: 'text-rose-800 dark:text-rose-300',
                    }
                  : freshness.state === 'use-soon'
                    ? {
                        box: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60',
                        track: 'bg-amber-200 dark:bg-amber-900/60',
                        bar: 'bg-amber-600',
                        text: 'text-amber-800 dark:text-amber-300',
                      }
                    : {
                        box: 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60',
                        track: 'bg-emerald-100 dark:bg-emerald-900/60',
                        bar: 'bg-emerald-600',
                        text: 'text-emerald-800 dark:text-emerald-300',
                      };
              const maxH = Math.max(
                0.25,
                milkFreshnessConfig.rules[
                  freshness.isThawed && (item.location === 'fridge' || item.location === 'room')
                    ? item.location === 'fridge'
                      ? 'thawedInFridge'
                      : 'thawedAtRoom'
                    : item.location
                ].maxHours
              );
              const pct = Math.max(0, Math.min(100, Math.round((freshness.remainingMs / 3_600_000 / maxH) * 100)));
              const containerName = getContainerTypeMeta(inferContainerType(item)).code;
              const isFrozen = item.location === 'freezer' || item.location === 'deep-freezer';
              return (
                <div className={`rounded-2xl border px-3 py-2 flex items-center gap-2 ${tone.box}`}>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-xs text-stone-900 dark:text-white truncate">
                      <strong>Use next:</strong> {containerName}{' '}
                      <span className="font-mono">{item.remainingVolumeMl} mL</span> ·{' '}
                      {formatStorageLocationLabel(item.location)}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${tone.track}`}>
                        <div className={`h-full ${tone.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className={`text-[0.6875rem] font-mono font-bold whitespace-nowrap ${tone.text}`}>
                        {freshness.state === 'expired' ? 'Expired' : freshness.detail}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStashAction(item, 'use')}
                    className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white shrink-0 cursor-pointer"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => openStashAction(item, 'move')}
                    className="h-9 px-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-sky-700 dark:text-sky-400 shrink-0 cursor-pointer"
                  >
                    {isFrozen ? 'Thaw' : 'Move'}
                  </button>
                </div>
              );
            })()
          ) : (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              No milk in the stash. Choose Fridge or Freezer when you log a pump, or tap + to add a batch.
            </p>
          )}

          {milkFreshnessConfig.roomIsWarm && stashTotals.byLoc.room.ml > 0 && (
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              {stashTotals.byLoc.room.ml} mL is at room temperature. {NURSING_GUIDANCE.warmRoom.text}
            </p>
          )}

          <StashPlanner
            totalMl={stashTotals.totalMl}
            avgDailyEbmMl={avgDailyEbmMl}
            entries={activeStashEntries.map(({ item, freshness }) => ({
              id: item.id,
              label: `${item.containerLabel || getContainerTypeMeta(inferContainerType(item)).code} · ${formatStorageLocationLabel(item.location)} · ${item.expressedDate.slice(5)}`,
              location: item.location,
              remainingMl: Math.max(0, item.remainingVolumeMl),
              expired: freshness.state === 'expired',
              onThaw: () => openStashAction(item, 'move'),
            }))}
          />
        </div>

        {isStashPanelOpen && (
          <>
        <div className="px-3.5 pb-3.5 space-y-3 border-b border-stone-100 dark:border-stone-800">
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
                  aria-label="Close stash form"
                  className="bae-close -my-2 -mr-2 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Date
                  </label>
                  <input
                    type="date"
                    value={stashDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStashDate(next);
                      syncAutoBatchLabel(stashContainerType, next, stashTime);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Time
                  </label>
                  <input
                    type="time"
                    value={stashTime}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStashTime(next);
                      syncAutoBatchLabel(stashContainerType, stashDate, next);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Container Type
                  </label>
                  <select
                    value={stashContainerType}
                    onChange={(e) => {
                      const next = e.target.value as MilkContainerType;
                      setStashContainerType(next);
                      syncAutoBatchLabel(next, stashDate, stashTime);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  >
                    {APP_CONFIG.breastfeeding.containerTypes.map((ct) => (
                      <option key={ct.value} value={ct.value}>
                        {ct.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Batch Label (type_time)
                    </label>
                    {isStashLabelOverridden && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsStashLabelOverridden(false);
                          setStashContainerLabel(
                            buildDefaultBatchLabel(stashContainerType, stashDate, stashTime)
                          );
                        }}
                        className="text-[0.625rem] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={stashContainerLabel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStashContainerLabel(val);
                      setIsStashLabelOverridden(val.trim().length > 0);
                    }}
                    placeholder={buildDefaultBatchLabel(stashContainerType, stashDate, stashTime)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Volume (mL)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="0.1"
                    step="0.1"
                    value={stashVolumeMl}
                    onChange={(e) => setStashVolumeMl(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Containers
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="1"
                    step="1"
                    value={stashContainerCount}
                    onChange={(e) => setStashContainerCount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Location
                  </label>
                  <select
                    value={stashLocation}
                    onChange={(e) => {
                      const nextLoc = e.target.value as MilkStashLocation;
                      setStashLocation(nextLoc);
                      if (
                        editingStashOriginalLocation &&
                        nextLoc !== editingStashOriginalLocation
                      ) {
                        setStashMoveDate(getCurrentDateStr());
                        setStashMoveTime(getCurrentTimeStr());
                      }
                    }}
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
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Caregiver
                  </label>
                  <input
                    type="text"
                    value={stashLoggedBy}
                    onChange={(e) => setStashLoggedBy(e.target.value)}
                    placeholder={`e.g. ${defaultLoggedBy}`}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              {/* Movement Time Record when location changes during Edit */}
              {editingStashId &&
                editingStashOriginalLocation &&
                stashLocation !== editingStashOriginalLocation && (
                  <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[0.6875rem]">
                      <span className="font-bold text-sky-900 dark:text-sky-200">
                        Movement Record: {formatStorageLocationLabel(editingStashOriginalLocation)} →{' '}
                        {formatStorageLocationLabel(stashLocation)}
                      </span>
                      <span className="text-sky-700 dark:text-sky-300">
                        Used in freshness formula calculation
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 mb-0.5">
                          Moved Date
                        </label>
                        <input
                          type="date"
                          value={stashMoveDate}
                          onChange={(e) => setStashMoveDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-sky-200 dark:border-sky-800 text-stone-900 dark:text-white rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 mb-0.5">
                          Moved Time
                        </label>
                        <input
                          type="time"
                          value={stashMoveTime}
                          onChange={(e) => setStashMoveTime(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-sky-200 dark:border-sky-800 text-stone-900 dark:text-white rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

              {/* Existing Movement History preview when editing */}
              {editingStashItem && (editingStashItem.movementHistory?.length ?? 0) > 0 && (
                <div className="px-3 py-2 rounded-xl bg-white dark:bg-stone-900/70 border border-stone-200 dark:border-stone-700 space-y-1">
                  <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                    Recorded Movement History ({editingStashItem.movementHistory?.length})
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem] font-mono text-stone-600 dark:text-stone-300">
                    {editingStashItem.movementHistory?.map((mv) => (
                      <span key={mv.id}>
                        {formatCompactTimestamp(mv.movedAt)}: {formatStorageLocationLabel(mv.fromLocation)} →{' '}
                        {formatStorageLocationLabel(mv.toLocation)}
                        {mv.loggedBy ? ` (${mv.loggedBy})` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}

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
        <div className="px-5 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
          <div role="group" aria-label="Show bags" className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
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
              ] as Array<{ value: StashFilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStashFilter(tab.value)}
                aria-pressed={stashFilter === tab.value}
                className={`shrink-0 min-h-10 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  stashFilter === tab.value
                    ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
                    : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="shrink-0 flex items-center gap-2">
          {canSelectStash && !isStashSelectMode && filteredStashEntries.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setUsingStashId(null);
                setMovingStashId(null);
                setSelectedStashIds(new Set());
                setIsStashSelectMode(true);
              }}
              className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-full bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select</span>
            </button>
          )}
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
        </div>

        <StashBatchBar
          active={isStashSelectMode && canSelectStash}
          selected={selectedStashItems}
          selectableCount={filteredStashEntries.length}
          onSelectAll={() => {
            setSelectedStashIds(new Set(filteredStashEntries.map(({ item }) => item.id)));
            setIsStashTableExpanded(true);
          }}
          onClearSelection={() => setSelectedStashIds(new Set())}
          onDone={exitStashSelectMode}
          onHiddenChange={setHiddenStashIds}
          updateMilkStashItem={updateMilkStashItem}
          deleteMilkStashItem={deleteMilkStashItem}
          addRoutineRecord={addRoutineRecord}
          profileId={activeProfile?.id ?? null}
          defaultLoggedBy={formLoggedBy.trim() || defaultLoggedBy}
          todayDate={getCurrentDateStr}
          nowTime={getCurrentTimeStr}
          locationLabel={formatStorageLocationLabel}
        />

        {/* Inventory Table */}
        {filteredStashEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
            {stashFilter === 'history'
              ? 'No used or discarded batches yet.'
              : 'No milk in the stash. Pumps saved with a volume appear here, or add milk with the + button above.'}
          </div>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300 text-xs">
                {isStashSelectMode && canSelectStash && (
                  <li className="px-4 py-2 bg-stone-50/80 dark:bg-stone-800/50">
                    <label className="inline-flex items-center gap-2.5 min-h-9 text-xs font-bold text-stone-900 dark:text-white cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label="Select all bags"
                        checked={selectedStashItems.length > 0 && selectedStashItems.length === filteredStashEntries.length}
                        ref={(el) => {
                          if (el)
                            el.indeterminate =
                              selectedStashItems.length > 0 && selectedStashItems.length < filteredStashEntries.length;
                        }}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedStashIds(new Set(filteredStashEntries.map(({ item }) => item.id)));
                            setIsStashTableExpanded(true);
                          } else {
                            setSelectedStashIds(new Set());
                          }
                        }}
                        className="w-5 h-5 rounded border-stone-300 text-emerald-600 cursor-pointer"
                      />
                      <span>All {filteredStashEntries.length} bags in this list</span>
                    </label>
                  </li>
                )}
                {visibleStashRows.filter(({ item }) => !isPendingDelete(`stash:${item.id}`)).map(({ item, freshness }) => {
                  const isActive = item.status === 'available' || item.status === 'thawing';
                  const isUsing = usingStashId === item.id;
                  const isMoving = movingStashId === item.id;
                  const isSelecting = isStashSelectMode && canSelectStash;
                  const isPicked = isSelecting && selectedStashIds.has(item.id);
                  const batchLabel =
                    item.containerLabel ||
                    buildDefaultBatchLabel(inferContainerType(item), item.expressedDate, item.expressedTime);
                  const movedAt = item.lastMovedAt ?? item.movementHistory?.[item.movementHistory.length - 1]?.movedAt;
                  const iconBtn =
                    'w-9 h-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 transition-colors cursor-pointer';

                  return (
                    <React.Fragment key={item.id}>
                      <li
                        onClick={isSelecting ? () => toggleStashSelected(item.id) : undefined}
                        aria-selected={isSelecting ? isPicked : undefined}
                        className={`px-4 py-2.5 flex items-center gap-3 transition-colors ${
                          isPicked
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                            : isUsing || isMoving
                              ? 'bg-stone-50/70 dark:bg-stone-800/40'
                              : ''
                        } ${isSelecting ? 'cursor-pointer' : ''}`}
                      >
                        {/* Left: tick box in select mode, otherwise the bag's actions */}
                        {isSelecting ? (
                          <span className="shrink-0" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${batchLabel}`}
                              checked={isPicked}
                              onChange={() => toggleStashSelected(item.id)}
                              className="w-5 h-5 rounded border-stone-300 text-emerald-600 cursor-pointer"
                            />
                          </span>
                        ) : (
                          <div className="shrink-0 w-[7.5rem] flex flex-col gap-1.5">
                            {isActive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMovingStashId(null);
                                  if (!isUsing) {
                                    setUseDate(getCurrentDateStr());
                                    setUseTime(getCurrentTimeStr());
                                    setUseLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
                                    setUseAmountMl(String(item.remainingVolumeMl));
                                  }
                                  setUsingStashId(isUsing ? null : item.id);
                                }}
                                aria-expanded={isUsing}
                                className={`h-9 w-full text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                                  isUsing
                                    ? 'text-white bg-emerald-600 border-emerald-600'
                                    : 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border-emerald-200 dark:border-emerald-800'
                                }`}
                              >
                                Use
                              </button>
                            )}
                            <div className="flex items-center gap-1.5">
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUsingStashId(null);
                                    if (!isMoving) {
                                      setMoveDate(getCurrentDateStr());
                                      setMoveTime(getCurrentTimeStr());
                                      setMoveLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
                                    }
                                    setMovingStashId(isMoving ? null : item.id);
                                  }}
                                  aria-expanded={isMoving}
                                  className={`${iconBtn} ${
                                    isMoving
                                      ? 'text-sky-700 dark:text-sky-300 border-sky-400'
                                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-white hover:border-sky-400'
                                  }`}
                                  title="Move or thaw"
                                  aria-label="Move or thaw this bag"
                                >
                                  <ArrowRightLeft className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => runWithEditAuth(() => openEditStash(item))}
                                className={`${iconBtn} text-stone-500 hover:text-stone-900 dark:hover:text-white`}
                                title="Edit bag"
                                aria-label="Edit bag"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (usingStashId === item.id) setUsingStashId(null);
                                  if (movingStashId === item.id) setMovingStashId(null);
                                  deleteWithUndo(`stash:${item.id}`, `${item.remainingVolumeMl} mL bag`, () =>
                                    void deleteMilkStashItem(item.id)
                                  );
                                }}
                                className={`${iconBtn} text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300`}
                                title="Delete bag"
                                aria-label="Delete bag"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Right: what the bag is, laid out like a Records row */}
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span className="flex items-baseline justify-between gap-2 min-w-0">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">
                              {formatStorageLocationLabel(item.location)}
                              {item.status === 'thawing' ? ' · thawing' : ''}
                            </span>
                            <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">
                              {item.remainingVolumeMl} mL
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5 text-xs min-w-0">
                            {item.notes && <RemarkTooltipCell remark={item.notes} label="Notes" />}
                            {isActive ? (
                              <span
                                className={`truncate font-semibold ${
                                  freshness.state === 'expired'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : freshness.state === 'use-soon'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                                title={freshness.formulaSummary}
                              >
                                {freshness.label}
                                <span className="font-normal text-stone-500 dark:text-stone-400"> · {freshness.detail}</span>
                              </span>
                            ) : (
                              <span className="truncate font-semibold text-stone-500 dark:text-stone-400">
                                {item.status === 'used' ? 'Used' : 'Discarded'}
                                {item.usedAt ? ` · ${formatCompactTimestamp(item.usedAt)}` : ''}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {[
                              `${formatDateWords(item.expressedDate)}${item.expressedTime ? ` ${item.expressedTime.slice(0, 5)}` : ''}`,
                              item.loggedBy || null,
                              item.remainingVolumeMl !== item.initialVolumeMl ? `${item.initialVolumeMl} mL at first` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                            {batchLabel} · {getContainerTypeMeta(inferContainerType(item)).label} ×{item.containerCount ?? 1}
                            {item.sourceMethod ? ` · ${item.sourceMethod === 'hand' ? 'Hand' : 'Pump'}` : ''}
                            {movedAt
                              ? ` · moved ${formatCompactTimestamp(movedAt)}${
                                  (item.movementHistory?.length ?? 0) > 1 ? ` (${item.movementHistory?.length} times)` : ''
                                }`
                              : ''}
                          </span>
                        </div>
                      </li>

                      {/* Inline Use / Deduct Bar */}
                      {isUsing && !isSelecting && (
                        <li className="bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Use:
                                </span>
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number" inputMode="decimal"
                                    min="0.1"
                                    step="0.1"
                                    max={item.remainingVolumeMl}
                                    value={useAmountMl}
                                    onChange={(e) => setUseAmountMl(e.target.value)}
                                    className="w-18 px-2 py-1 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <span className="text-[0.6875rem] text-stone-500">
                                    / {item.remainingVolumeMl} mL
                                  </span>
                                </div>
                                <input
                                  type="date"
                                  aria-label="Use date"
                                  value={useDate}
                                  onChange={(e) => setUseDate(e.target.value)}
                                  className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <input
                                  type="time"
                                  aria-label="Use time"
                                  value={useTime}
                                  onChange={(e) => setUseTime(e.target.value)}
                                  className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <input
                                  type="text"
                                  aria-label="Caregiver"
                                  value={useLoggedBy}
                                  onChange={(e) => setUseLoggedBy(e.target.value)}
                                  placeholder={defaultLoggedBy}
                                  className="w-22 px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={useAlsoLogRoutine}
                                    onChange={(e) => setUseAlsoLogRoutine(e.target.checked)}
                                    className="rounded border-stone-300 text-emerald-600"
                                  />
                                  <span>Log EBM to Routine</span>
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
                          </div>
                        </li>
                      )}

                      {/* Inline Move / Thaw Bar with editable Movement Timestamp & Logged By */}
                      {isMoving && !isSelecting && (
                        <li className="bg-sky-50/50 dark:bg-sky-950/20 px-4 py-3">
                          <div>
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                    Movement time:
                                  </span>
                                  <input
                                    type="date"
                                    aria-label="Movement date"
                                    value={moveDate}
                                    onChange={(e) => setMoveDate(e.target.value)}
                                    className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <input
                                    type="time"
                                    aria-label="Movement time"
                                    value={moveTime}
                                    onChange={(e) => setMoveTime(e.target.value)}
                                    className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <label className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                                    <span>By</span>
                                    <input
                                      type="text"
                                      value={moveLoggedBy}
                                      onChange={(e) => setMoveLoggedBy(e.target.value)}
                                      placeholder={defaultLoggedBy}
                                      className="w-22 px-2 py-1 text-xs font-normal bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                    />
                                  </label>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setMovingStashId(null)}
                                  className="px-2.5 py-1 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                                >
                                  Close
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Move batch to:
                                </span>
                                {APP_CONFIG.breastfeeding.stashLocations.map((loc) => {
                                  const isCurrent = item.location === loc.value;
                                  const isFrozen =
                                    item.location === 'freezer' ||
                                    item.location === 'deep-freezer';
                                  const willThawFridge = isFrozen && loc.value === 'fridge';
                                  const willThawRoom = isFrozen && loc.value === 'room';
                                  return (
                                    <button
                                      key={loc.value}
                                      type="button"
                                      disabled={isCurrent}
                                      onClick={() => void handleMoveStashLocation(item, loc.value)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-sky-400 text-stone-800 dark:text-stone-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      {willThawFridge
                                        ? `Thaw in Fridge (${formatShortDurationLimit(milkFreshnessConfig.rules.thawedInFridge.maxHours)})`
                                        : willThawRoom
                                          ? `Thaw at Room (${formatShortDurationLimit(milkFreshnessConfig.rules.thawedAtRoom.maxHours)})`
                                          : loc.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </li>
                      )}
                    </React.Fragment>
                  );
                })}
          </ul>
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
          </>
        )}
      </div>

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
      {(() => {
        const counts: Record<SessionFilterMode, number> = {
          latch: loggerFilteredSessions.filter((s) => s.sessionType === 'latch').length,
          expression: loggerFilteredSessions.filter((s) => s.sessionType === 'expression').length,
          stash: stashEvents.length,
        };
        const total = nursingRecords.length;
        const totalDays = countDays(nursingRecords, (r) => r.date);
        const canExpand = totalDays > recordDayLimit;
        // Several kinds can be picked; kept in the toggle's order. Empty shows all.
        const pickFilter = (next: SessionFilterMode[]) => {
          setSessionFilter(NURSING_RECORD_TOGGLE.map((t) => t.id).filter((id) => next.includes(id)));
          setIsSessionTableExpanded(false);
        };
        return (
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
                <div className="flex items-center gap-1.5">
                {total > 0 && <UnfoldAllButton folds={recordDayFolds} />}
                {availableLoggers.length > 1 && (
                  <CaregiverFilter
                    loggers={availableLoggers}
                    value={historyLoggerFilter}
                    onChange={(v) => {
                      setHistoryLoggerFilter(v);
                      setIsSessionTableExpanded(false);
                    }}
                    label="Filter sessions by caregiver"
                  />
                )}
                </div>
              </div>
              <KindToggle
                label="Show records of"
                className="flex-wrap"
                items={NURSING_RECORD_TOGGLE.filter((t) => t.id !== 'stash' || counts.stash > 0 || sessionFilter.includes('stash')).map((t) => ({
                  kind: t.kind,
                  label: t.label,
                  count: counts[t.id],
                }))}
                selected={NURSING_RECORD_TOGGLE.filter((t) => sessionFilter.includes(t.id)).map((t) => t.kind)}
                onToggle={(kind) => {
                  const id = NURSING_RECORD_TOGGLE.find((t) => t.kind === kind)!.id;
                  pickFilter(sessionFilter.includes(id) ? sessionFilter.filter((f) => f !== id) : [...sessionFilter, id]);
                }}
                all={{ selected: sessionFilter.length === 0, onSelect: () => pickFilter([]), count: counts.latch + counts.expression + stashEvents.filter((e) => !(e.kind === 'stored' && e.item.sourceSessionId)).length }}
              />
            </div>

            <DraftRecords profileId={activeProfile?.id} forms={NURSING_DRAFT_FORMS} family />

            {total === 0 ? (
              <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                {sessionFilter.length > 1
                  ? 'Nothing of these kinds logged yet.'
                  : sessionFilter[0] === 'latch'
                  ? 'No latches logged yet. Tap Latch to add one.'
                  : sessionFilter.length === 0
                    ? 'Nothing logged yet. Tap Pump or Latch, or use the live timer.'
                    : sessionFilter[0] === 'stash'
                      ? 'No stash batches yet. Tap + in Milk stash, or choose Fridge or Freezer when you log a pump.'
                      : 'No pump sessions logged yet. Tap Pump to add one.'}
              </div>
            ) : (
              <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
                {(isSessionTableExpanded ? nursingRecords : limitToDays(nursingRecords, (r) => r.date, recordDayLimit)).map((rec, idx, shown) => {
                  const startsDay = idx === 0 || shown[idx - 1].date !== rec.date;
                  // Same day heading as Routine and Growth records: day, age, totals (round 3 review, U15).
                  const dayHeader = startsDay && (() => {
                    const daySessions = nursingRecords.filter((r) => r.date === rec.date && r.type !== 'stash');
                    let pumpMl = 0;
                    let pumps = 0;
                    let latches = 0;
                    for (const r of daySessions) {
                      if (r.type === 'stash') continue;
                      if (r.s.sessionType === 'latch') latches += 1;
                      else {
                        pumps += 1;
                        pumpMl = roundMl(pumpMl + (r.s.volumeMl ?? 0));
                      }
                    }
                    const totals = [
                      pumps ? `${pumpMl} mL pumped (${pumps})` : null,
                      latches ? `${latches} ${latches === 1 ? 'latch' : 'latches'}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const age =
                      activeProfile?.type === 'baby' ? formatAgeFromBirthDate(activeProfile.dateOfEvent, rec.date) : null;
                    return (
                      <li>
                        <DayFoldHeading
                          label={formatDayLabel(rec.date)}
                          ageLabel={age}
                          totals={totals}
                          count={nursingRecords.filter((r) => r.date === rec.date).length}
                          open={recordDayFolds.isOpen(rec.date)}
                          onToggle={() => recordDayFolds.toggle(rec.date)}
                        />
                      </li>
                    );
                  })();
                  // A folded day shows its heading only.
                  if (!recordDayFolds.isOpen(rec.date)) {
                    return startsDay ? <React.Fragment key={rec.key}>{dayHeader}</React.Fragment> : null;
                  }
                  // Today lists its latest few rows until "Show all"; the button sits under the last listed row.
                  const dayRows = nursingRecords.filter((r) => r.date === rec.date);
                  const dayPos = dayRows.indexOf(rec);
                  const dayShown = Math.min(dayRows.length, recordDayFolds.rowLimit(rec.date));
                  if (dayPos >= dayShown) return null;
                  const dayMore = dayPos === dayShown - 1 &&
                    rec.date === recordDayFolds.today &&
                    !recordDayFolds.allOpen &&
                    dayRows.length > foldedLogLimit && (
                    <li>
                      <TodayShowAllButton folds={recordDayFolds} date={rec.date} count={dayRows.length} />
                    </li>
                  );
                  if (rec.type === 'stash') {
                    const e = rec.e;
                    return (
                      <React.Fragment key={rec.key}>
                        {dayHeader}
                        <li className="px-4 py-2.5 flex items-center gap-3">
                          <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                            {e.time || '–'}
                          </span>
                          <RecordKindTile kind="stash" />
                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span className="flex items-baseline justify-between gap-2 min-w-0">
                              <span className={`text-[0.8125rem] font-semibold truncate ${e.kind === 'discarded' ? 'text-rose-700 dark:text-rose-300' : 'text-stone-900 dark:text-white'}`}>
                                {e.title}
                              </span>
                              <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">
                                {e.kind === 'stored' ? `${e.item.initialVolumeMl} mL` : e.item.status === 'available' || e.item.status === 'thawing' ? `${e.item.remainingVolumeMl} mL left` : ''}
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              <span className="min-w-0 break-words">{[e.loggedBy || null, e.detail].filter(Boolean).join(' · ')}</span>
                              {e.kind === 'stored' && e.item.notes && <RemarkTooltipCell remark={e.item.notes} label="Notes" />}
                            </div>
                          </div>
                          <div className="flex items-center shrink-0 -mr-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                runWithEditAuth(() => {
                                  setIsStashPanelOpen(true);
                                  openEditStash(e.item);
                                  window.requestAnimationFrame(() =>
                                    document.getElementById('nursing-stash')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                  );
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                              title="Edit batch"
                              aria-label={`Edit stash batch ${e.detail} ${formatDayLabel(e.date)} ${e.time}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      {dayMore}
                    </React.Fragment>
                    );
                  }
                  const s = rec.s;
                  const isLatch = s.sessionType === 'latch';
                  const isHand = !isLatch && s.method === 'hand';
                  const typeLabel = isLatch ? 'Latch' : isHand ? 'Hand' : 'Pump';
                  const durationLabel = formatSessionDuration(s.durationMin, s.durationSec, true);
                  const mainValue = isLatch
                    ? durationLabel
                    : s.volumeMl !== undefined && s.volumeMl > 0
                      ? `${s.volumeMl} mL`
                      : s.durationMin > 0 || (s.durationSec ?? 0) > 0
                        ? durationLabel
                        : '—';
                  const split = isLatch
                    ? s.leftDurationSec !== undefined || s.rightDurationSec !== undefined
                      ? `Left ${formatSessionDuration(0, s.leftDurationSec ?? 0).replace(/^0 min$/, '0')} · Right ${formatSessionDuration(0, s.rightDurationSec ?? 0).replace(/^0 min$/, '0')}`
                      : s.leftDurationMin !== undefined || s.rightDurationMin !== undefined
                        ? `Left ${s.leftDurationMin ?? 0} · Right ${s.rightDurationMin ?? 0}`
                        : formatSideLabel(s.side)
                    : s.leftVolumeMl !== undefined || s.rightVolumeMl !== undefined
                      ? `Left ${s.leftVolumeMl ?? 0} · Right ${s.rightVolumeMl ?? 0}`
                      : s.volumeMl && (s.durationMin > 0 || (s.durationSec ?? 0) > 0)
                        ? durationLabel
                        : '';
                  const detail = [
                    !isLatch && s.storageLocation
                      ? s.storageLocation === 'fed-fresh'
                        ? 'Fed fresh'
                        : formatStorageLocationLabel(s.storageLocation)
                      : null,
                    s.comfortLevel && s.comfortLevel !== 'comfortable' ? formatComfortLabel(s.comfortLevel) : null,
                  ].filter(Boolean);
                  return (
                    <React.Fragment key={s.id}>
                    {dayHeader}
                    <li
                      onClick={(ev) => {
                        if ((ev.target as HTMLElement).closest('button, a, input, [role="tooltip"]')) return;
                        runWithEditAuth(() => loadSessionIntoForm(s));
                      }}
                      className="px-4 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
                    >
                      <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                        {s.time ? s.time.slice(0, 5) : '–'}
                      </span>
                      <RecordKindTile kind={isLatch ? 'latch' : 'pump'} />
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="flex items-baseline justify-between gap-2 min-w-0">
                          <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">{typeLabel}</span>
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">{mainValue}</span>
                        </span>
                        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                          <span className="truncate">
                            {[s.loggedBy || null, ...detail].filter(Boolean).join(' · ') || 'Session'}
                          </span>
                          {s.notes && <RemarkTooltipCell remark={s.notes} label="Notes" />}
                        </div>
                        {split && <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{split}</span>}
                      </div>
                      <div className="flex items-center shrink-0 -mr-1.5">
                        <button
                          type="button"
                          onClick={() => runWithEditAuth(() => loadSessionIntoForm(s))}
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Edit session"
                          aria-label={`Edit ${typeLabel.toLowerCase()} session ${s.date} ${s.time || ''}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {(
                          <button
                            type="button"
                            onClick={() =>
                              deleteWithUndo(`nursing:${s.id}`, `${typeLabel.toLowerCase()} ${s.time ? s.time.slice(0, 5) : ''}`.trim(), () =>
                                void deleteBreastfeedingSession(s.id)
                              )
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete session"
                            aria-label={`Delete ${typeLabel.toLowerCase()} session ${s.date} ${s.time || ''}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                    {dayMore}
                    </React.Fragment>
                  );
                })}
              </ul>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setIsSessionTableExpanded((prev) => !prev)}
                aria-expanded={isSessionTableExpanded}
                className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isSessionTableExpanded ? `Show latest ${recordDayLimit} days` : `Show all ${totalDays} days`}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${isSessionTableExpanded ? 'rotate-180' : ''}`}
                />
              </button>
            )}
            <OlderHistoryNote className="m-3" />
          </div>
        );
      })()}

      {/* Pump schedule settings */}
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
          onClick={() => setIsScheduleModalOpen(false)}
        >
          <div
            className="bae-panel bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 w-full sm:max-w-lg shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  Pump schedule and daily goals
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Pump every (hours)
                  </label>
                  <input
                    type="number" inputMode="decimal"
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
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    First pump of the day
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
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Pumps a day
                  </label>
                  <input
                    type="number" inputMode="decimal"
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
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Daily goal (mL)
                  </label>
                  <input
                    type="number" inputMode="decimal"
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

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(breastfeedingSchedule.nightIntervalHours ?? 0) > 0}
                    onChange={(e) => {
                      const d = APP_CONFIG.breastfeeding.nightInterval;
                      updateBreastfeedingSchedule(
                        e.target.checked
                          ? {
                              nightIntervalHours: d.defaultHours,
                              nightStart: breastfeedingSchedule.nightStart ?? d.defaultStart,
                              nightEnd: breastfeedingSchedule.nightEnd ?? d.defaultEnd,
                            }
                          : { nightIntervalHours: 0 }
                      );
                    }}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Longer gap at night
                </label>
                {(breastfeedingSchedule.nightIntervalHours ?? 0) > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Night gap (h)
                      <input
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.breastfeeding.intervalHoursBounds.min}
                        max={12}
                        step={APP_CONFIG.breastfeeding.intervalHoursBounds.step}
                        value={breastfeedingSchedule.nightIntervalHours}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val) && val >= APP_CONFIG.breastfeeding.intervalHoursBounds.min && val <= 12) {
                            updateBreastfeedingSchedule({ nightIntervalHours: val });
                          }
                        }}
                        className="mt-1 w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                      />
                    </label>
                    {(
                      [
                        { key: 'nightStart', label: 'Night from' },
                        { key: 'nightEnd', label: 'Night to' },
                      ] as const
                    ).map((f) => (
                      <label key={f.key} className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                        {f.label}
                        <input
                          type="time"
                          value={breastfeedingSchedule[f.key] ?? APP_CONFIG.breastfeeding.nightInterval[f.key === 'nightStart' ? 'defaultStart' : 'defaultEnd']}
                          onChange={(e) => {
                            if (e.target.value) updateBreastfeedingSchedule({ [f.key]: e.target.value });
                          }}
                          className="mt-1 w-full px-2 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!breastfeedingSchedule.weaning}
                    onChange={(e) =>
                      updateBreastfeedingSchedule({
                        weaning: e.target.checked
                          ? {
                              startDate: toLocalYmd(new Date()),
                              stepDays: APP_CONFIG.breastfeeding.weaning.defaultStepDays,
                              fromSessions: breastfeedingSchedule.dailySessionsTarget,
                            }
                          : null,
                      })
                    }
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Weaning plan: drop one session at a time
                </label>
                {breastfeedingSchedule.weaning && (
                  <>
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Days between each step
                      <input
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.breastfeeding.weaning.minStepDays}
                        max={APP_CONFIG.breastfeeding.weaning.maxStepDays}
                        value={breastfeedingSchedule.weaning.stepDays}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          const { minStepDays, maxStepDays } = APP_CONFIG.breastfeeding.weaning;
                          if (breastfeedingSchedule.weaning && Number.isFinite(val) && val >= minStepDays && val <= maxStepDays) {
                            updateBreastfeedingSchedule({ weaning: { ...breastfeedingSchedule.weaning, stepDays: val } });
                          }
                        }}
                        className="mt-1 w-24 px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                      />
                    </label>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Started {formatDateWords(breastfeedingSchedule.weaning.startDate)} from{' '}
                      {breastfeedingSchedule.weaning.fromSessions} sessions a day. {NURSING_GUIDANCE.weaning.text}{' '}
                      <a
                        href={NURSING_SOURCES.nhsHowToStop.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2"
                      >
                        Source: {NURSING_SOURCES.nhsHowToStop.label}
                      </a>
                    </p>
                  </>
                )}
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                  Usual method
                </label>
                <div className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800">
                  {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={breastfeedingSchedule.preferredMethod === m.value}
                      onClick={() => {
                        updateBreastfeedingSchedule({ preferredMethod: m.value });
                        setExprMethod(m.value);
                        setFormMethod(m.value);
                      }}
                      className={`h-9 flex-1 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        breastfeedingSchedule.preferredMethod === m.value
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      {m.value === 'pump' ? 'Pump' : 'Hand'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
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
                  className="min-h-11 px-5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Freshness Formula Config & Storage Guide Modal */}
      {isStorageGuideOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
          onClick={() => setIsStorageGuideOpen(false)}
        >
          <div
            className="bae-panel bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 w-full sm:max-w-2xl overflow-y-auto shadow-2xl pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between sticky top-0 bg-white dark:bg-stone-900 z-10">
              <div className="flex items-center gap-2">
                <Beaker className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  Milk freshness rules
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsStorageGuideOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Formula Calculation Mode Selector */}
              <div className="space-y-2">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  How freshness is counted
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        mode: 'cumulative_fraction' as MilkFreshnessCalculationMode,
                        title: 'Weighted Shelf-Life Budget',
                        equation: 'Remaining = (1 − Σ Δtᵢ / Lᵢ) × L_current',
                        desc: 'Tracks cumulative fraction consumed across every recorded movement condition and caps thawed batches at their thawed window.',
                      },
                      {
                        mode: 'movement_anchor' as MilkFreshnessCalculationMode,
                        title: 'Latest-Movement Anchor',
                        equation: 'Remaining = L_active − (Now − t_anchor)',
                        desc: 'Anchors remaining freshness to the latest recorded movement or thaw timestamp (or expression time if unmoved).',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = milkFreshnessConfig.calculationMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() =>
                          updateMilkFreshnessConfig({ calculationMode: opt.mode })
                        }
                        className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer space-y-1 ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                            : 'border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-stone-900 dark:text-white">
                            {opt.title}
                          </span>
                          {selected && (
                            <span className="text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[0.6875rem] text-sky-700 dark:text-sky-300">
                          {opt.equation}
                        </div>
                        <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable Per-Condition Shelf Life & Warning Thresholds */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Storage limits
                  </span>
                  <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Expired &le; 0h · Use Soon &le; Warn · Fresh &gt; Warn
                  </span>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-800">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                        <th className="py-2.5 px-3.5">Storage Condition</th>
                        <th className="py-2.5 px-3.5">Max Shelf Life (hours)</th>
                        <th className="py-2.5 px-3.5">Use Soon Warn (hours)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                      {(
                        [
                          {
                            key: 'room' as MilkStorageConditionKey,
                            label: 'Room Temp (≤ 25°C / 77°F)',
                            step: 0.5,
                          },
                          {
                            key: 'fridge' as MilkStorageConditionKey,
                            label: 'Refrigerator (4°C / 40°F)',
                            step: 1,
                          },
                          {
                            key: 'freezer' as MilkStorageConditionKey,
                            label: 'Standard Freezer (-18°C / 0°F)',
                            step: 24,
                          },
                          {
                            key: 'deep-freezer' as MilkStorageConditionKey,
                            label: 'Deep Freezer (-20°C / -4°F)',
                            step: 24,
                          },
                          {
                            key: 'thawedInFridge' as MilkStorageConditionKey,
                            label: 'Thawed in Fridge',
                            step: 1,
                          },
                          {
                            key: 'thawedAtRoom' as MilkStorageConditionKey,
                            label: 'Thawed at Room Temp',
                            step: 0.5,
                          },
                        ] as const
                      ).map(({ key, label, step }) => {
                        const rule = milkFreshnessConfig.rules[key];
                        return (
                          <tr key={key}>
                            <td className="py-2 px-3.5 font-semibold text-stone-900 dark:text-white">
                              {label}
                            </td>
                            <td className="py-2 px-3.5">
                              <div className="inline-flex items-center gap-2">
                                <input
                                  type="number" inputMode="decimal"
                                  min="0.5"
                                  step={step}
                                  value={rule.maxHours}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    if (Number.isFinite(val) && val >= 0.5) {
                                      updateMilkFreshnessConfig({
                                        rules: {
                                          ...milkFreshnessConfig.rules,
                                          [key]: {
                                            ...rule,
                                            maxHours: val,
                                            warnHours: Math.min(rule.warnHours, val),
                                          },
                                        },
                                      });
                                    }
                                  }}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg"
                                />
                                <span className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400">
                                  ({formatShortDurationLimit(rule.maxHours)})
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3.5">
                              <div className="inline-flex items-center gap-2">
                                <input
                                  type="number" inputMode="decimal"
                                  min="0"
                                  step={step >= 24 ? 12 : 0.5}
                                  value={rule.warnHours}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    if (Number.isFinite(val) && val >= 0) {
                                      updateMilkFreshnessConfig({
                                        rules: {
                                          ...milkFreshnessConfig.rules,
                                          [key]: {
                                            ...rule,
                                            warnHours: Math.min(val, rule.maxHours),
                                          },
                                        },
                                      });
                                    }
                                  }}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg"
                                />
                                <span className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400">
                                  ({formatShortDurationLimit(rule.warnHours)})
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5 text-[0.6875rem] text-stone-600 dark:text-stone-300">
                <p>
                  <strong className="text-stone-900 dark:text-white">FIFO Rotation &amp; Thawing:</strong>{' '}
                  Always thaw and feed oldest batches first. Moving a frozen batch to Fridge or Room records a movement timestamp and applies the thawed shelf-life limit; never refreeze thawed milk.
                </p>
                <p>
                  <strong className="text-stone-900 dark:text-white">Safe Warming:</strong>{' '}
                  Swirl gently rather than shaking; warm in lukewarm water and avoid microwaving. Leftover milk from a feed should be used within 2 hours.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={milkFreshnessConfig.roomIsWarm === true}
                    onChange={(e) => updateMilkFreshnessConfig({ roomIsWarm: e.target.checked })}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Room is warmer than 25°C (no air-con)
                </label>
                {milkFreshnessConfig.roomIsWarm && (
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
                    {NURSING_GUIDANCE.warmRoom.text} Milk logged at room temperature shows a reminder.{' '}
                    <a
                      href={NURSING_SOURCES.healthHubStorage.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      Source: {NURSING_SOURCES.healthHubStorage.label}
                    </a>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => updateMilkFreshnessConfig({ rules: SG_HEALTHHUB_FRESHNESS_RULES })}
                  title="Room 4 h, fridge 48 h, thawed in fridge 24 h, freezer 3 to 6 months, deep freezer 6 to 12 months"
                  className="px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl cursor-pointer"
                >
                  Use Singapore HealthHub times
                </button>
                <button
                  type="button"
                  onClick={resetMilkFreshnessConfig}
                  className="min-h-11 px-2 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to CDC and AAP times</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsStorageGuideOpen(false)}
                  className="min-h-11 px-5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
