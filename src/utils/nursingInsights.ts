import { APP_CONFIG } from '../appConfig';
import type { BreastfeedingSession, RoutineRecord } from '../types';

/** Pure calculations behind the Nursing tab insights and the stash planner. */

export function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Dates (YYYY-MM-DD) of the `count` days ending `endOffset` days before today (0 = today). */
export function dayWindow(count: number, endOffset: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - endOffset - i);
    out.push(toLocalYmd(d));
  }
  return out;
}

function expressedByDay(sessions: BreastfeedingSession[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    if (s.sessionType !== 'expression') continue;
    map.set(s.date, (map.get(s.date) ?? 0) + (s.volumeMl ?? 0));
  }
  return map;
}

export interface WeekComparison {
  thisAvgMl: number;
  prevAvgMl: number | null;
  changePct: number | null;
}

/** Average expressed mL per day over the last 7 complete days against the 7 days before. */
export function compareWeeks(sessions: BreastfeedingSession[], now: Date = new Date()): WeekComparison | null {
  const byDay = expressedByDay(sessions);
  const sum = (days: string[]) => days.reduce((acc, d) => acc + (byDay.get(d) ?? 0), 0);
  const thisTotal = sum(dayWindow(7, 1, now));
  const prevTotal = sum(dayWindow(7, 8, now));
  if (thisTotal <= 0) return null;
  const thisAvgMl = Math.round(thisTotal / 7);
  if (prevTotal <= 0) return { thisAvgMl, prevAvgMl: null, changePct: null };
  return {
    thisAvgMl,
    prevAvgMl: Math.round(prevTotal / 7),
    changePct: Math.round(((thisTotal - prevTotal) / prevTotal) * 100),
  };
}

/** Average expressed-milk (EBM) bottle intake per day, over recent complete days that have a feed logged. */
export function averageDailyEbmIntake(routine: RoutineRecord[], now: Date = new Date()): number | null {
  const days = new Set(dayWindow(APP_CONFIG.breastfeeding.insights.intakeLookbackDays, 1, now));
  const byDay = new Map<string, number>();
  for (const r of routine) {
    if (!r.date || !days.has(r.date)) continue;
    const ml = Number(r.emb_mL) || 0;
    if (ml <= 0) continue;
    byDay.set(r.date, (byDay.get(r.date) ?? 0) + ml);
  }
  if (byDay.size === 0) return null;
  let total = 0;
  byDay.forEach((v) => {
    total += v;
  });
  return Math.round(total / byDay.size);
}

export interface SupplyVsIntake {
  expressedMl: number;
  drunkMl: number;
  netMl: number;
}

/** Today's expressed milk against the expressed milk the baby drank today (Routine). */
export function supplyVsIntakeToday(
  sessions: BreastfeedingSession[],
  routine: RoutineRecord[],
  now: Date = new Date()
): SupplyVsIntake | null {
  const today = toLocalYmd(now);
  const expressedMl = expressedByDay(sessions).get(today) ?? 0;
  let drunkMl = 0;
  for (const r of routine) {
    if (r.date === today) drunkMl += Number(r.emb_mL) || 0;
  }
  if (expressedMl <= 0 && drunkMl <= 0) return null;
  return { expressedMl, drunkMl, netMl: expressedMl - drunkMl };
}

export interface SideSplit {
  leftMl: number;
  rightMl: number;
  leftPct: number;
  sessions: number;
  days: number;
}

/** Left against right output over recent sessions that recorded each side. */
export function sideOutputSplit(sessions: BreastfeedingSession[], now: Date = new Date()): SideSplit | null {
  const lookback = APP_CONFIG.breastfeeding.insights.sideLookbackDays;
  const days = new Set(dayWindow(lookback, 0, now));
  let leftMl = 0;
  let rightMl = 0;
  let count = 0;
  for (const s of sessions) {
    if (s.sessionType !== 'expression' || !days.has(s.date)) continue;
    if (s.leftVolumeMl === undefined && s.rightVolumeMl === undefined) continue;
    leftMl += s.leftVolumeMl ?? 0;
    rightMl += s.rightVolumeMl ?? 0;
    count += 1;
  }
  const total = leftMl + rightMl;
  if (count === 0 || total <= 0) return null;
  return { leftMl, rightMl, leftPct: Math.round((leftMl / total) * 100), sessions: count, days: lookback };
}

export interface HourBlock {
  startHour: number;
  endHour: number;
  avgMl: number;
  sessions: number;
  isBest: boolean;
}

