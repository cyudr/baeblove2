import {
  ALL_BABY_WEEKS,
  BABY_MONTH_STAGES,
  getBabyWeekStage,
  getFetalWeekStage,
} from '../data/stagesExpectationsData';
import { AGE_BRACKETS } from '../data/milestonesData';
import type { ChildProfile } from '../types';
import { computeExactAgeFromBirth, formatAgeWords, getLocalTodayDateStr } from './ageCalculator';

const DAYS_PER_MONTH = 30.4375;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** One stop on the Stages age timeline. */
export interface StageStop {
  /** Stable key, e.g. 'W16', 'M18', 'F28'. */
  key: string;
  kind: 'week' | 'month' | 'fetal';
  /** Week number (baby or gestational) or month number. */
  num: number;
  /** Label used for love notes and headings: 'Week 16', 'Month 18'. Matches older saved wishes. */
  label: string;
  /** Small unit label shown above the number on the timeline. */
  unit: string;
  /** Age in days (since birth, or since LMP for fetal) when this stage starts. */
  startDay: number;
}

function babyStops(): StageStop[] {
  const weeks: StageStop[] = ALL_BABY_WEEKS.map((w) => ({
    key: `W${w}`,
    kind: 'week',
    num: w,
    label: `Week ${w}`,
    unit: 'Week',
    startDay: w <= 1 ? 0 : w * 7,
  }));
  const months: StageStop[] = BABY_MONTH_STAGES.filter((m) => m.month > 12).map((m) => ({
    key: `M${m.month}`,
    kind: 'month',
    num: m.month,
    label: `Month ${m.month}`,
    unit: 'Month',
    startDay: Math.round(m.month * DAYS_PER_MONTH),
  }));
  return [...weeks, ...months];
}

function fetalStops(): StageStop[] {
  return Array.from({ length: 39 }, (_, i) => i + 4).map((w) => ({
    key: `F${w}`,
    kind: 'fetal',
    num: w,
    label: `Week ${w}`,
    unit: 'Week',
    startDay: w * 7,
  }));
}

export function getStageStops(isFetal: boolean): StageStop[] {
  return isFetal ? fetalStops() : babyStops();
}

/** Days since birth (baby) or since LMP (fetal, from the due date) on a given local date. */
export function getProfileAgeDays(profile: ChildProfile | null | undefined, dateStr?: string): number | null {
  if (!profile?.dateOfEvent) return null;
  const onDate = dateStr ?? getLocalTodayDateStr();
  if (profile.type === 'fetal') {
    const due = Date.parse(`${profile.dateOfEvent.slice(0, 10)}T00:00:00Z`);
    const on = Date.parse(`${onDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(due) || !Number.isFinite(on)) return null;
    return Math.max(0, Math.round((on - (due - 280 * MS_PER_DAY)) / MS_PER_DAY));
  }
  const exact = computeExactAgeFromBirth(profile.dateOfEvent, onDate);
  return exact ? Math.max(0, exact.totalDays) : null;
}

/** Index of the latest stop that has started by `ageDays`. */
export function stopIndexForAge(stops: StageStop[], ageDays: number | null): number {
  if (stops.length === 0) return 0;
  if (ageDays === null) return 0;
  let idx = 0;
  stops.forEach((s, i) => {
    if (s.startDay <= ageDays) idx = i;
  });
  return idx;
}

/** The shared age line under every tab title: 'Day 118 · 3 months 26 days' (baby, year one),
 * '1 year 3 months' later, or '28 weeks 3 days pregnant' (fetal). Spelled out (H2). */
export function formatProfileAge(profile: ChildProfile | null | undefined): string | null {
  if (!profile) return null;
  if (profile.type === 'fetal') {
    const days = getProfileAgeDays(profile);
    if (days === null) return null;
    return `${formatWeeksDays(days)} pregnant`;
  }
  const exact = computeExactAgeFromBirth(profile.dateOfEvent, getLocalTodayDateStr());
  if (!exact) return null;
  const d = Math.max(0, exact.totalDays);
  const words = formatAgeWords({ ...exact, totalDays: d });
  if (d < 365) return d < 31 ? `Day ${d}` : `Day ${d} · ${words}`;
  return words;
}

/** '3 weeks 2 days', '1 week', '5 days'. */
function formatWeeksDays(days: number): string {
  const w = Math.floor(days / 7);
  const r = days % 7;
  const wk = w ? `${w} ${w === 1 ? 'week' : 'weeks'}` : '';
  const dy = r || !w ? `${r} ${r === 1 ? 'day' : 'days'}` : '';
  return [wk, dy].filter(Boolean).join(' ');
}

/** '3 weeks 2 days' for short spans, 'N months' beyond ~14 weeks. */
export function formatSpanDays(days: number): string {
  const d = Math.abs(Math.round(days));
  if (d >= 98) return `${Math.round(d / DAYS_PER_MONTH)} months`;
  return formatWeeksDays(d);
}

/** Age in months (fractional) at the start of a baby stop. */
export function stopMonths(stop: StageStop): number {
  return stop.kind === 'month' ? stop.num : stop.startDay / DAYS_PER_MONTH;
}

/** CDC bracket (2, 4, 6 … 36 months) nearest to an age in months. */
export function nearestBracketMonths(months: number): number {
  return AGE_BRACKETS.reduce(
    (best, b) => (Math.abs(b.months - months) < Math.abs(best - months) ? b.months : best),
    AGE_BRACKETS[0].months
  );
}

/** Stage title without the 'Week N · ' prefix some week stages carry. */
export function stopTitle(stop: StageStop): string {
  if (stop.kind === 'fetal') return getFetalWeekStage(stop.num).stageTitle;
  if (stop.kind === 'week') return getBabyWeekStage(stop.num).stageTitle.replace(/^Week \d+\s*·\s*/, '');
  return BABY_MONTH_STAGES.find((m) => m.month === stop.num)?.stageTitle ?? stop.label;
}
