import { careDayOf, careDayOfDateTime, careDayStartMs } from '../lib/dayTimes';
import { APP_CONFIG } from '../appConfig';
import type { BreastfeedingScheduleSettings, BreastfeedingSession, RoutineRecord } from '../types';
import { roundMl } from './mlAmount';

/** Pure calculations behind the Nursing tab insights and the stash planner. */

export function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The care day (breakpoint to breakpoint, see lib/dayTimes) a nursing session counts on. */
export const sessionDay = (s: Pick<BreastfeedingSession, 'date' | 'time'>): string => careDayOfDateTime(s.date, s.time);

/** Care days (YYYY-MM-DD) of the `count` days ending `endOffset` days before today (0 = today). */
export function dayWindow(count: number, endOffset: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  const today = careDayOf(now);
  for (let i = 0; i < count; i += 1) {
    out.push(careDayOf(careDayStartMs(today, -endOffset - i)));
  }
  return out;
}

function expressedByDay(sessions: BreastfeedingSession[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    if (s.sessionType !== 'expression') continue;
    map.set(sessionDay(s), (map.get(sessionDay(s)) ?? 0) + (s.volumeMl ?? 0));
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
  const thisAvgMl = roundMl(thisTotal / 7);
  if (prevTotal <= 0) return { thisAvgMl, prevAvgMl: null, changePct: null };
  return {
    thisAvgMl,
    prevAvgMl: roundMl(prevTotal / 7),
    changePct: Math.round(((thisTotal - prevTotal) / prevTotal) * 100),
  };
}

/** Average expressed-milk (EBM) bottle intake per day, over recent complete days that have a feed logged. */
export function averageDailyEbmIntake(routine: RoutineRecord[], now: Date = new Date()): number | null {
  const days = new Set(dayWindow(APP_CONFIG.breastfeeding.insights.intakeLookbackDays, 1, now));
  const byDay = new Map<string, number>();
  for (const r of routine) {
    const day = r.date ? careDayOfDateTime(r.date, r.time) : '';
    if (!days.has(day)) continue;
    const ml = Number(r.emb_mL) || 0;
    if (ml <= 0) continue;
    byDay.set(day, (byDay.get(day) ?? 0) + ml);
  }
  if (byDay.size === 0) return null;
  let total = 0;
  byDay.forEach((v) => {
    total += v;
  });
  return roundMl(total / byDay.size);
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
  const today = careDayOf(now);
  const expressedMl = expressedByDay(sessions).get(today) ?? 0;
  let drunkMl = 0;
  for (const r of routine) {
    if (r.date && careDayOfDateTime(r.date, r.time) === today) drunkMl += Number(r.emb_mL) || 0;
  }
  if (expressedMl <= 0 && drunkMl <= 0) return null;
  return { expressedMl: roundMl(expressedMl), drunkMl: roundMl(drunkMl), netMl: roundMl(expressedMl - drunkMl) };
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
    if (s.sessionType !== 'expression' || !days.has(sessionDay(s))) continue;
    if (s.leftVolumeMl === undefined && s.rightVolumeMl === undefined) continue;
    leftMl += s.leftVolumeMl ?? 0;
    rightMl += s.rightVolumeMl ?? 0;
    count += 1;
  }
  const total = leftMl + rightMl;
  if (count === 0 || total <= 0) return null;
  return { leftMl: roundMl(leftMl), rightMl: roundMl(rightMl), leftPct: Math.round((leftMl / total) * 100), sessions: count, days: lookback };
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
    if (s.sessionType !== 'expression' || !days.has(sessionDay(s))) continue;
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
    avgMl: t.n > 0 ? roundMl(t.ml / t.n) : 0,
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
  const beforeAvgMl = roundMl(before / span);
  const afterAvgMl = roundMl(after / afterDays);
  return {
    beforeAvgMl,
    afterAvgMl,
    afterDays,
    changePct: beforeAvgMl > 0 ? Math.round(((afterAvgMl - beforeAvgMl) / beforeAvgMl) * 100) : null,
  };
}

