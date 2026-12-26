import { careDayOf, careTimeMs } from './dayTimes';
import { APP_CONFIG } from '../appConfig';
import type { HealthRecord, MedicineCourse } from '../types';
import { formatDoseUnit } from './doseUnits';

/**
 * Medicine courses: what is due today, worked out only from what the parent entered
 * (doses per day, planned times, waiting time). baeblove never suggests a dose or a schedule.
 */

const HOUR = 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');
export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseLocal(date: string | null | undefined, time: string | null | undefined): number | null {
  if (!date) return null;
  const ms = new Date(`${date}T${(time ?? '00:00').slice(0, 5) || '00:00'}`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export const sameMedicine = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

/** Whole days from `a` to `b` (dates as YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00`).getTime() - new Date(`${a}T12:00`).getTime()) / (24 * HOUR));
}

/** The course runs on `date` (started, not past its end day, not stopped). */
export function isCourseOnDay(c: MedicineCourse, date: string): boolean {
  if (!c.startDate || date < c.startDate) return false;
  if (c.endDate && date > c.endDate) return false;
  if (c.stoppedAt && date >= c.stoppedAt.slice(0, 10)) return false;
  return true;
}

/** The course has finished or was stopped before `date`. */
export function isCourseEnded(c: MedicineCourse, date: string): boolean {
  if (c.stoppedAt && date >= c.stoppedAt.slice(0, 10)) return true;
  return Boolean(c.endDate && date > c.endDate);
}

export function formatCourseDose(c: Pick<MedicineCourse, 'dose' | 'doseUnit'>): string {
  if (c.dose === null || c.dose === undefined) return '';
  const unit = formatDoseUnit(c.dose, c.doseUnit);
  return `${c.dose} ${unit}`.trim();
}

/** Most doses in any 24 hours for an "only when needed" course, or null for no limit. */
export function courseMaxPer24h(c: Pick<MedicineCourse, 'asNeeded' | 'maxPer24h'>): number | null {
  if (!c.asNeeded) return null;
  const n = Number(c.maxPer24h);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : null;
}

/** "2 times a day at 08:00, 20:00", "Only when needed, up to 4 times in 24 hours, at least 6 hours apart". */
export function describeSchedule(c: MedicineCourse): string {
  let text = c.asNeeded ? 'Only when needed' : c.timesPerDay === 1 ? 'Once a day' : `${c.timesPerDay} times a day`;
  const times = (c.times ?? []).filter(Boolean);
  if (!c.asNeeded && times.length) text += ` at ${times.join(', ')}`;
  const max = courseMaxPer24h(c);
  if (max !== null) text += `, up to ${max === 1 ? 'once' : `${max} times`} in 24 hours`;
  if (c.intervalHours) text += `, at least ${c.intervalHours} hours apart`;
  return text;
}

/** "Day 3 of 7", "Day 3", or "Starts Monday 18 December". */
export function describeCourseDay(c: MedicineCourse, today: string): string {
  if (today < c.startDate) {
    return `Starts ${new Date(`${c.startDate}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`;
  }
  const day = daysBetween(c.startDate, today) + 1;
  if (c.endDate) return `Day ${day} of ${daysBetween(c.startDate, c.endDate) + 1}`;
  return `Day ${day}`;
}

export interface CourseDayStatus {
  /** Doses of this medicine logged on the day. */
  given: number;
  /** Doses planned for the day; null for "only when needed". */
  planned: number | null;
  remaining: number | null;
  /** Planned time of the next dose today (HH:MM), when times were entered. */
  nextPlanned: string | null;
  /**
   * Earliest time the next dose is allowed: last dose + waiting time and, for an "only when
   * needed" course with a 24-hour limit, when the oldest dose counted against the limit turns 24 hours old.
   */
  nextAllowedMs: number | null;
  lastMs: number | null;
  /** "Only when needed" limit: most doses in any 24 hours, or null. */
  maxPer24h: number | null;
  /** Doses logged in the 24 hours up to `atMs`. */
  givenLast24h: number;
}

/** Status of a course on the day of `atMs`, counting the doses logged that day up to `atMs`. */
export function courseStatus(c: MedicineCourse, doses: HealthRecord[], atMs: number): CourseDayStatus {
  const day = careDayOf(atMs);
  const mine = doses
    .filter((r) => (r.kind ?? 'medicine') === 'medicine' && sameMedicine(r.medicine, c.medicine))
    .map((r) => ({ r, ms: parseLocal(r.date, r.time) }))
    .filter((d): d is { r: HealthRecord; ms: number } => d.ms !== null && d.ms <= atMs + 5 * 60_000)
    .sort((a, b) => b.ms - a.ms);
  const given = mine.filter((d) => careDayOf(d.ms) === day).length;
  const planned = c.asNeeded ? null : Math.max(1, c.timesPerDay || 1);
  const remaining = planned === null ? null : Math.max(0, planned - given);
  const times = (c.times ?? []).filter(Boolean).sort((a, b) => (careTimeMs(day, a) ?? 0) - (careTimeMs(day, b) ?? 0));
  const nextPlanned = remaining ? times[given] ?? null : null;
  const lastMs = mine[0]?.ms ?? null;
  let nextAllowedMs = lastMs !== null && c.intervalHours ? lastMs + c.intervalHours * HOUR : null;
  const maxPer24h = courseMaxPer24h(c);
  const recent = mine.filter((d) => d.ms > atMs - 24 * HOUR);
  if (maxPer24h !== null && recent.length >= maxPer24h) {
    // The limit frees up when the max-th newest dose is 24 hours old.
    const freeMs = recent[maxPer24h - 1].ms + 24 * HOUR;
    nextAllowedMs = nextAllowedMs === null ? freeMs : Math.max(nextAllowedMs, freeMs);
  }
  return { given, planned, remaining, nextPlanned, nextAllowedMs, lastMs, maxPer24h, givenLast24h: recent.length };
}

/**
 * Warning for a dose of this course logged at `atMs`, from what the parent entered on the course:
 * too soon after the last dose, or over the 24-hour limit. Null when it fits.
 * `doses` should leave out the dose being edited.
 */
export function courseDoseWarning(c: MedicineCourse, doses: HealthRecord[], atMs: number): string | null {
  const s = courseStatus(c, doses, atMs);
  if (s.maxPer24h !== null && s.givenLast24h >= s.maxPer24h) {
    const when = s.nextAllowedMs !== null ? ` The next is allowed at ${toTimeStr(new Date(s.nextAllowedMs))}.` : '';
    return `${s.givenLast24h} ${s.givenLast24h === 1 ? 'dose' : 'doses'} already given in the 24 hours before this time; the course allows up to ${s.maxPer24h}.${when}`;
  }
  if (s.nextAllowedMs !== null && s.nextAllowedMs > atMs + 5 * 60_000 && s.lastMs !== null && s.lastMs <= atMs) {
    return `Less than ${c.intervalHours} hours after the last dose. The next is allowed at ${toTimeStr(new Date(s.nextAllowedMs))}.`;
  }
  return null;
}

/**
 * A dose of this course is due at `atMs`: doses are left today, the waiting time has passed,
 * and the next planned time (if any) is no more than `dueAheadMinutes` away.
 */
export function isCourseDueAt(c: MedicineCourse, s: CourseDayStatus, atMs: number): boolean {
  if (c.asNeeded || !s.remaining) return false;
  if (s.nextAllowedMs !== null && s.nextAllowedMs > atMs + 5 * 60_000) return false;
  if (s.nextPlanned) {
    const plannedMs = careTimeMs(careDayOf(atMs), s.nextPlanned);
    if (plannedMs !== null && plannedMs > atMs + APP_CONFIG.medicine.courses.dueAheadMinutes * 60_000) return false;
  }
  return true;
}

const minutesText = (n: number) => (n === 1 ? '1 minute' : `${n} minutes`);

type FeedTimingFields = Pick<MedicineCourse, 'feedTiming' | 'feedOffsetMin' | 'feedOffsetMaxMin'>;

/**
 * The window around the feed as signed minutes [from, to], earliest first (negative = before the
 * feed starts, positive = after it ends). Null when not tied to feeds.
 */
export function feedWindow(c: FeedTimingFields): [number, number] | null {
  const a = Number(c.feedOffsetMin) || 0;
  const b = c.feedOffsetMaxMin === null || c.feedOffsetMaxMin === undefined ? a : Number(c.feedOffsetMaxMin) || 0;
  switch (c.feedTiming) {
    case 'with':
      return [0, 0];
    case 'relative':
      return [Math.min(a, b), Math.max(a, b)];
    case 'before':
      return [-Math.max(a, b), -Math.min(a, b)];
    case 'after':
      return [Math.min(a, b), Math.max(a, b)];
    default:
      return null;
  }
}

/** "30 to 15 minutes before", "From 15 minutes before to 15 minutes after", "Up to 30 minutes after" … */
export function describeWindow(w: [number, number], which: 'a' | 'this' = 'a'): string {
  const [lo, hi] = w;
  const feed = `${which} feed`;
  if (lo === 0 && hi === 0) return `With ${feed}`;
  if (hi <= 0) {
    const far = -lo;
    const near = -hi;
    if (far === near) return `${minutesText(far)} before ${feed}`;
    if (near === 0) return `Up to ${minutesText(far)} before ${feed}`;
    return `${far} to ${minutesText(near)} before ${feed}`;
  }
  if (lo >= 0) {
    if (lo === hi) return `${minutesText(hi)} after ${feed}`;
    if (lo === 0) return `Up to ${minutesText(hi)} after ${feed}`;
    return `${lo} to ${minutesText(hi)} after ${feed}`;
  }
  return `From ${minutesText(-lo)} before to ${minutesText(hi)} after ${feed}`;
}

/** The course's timing with feeds as text (`which` = 'a' or 'this'). */
export function describeFeedTiming(c: FeedTimingFields, which: 'a' | 'this' = 'a'): string {
  const w = feedWindow(c);
  if (!w) return 'Not tied to feeds';
  // Older courses saved without minutes.
  if ((c.feedTiming === 'before' || c.feedTiming === 'after') && w[0] === 0 && w[1] === 0) {
    return `${c.feedTiming === 'before' ? 'Before' : 'After'} ${which} feed`;
  }
  return describeWindow(w, which);
}

/**
 * When a course dose goes with a feed at `feedMs`: the middle of the window, counted back from
 * the feed start, or on from the feed end when the feed's length is known.
 */
export function doseTimeForFeed(c: MedicineCourse, feedMs: number, durationMin: number | null): number {
  const w = feedWindow(c);
  if (!w) return feedMs;
  const mid = Math.round((w[0] + w[1]) / 2);
  if (mid < 0) return feedMs + mid * 60_000;
  if (mid > 0) return feedMs + ((durationMin ?? 0) + mid) * 60_000;
  return feedMs;
}

/** Fields a dose logged from this course starts with. */
export function doseFromCourse(c: MedicineCourse) {
  return {
    medicine: c.medicine,
    dose: c.dose !== null && c.dose !== undefined ? String(c.dose) : '',
    unit: c.doseUnit ?? APP_CONFIG.medicine.doseUnits[0],
    interval: c.intervalHours ? String(c.intervalHours) : '',
    remark: c.remark ?? '',
  };
}

/** Last day the course ran (YYYY-MM-DD): the day before it was stopped, its last day, or null while open-ended. */
export function courseLastDay(c: MedicineCourse): string | null {
  const stopped = c.stoppedAt ? addDays(c.stoppedAt.slice(0, 10), -1) : null;
  if (stopped && c.endDate) return stopped < c.endDate ? stopped : c.endDate;
  return stopped ?? c.endDate ?? null;
}

/**
 * Doses of this course's medicine logged while it ran (start date to last day, inclusive),
 * newest first. Doses are matched by medicine name, as the course rows on the card do.
 */
export function courseDoseRecords(c: MedicineCourse, records: HealthRecord[], today: string): HealthRecord[] {
  const last = courseLastDay(c) ?? today;
  return records
    .filter(
      (r) =>
        (r.kind ?? 'medicine') === 'medicine' &&
        sameMedicine(r.medicine, c.medicine) &&
        !!r.date &&
        r.date >= c.startDate &&
        r.date <= last
    )
    .sort((a, b) => `${b.date} ${b.time ?? ''}`.localeCompare(`${a.date} ${a.time ?? ''}`));
}

/** Ended courses, most recently ended first. */
export function pastCourses(courses: MedicineCourse[], today: string): MedicineCourse[] {
  return courses
    .filter((c) => isCourseEnded(c, today))
    .sort((a, b) => (courseLastDay(b) ?? b.startDate).localeCompare(courseLastDay(a) ?? a.startDate));
}
