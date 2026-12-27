import type {
  MilkFreshnessConfig,
  MilkStashItem,
  MilkStashLocation,
  MilkStashMovement,
  MilkStorageConditionKey,
} from '../types';
import { getLocalTodayDateStr as getCurrentDateStr } from './ageCalculator';

/**
 * How long a stash bag or bottle still keeps, from the family's storage limits. Moved unchanged out
 * of the Nursing helpers so the feed form and Overview can leave expired milk out too.
 */
export function parseLocalDateTimeMs(dateStr: string, timeStr: string): number | null {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

export function formatDurationRemaining(ms: number): string {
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

export function parseTimestampMs(raw?: string): number | null {
  if (!raw) return null;
  // Support local "YYYY-MM-DDTHH:mm" without timezone suffix as local wall clock
  const localMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (localMatch && !raw.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(raw)) {
    return parseLocalDateTimeMs(localMatch[1], localMatch[2]);
  }
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatCompactTimestamp(raw?: string): string {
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

export function getActiveConditionKey(
  location: MilkStashLocation,
  isThawed: boolean
): MilkStorageConditionKey {
  if (isThawed && location === 'fridge') return 'thawedInFridge';
  if (isThawed && location === 'room') return 'thawedAtRoom';
  return location;
}

export interface StashFreshnessInfo {
  expiresAtMs: number;
  remainingMs: number;
  state: 'expired' | 'use-soon' | 'fresh';
  label: string;
  detail: string;
  formulaSummary: string;
  isThawed: boolean;
  refrozenWarning: boolean;
}

export function computeStashFreshness(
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

/** Milk still in the stash (not used or thrown away) that has not passed its storage limit at `atMs`. */
export function isStashUsableAt(item: MilkStashItem, atMs: number, config: MilkFreshnessConfig): boolean {
  return (
    (item.status === 'available' || item.status === 'thawing') &&
    item.remainingVolumeMl > 0 &&
    computeStashFreshness(item, atMs, config).state !== 'expired'
  );
}