/** True when HH:MM falls in the night window (which may cross midnight). */
export function isInNightWindow(timeHHMM: string, nightStart: string, nightEnd: string): boolean {
  const toMin = (t: string) => {
    const [h = 0, m = 0] = t.split(':').map((n) => parseInt(n, 10));
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const t = toMin(timeHHMM);
  const s = toMin(nightStart);
  const e = toMin(nightEnd);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

export interface NightInterval {
  nightIntervalHours?: number;
  nightStart?: string;
  nightEnd?: string;
}

/** Hours until the next expression after one that started at `timeHHMM` (night interval when set). */
export function intervalHoursAfter(dayIntervalHours: number, night: NightInterval, timeHHMM: string): number {
  if (
    night.nightIntervalHours &&
    night.nightIntervalHours > 0 &&
    night.nightStart &&
    night.nightEnd &&
    isInNightWindow(timeHHMM, night.nightStart, night.nightEnd)
  ) {
    return night.nightIntervalHours;
  }
  return dayIntervalHours;
}

/**
 * The session the next pump is timed from: the last expression, or, when latches count, whichever
 * of latch and expression was last. `sessions` is newest first.
 */
export function nextPumpAnchor<T extends { sessionType: string }>(sessions: readonly T[], countLatches: boolean): T | null {
  return sessions.find((s) => s.sessionType === 'expression' || (countLatches && s.sessionType === 'latch')) ?? null;
}

export interface WeaningPlan {
  startDate: string;
  stepDays: number;
  fromSessions: number;
}

export interface WeaningStatus {
  targetSessions: number;
  nextDropDate: string | null;
  finished: boolean;
}

/** Sessions to aim for today: one fewer from the start date, then one fewer every `stepDays`. */
export function weaningStatus(plan: WeaningPlan, now: Date = new Date()): WeaningStatus {
  const today = toLocalYmd(now);
  const step = Math.max(1, Math.round(plan.stepDays));
  let drops = 0;
  if (today >= plan.startDate) {
    drops = 1;
    while (addDaysYmd(plan.startDate, drops * step) <= today) drops += 1;
  }
  const targetSessions = Math.max(0, plan.fromSessions - drops);
  const finished = targetSessions === 0;
  return {
    targetSessions,
    nextDropDate: finished ? null : addDaysYmd(plan.startDate, drops * step),
    finished,
  };
}

export interface ComfortSummary {
  days: number;
  tender: number;
  engorged: number;
  clogged: number;
  /** True when discomfort repeats enough to show the "see a doctor" note. */
  flag: boolean;
}

export function comfortSummary(sessions: BreastfeedingSession[], now: Date = new Date()): ComfortSummary | null {
  const { lookbackDays, flagCloggedCount, flagAnyCount } = APP_CONFIG.breastfeeding.comfortWatch;
  const days = new Set(dayWindow(lookbackDays, 0, now));
  let tender = 0;
  let engorged = 0;
  let clogged = 0;
  for (const s of sessions) {
    if (!days.has(sessionDay(s))) continue;
    if (s.comfortLevel === 'tender') tender += 1;
    else if (s.comfortLevel === 'engorged') engorged += 1;
    else if (s.comfortLevel === 'clogged') clogged += 1;
  }
  const any = tender + engorged + clogged;
  if (any === 0) return null;
  return { days: lookbackDays, tender, engorged, clogged, flag: clogged >= flagCloggedCount || any >= flagAnyCount };
}

/** Number of latch sessions in the recent window, when it reaches the cluster-feeding count. */
export function clusterFeedingCount(sessions: BreastfeedingSession[], nowMs: number = Date.now()): number | null {
  const { windowHours, minLatches } = APP_CONFIG.breastfeeding.clusterFeeding;
  const cutoff = nowMs - windowHours * 3_600_000;
  let count = 0;
  for (const s of sessions) {
    if (s.sessionType !== 'latch') continue;
    const [y, m, d] = s.date.split('-').map((n) => parseInt(n, 10));
    const [hh = 0, mm = 0] = (s.time || '00:00').split(':').map((n) => parseInt(n, 10));
    const ms = new Date(y, (m || 1) - 1, d || 1, hh, mm).getTime();
    if (ms >= cutoff && ms <= nowMs) count += 1;
  }
  return count >= minLatches ? count : null;
}

export interface NursingGoals {
  /** Pumps a day; null when there is nothing to base a goal on. */
  sessions: number | null;
  volumeMl: number | null;
  /** True when the goals follow the last 7 days, false when they were typed in Schedule. */
  fromWeek: boolean;
}

type GoalSettings = Pick<BreastfeedingScheduleSettings, 'dailySessionsTarget' | 'dailyVolumeTargetMl' | 'goalsFromWeek'>;

/** Typed goals win. Goals never changed from the app's first numbers count as not typed. */
export function goalsFollowWeek(schedule: GoalSettings): boolean {
  if (schedule.goalsFromWeek !== undefined) return schedule.goalsFromWeek;
  const d = APP_CONFIG.breastfeeding.defaultSchedule;
  return schedule.dailySessionsTarget === d.dailySessionsTarget && schedule.dailyVolumeTargetMl === d.dailyVolumeTargetMl;
}

/**
 * Goals for the day: the typed ones, or a small step up from the last 7 full days: the average of the
 * days with a pump, pumps rounded up to a whole one and milk up to the next step.
 */
export function nursingGoals(schedule: GoalSettings, sessions: BreastfeedingSession[], now: Date = new Date()): NursingGoals {
  if (!goalsFollowWeek(schedule)) {
    return { sessions: schedule.dailySessionsTarget, volumeMl: schedule.dailyVolumeTargetMl, fromWeek: false };
  }
  const days = new Set(dayWindow(7, 1, now));
  const pumps = sessions.filter((s) => s.sessionType === 'expression' && days.has(sessionDay(s)));
  if (pumps.length === 0) return { sessions: null, volumeMl: null, fromWeek: true };
  const pumpDays = new Set(pumps.map(sessionDay)).size;
  const avgMl = pumps.reduce((sum, s) => sum + (s.volumeMl ?? 0), 0) / pumpDays;
  const { smallStepMl, largeStepMl, largeFromMl } = APP_CONFIG.breastfeeding.weekGoals;
  const step = avgMl >= largeFromMl ? largeStepMl : smallStepMl;
  return {
    sessions: Math.ceil(pumps.length / pumpDays),
    volumeMl: avgMl > 0 ? Math.ceil(avgMl / step) * step : null,
    fromWeek: true,
  };
}

export interface LatchWeek {
  days: { date: string; minutes: number }[];
  totalMin: number;
  /** Null when no latch was logged the week before. */
  prevTotalMin: number | null;
}

/** Latching minutes on each of the last 7 full days, and the 7 days before in total. */
export function latchWeek(sessions: BreastfeedingSession[], now: Date = new Date()): LatchWeek | null {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    if (s.sessionType === 'latch') byDay.set(sessionDay(s), (byDay.get(sessionDay(s)) ?? 0) + (s.durationMin || 0));
  }
  const days = dayWindow(7, 1, now).reverse().map((date) => ({ date, minutes: Math.round(byDay.get(date) ?? 0) }));
  const totalMin = days.reduce((sum, d) => sum + d.minutes, 0);
  if (totalMin <= 0) return null;
  const before = dayWindow(7, 8, now).filter((d) => byDay.has(d));
  return {
    days,
    totalMin,
    prevTotalMin: before.length > 0 ? Math.round(before.reduce((sum, d) => sum + (byDay.get(d) ?? 0), 0)) : null,
  };
}