/** Average output per expression by time of day, in blocks of `hourBlockHours`. */
export function outputByTimeOfDay(sessions: BreastfeedingSession[], now: Date = new Date()): HourBlock[] | null {
  const { hourLookbackDays, hourBlockHours, minSessionsPerBlock } = APP_CONFIG.breastfeeding.insights;
  const days = new Set(dayWindow(hourLookbackDays, 0, now));
  const blocks = Math.ceil(24 / hourBlockHours);
  const totals = Array.from({ length: blocks }, () => ({ ml: 0, n: 0 }));
  for (const s of sessions) {
    if (s.sessionType !== 'expression' || !days.has(s.date)) continue;
    const ml = s.volumeMl ?? 0;
    if (ml <= 0) continue;
    const hour = parseInt((s.time || '').slice(0, 2), 10);
    if (!Number.isFinite(hour) || hour < 0 || hour > 23) continue;
    const idx = Math.floor(hour / hourBlockHours);
    totals[idx].ml += ml;
    totals[idx].n += 1;
  }
  const withData = totals.filter((t) => t.n > 0).length;
  if (withData < 2) return null;
  const out: HourBlock[] = totals.map((t, i) => ({
    startHour: i * hourBlockHours,
    endHour: Math.min(24, (i + 1) * hourBlockHours),
    avgMl: t.n > 0 ? Math.round(t.ml / t.n) : 0,
    sessions: t.n,
    isBest: false,
  }));
  let best: HourBlock | null = null;
  for (const b of out) {
    if (b.sessions < minSessionsPerBlock) continue;
    if (!best || b.avgMl > best.avgMl) best = b;
  }
  if (best) best.isBest = true;
  return out;
}

/** Days on which a power pump was logged (remark starts with the power pump tag). */
export function powerPumpDays(sessions: BreastfeedingSession[]): string[] {
  const tag = APP_CONFIG.breastfeeding.powerPump.noteTag.toLowerCase();
  const days = new Set<string>();
  for (const s of sessions) {
    if (s.sessionType === 'expression' && (s.notes ?? '').toLowerCase().startsWith(tag)) days.add(s.date);
  }
  return [...days].sort();
}

export interface PowerCourse {
  startDate: string;
  days: number;
  reminderTime?: string;
}

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  return toLocalYmd(new Date(y, (m || 1) - 1, (d || 1) + delta));
}

export interface PowerCourseStatus {
  /** Calendar day of the course today (1-based, capped at `days`). */
  dayNumber: number;
  days: number;
  doneDays: number;
  doneToday: boolean;
  finished: boolean;
  endDate: string;
}

/** Where a power pump course stands: one power pump a day counts as that day done. */
export function powerCourseStatus(
  course: PowerCourse,
  sessions: BreastfeedingSession[],
  now: Date = new Date()
): PowerCourseStatus {
  const today = toLocalYmd(now);
  const endDate = addDaysYmd(course.startDate, course.days - 1);
  const done = powerPumpDays(sessions).filter((d) => d >= course.startDate && d <= endDate);
  let dayNumber = 1;
  for (let i = 0; i < course.days; i += 1) {
    if (addDaysYmd(course.startDate, i) <= today) dayNumber = i + 1;
  }
  return {
    dayNumber,
    days: course.days,
    doneDays: done.length,
    doneToday: done.includes(today),
    finished: today > endDate || done.length >= course.days,
    endDate,
  };
}

export interface PowerCourseResult {
  beforeAvgMl: number;
  afterAvgMl: number;
  afterDays: number;
  changePct: number | null;
}

/** Average daily output in the days before a course against the complete days after it. */
export function powerCourseResult(
  course: PowerCourse,
  sessions: BreastfeedingSession[],
  now: Date = new Date()
): PowerCourseResult | null {
  const span = APP_CONFIG.breastfeeding.powerPump.course.compareDays;
  const today = toLocalYmd(now);
  const endDate = addDaysYmd(course.startDate, course.days - 1);
  const byDay = expressedByDay(sessions);
  let before = 0;
  for (let i = 1; i <= span; i += 1) before += byDay.get(addDaysYmd(course.startDate, -i)) ?? 0;
  let after = 0;
  let afterDays = 0;
  for (let i = 1; i <= span; i += 1) {
    const day = addDaysYmd(endDate, i);
    if (day >= today) break;
    after += byDay.get(day) ?? 0;
    afterDays += 1;
  }
  if (afterDays === 0 || before <= 0) return null;
  const beforeAvgMl = Math.round(before / span);
  const afterAvgMl = Math.round(after / afterDays);
  return {
    beforeAvgMl,
    afterAvgMl,
    afterDays,
    changePct: beforeAvgMl > 0 ? Math.round(((afterAvgMl - beforeAvgMl) / beforeAvgMl) * 100) : null,
  };
}
