import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSession,
  MilkContainerType,
  MilkStashItem,
  MilkStashLocation,
  MilkStorageLocation,
} from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';

export {
  computeStashFreshness,
  formatCompactTimestamp,
  formatDurationRemaining,
  getActiveConditionKey,
  parseLocalDateTimeMs,
  parseTimestampMs,
  type StashFreshnessInfo,
} from '../../../utils/stashFreshness';

/**
 * Helpers of the Nursing screen (formatting, stash freshness, schedule slots, record types),
 * moved out of BreastfeedingView.tsx unchanged so the screen file holds only the screen.
 */
/** Short chime + vibration for power pump step changes (silent if the browser blocks audio). */
export function playStepChime(soft = false) {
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
export function formatSessionDuration(min: number | undefined, sec: number | undefined, longUnit = false): string {
  if (sec !== undefined && sec > 0) {
    if (sec < 60) return `${sec} s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s === 0 ? `${m} min` : `${m} min ${String(s).padStart(2, '0')} s`;
  }
  return longUnit ? `${min ?? 0} min` : `${min ?? 0} min`;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatElapsedCompact(ms: number): string {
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

export function formatStorageLocationLabel(loc?: MilkStorageLocation | MilkStashLocation): string {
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

export function formatSideLabel(side: BreastSide): string {
  if (side === 'left') return 'Left';
  if (side === 'right') return 'Right';
  return 'Both';
}

export function formatComfortLabel(comfort?: BreastComfortLevel): string {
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

export function formatShortDurationLimit(hours: number): string {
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

export function getContainerTypeMeta(type?: MilkContainerType) {
  const list = APP_CONFIG.breastfeeding.containerTypes;
  return list.find((c) => c.value === type) ?? list[0];
}

export function inferContainerType(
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

export function buildDefaultBatchLabel(
  containerType: MilkContainerType,
  dateStr: string,
  timeStr: string
): string {
  const code = getContainerTypeMeta(containerType).code;
  const safeDate = (dateStr || getCurrentDateStr()).replace(/-/g, '');
  const safeTime = (timeStr || getCurrentTimeStr()).slice(0, 5).replace(':', '');
  return `${code}_${safeDate}-${safeTime}`;
}

export function generateDailyScheduleSlots(firstTimeHHMM: string, intervalHours: number, count: number): string[] {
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

export type StashFilterMode = 'available' | 'use-soon' | 'room' | 'fridge' | 'freezer' | 'deep-freezer' | 'expired' | 'history';
/** Kinds in the Nursing Records toggle; several can be picked at once (empty shows all). */
export type SessionFilterMode = 'expression' | 'latch' | 'stash';

/** One stash event in Records: a batch stored, moved, or finished (used or discarded). */
export interface StashEvent {
  key: string;
  item: MilkStashItem;
  kind: 'stored' | 'moved' | 'used' | 'discarded';
  date: string;
  time: string;
  title: string;
  detail: string;
  loggedBy?: string;
}

export type NursingRecord =
  | { key: string; date: string; sortKey: string; type: 'session'; s: BreastfeedingSession }
  | { key: string; date: string; sortKey: string; type: 'stash'; e: StashEvent };

export const NURSING_RECORD_TOGGLE: Array<{ id: SessionFilterMode; kind: DataKind; label: string }> = [
  { id: 'latch', kind: 'latch', label: 'Latch' },
  { id: 'expression', kind: 'pump', label: 'Pump' },
  { id: 'stash', kind: 'stash', label: 'Stash' },
];

/** Splits a stored timestamp ("YYYY-MM-DDTHH:mm" or ISO) into local date and time. */
export function splitStamp(stamp: string): { date: string; time: string } {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(stamp)) return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
  const d = new Date(stamp);
  if (Number.isNaN(d.getTime())) return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

export const RecordKindTile: React.FC<{ kind: DataKind }> = ({ kind }) => {
  const style = DATA_KINDS[kind];
  const Icon = style.icon;
  return (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
      <Icon className={`w-4 h-4 ${style.text}`} />
    </span>
  );
};
