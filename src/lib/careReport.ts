import { isWateryStool } from '../utils/stoolTexture';
import { APP_CONFIG } from '../appConfig';
import type {
  ActivityRecord,
  BabyMeasurement,
  BreastfeedingSession,
  GrowthRecord,
  HealthRecord,
  ImmunisationRecord,
  MealRecord,
  RoutineRecord,
  SleepRecord,
} from '../types';
import type { RunningSleep } from './sleepTimerStore';
import { careDayOf, careDayOfDateTime, careDayStartMs, isNightAt, startOfWeek } from './dayTimes';
import { activityKindOf, activityMinutes, activityTitle } from '../utils/activitySummary';
import {
  buildDailyRoutineBucketMap,
  buildDailyRoutineIntervalSummary,
  classifyTemperature,
  clusterFeedSessions,
  formatStoolWord,
  getAgeDaysOnDate,
  getGrowthRecordDate,
  getRoutineCareDay,
  isStoolWarning,
} from '../utils/careInterpreter';
import { shiftYmd, toYmd } from '../utils/dayLabel';
import { formatDateWords } from '../utils/formatDate';
import { hasReaction } from '../utils/mealSummary';
import { formatMl, roundMl } from '../utils/mlAmount';
import { formatSleepMinutes, getSleepSpans, joinSleeps } from '../utils/sleepSummary';

/**
 * Daily and weekly reports. Every number comes from the same functions the tabs and charts use, so
 * a report always agrees with them. A null means "not logged", which is never shown as zero.
 * Totals follow the care day (daily breakpoint); weigh-ins, vaccines, milestones and notes keep
 * their calendar date, as in the rest of the app.
 */

const cfg = APP_CONFIG.reports;
const MINUTE = 60_000;

export interface ReportInputs {
  /** The child's feeds and diapers. A latch logged only in Nursing is not a feed. */
  routine: RoutineRecord[];
  sleeps: SleepRecord[];
  runningSleep: RunningSleep | null;
  meals: MealRecord[];
  health: HealthRecord[];
  activities: ActivityRecord[];
  sessions: BreastfeedingSession[];
  /** Measured at home. */
  growth: GrowthRecord[];
  /** Measured at checkups. */
  checkups: BabyMeasurement[];
  vaccines: ImmunisationRecord[];
  milestones: Array<{ date: string; title: string }>;
  notes: Array<{ date: string; text: string; by?: string }>;
  birthDate: string | null;
  /** Daily milk range of a day, or null when there is none (too young, no weight). */
  milkRange: (day: string) => { minMl: number; maxMl: number; targetMl: number } | null;
  nowMs: number;
}

export interface DayFacts {
  date: string;
  /** The day is not over yet. */
  running: boolean;
  feeds: number | null;
  milkMl: number | null;
  ebmMl: number;
  formulaMl: number;
  breastfeeds: number;
  breastfeedMin: number;
  /** Feeds logged with a duration only. */
  unmeasuredFeeds: number;
  nightFeeds: number;
  /** Longest time between the starts of two feeds; the later one is on this day. */
  longestGapMin: number | null;
  diapers: number | null;
  wet: number;
  dirty: number;
  mixed: number;
  sleepMin: number | null;
  /** Part of sleepMin logged as night sleep; the rest is naps. */
  nightSleepMin: number;
  naps: number;
  /** Longest sleep that ended on this day, in full even when it began the day before. */
  longestSleep: { min: number; startMs: number; endMs: number } | null;
  meals: number;
  doses: number;
  baths: number;
  activityMin: number;
  fussyMin: number;
  pumpSessions: number;
  pumpedMl: number;
}

const recordDay = (r: { date?: string | null; time?: string | null }): string | null =>
  r.date ? careDayOfDateTime(r.date, r.time) : null;

const isDose = (r: HealthRecord) => (r.kind ?? 'medicine') === 'medicine' && Boolean((r.medicine ?? '').trim());

const hhmm = (time: string | null | undefined) => (time ?? '').slice(0, 5);

const pad = (n: number) => String(n).padStart(2, '0');
export const clockOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = shiftYmd(d, 1)) out.push(d);
  return out;
}

/** The totals of each day from `from` to `to`. */
export function buildDayFacts(from: string, to: string, inp: ReportInputs): DayFacts[] {
  const buckets = buildDailyRoutineBucketMap(inp.routine);
  const intervals = buildDailyRoutineIntervalSummary(inp.routine).dailyMap;
  const nightFeeds = new Map<string, number>();
  for (const s of clusterFeedSessions(inp.routine)) {
    if (s.startMs !== null && isNightAt(new Date(s.startMs))) nightFeeds.set(s.dateKey, (nightFeeds.get(s.dateKey) ?? 0) + 1);
  }
  const spans = getSleepSpans(inp.sleeps);
  const joined = joinSleeps(spans);
  const today = careDayOf(inp.nowMs);

  return datesBetween(from, to).map((date) => {
    const b = buckets.get(date);
    const start = careDayStartMs(date);
    const end = Math.min(careDayStartMs(date, 1), inp.nowMs);
    let sleepMs = 0;
    let nightMs = 0;
    const addSleep = (s: { start: number; end: number }, night: boolean) => {
      const part = Math.max(0, Math.min(s.end, end) - Math.max(s.start, start));
      sleepMs += part;
      if (night) nightMs += part;
    };
    for (const { span, record } of spans) addSleep(span, record.sleep_type !== 'nap');
    if (inp.runningSleep) addSleep({ start: inp.runningSleep.startMs, end: inp.nowMs }, inp.runningSleep.type !== 'nap');
    const ended = joined.filter((s) => careDayOf(s.end) === date && s.end <= inp.nowMs);
    const longest = ended.reduce<(typeof ended)[number] | null>((a, s) => (!a || s.end - s.start > a.end - a.start ? s : a), null);
    const gaps = intervals.get(date)?.feedIntervalsHours ?? [];
    const acts = inp.activities.filter((r) => recordDay(r) === date);
    const pumps = inp.sessions.filter((s) => s.sessionType === 'expression' && recordDay(s) === date);
    return {
      date,
      running: date >= today,
      feeds: b?.feedCount || null,
      milkMl: b?.totalMl || null,
      ebmMl: b?.ebmMl ?? 0,
      formulaMl: b?.formulaMl ?? 0,
      breastfeeds: b?.breastfeedCount ?? 0,
      breastfeedMin: b?.breastfeedMin ?? 0,
      unmeasuredFeeds: b?.unmeasuredFeedEntries?.length ?? 0,
      nightFeeds: nightFeeds.get(date) ?? 0,
      longestGapMin: gaps.length ? Math.round(Math.max(...gaps) * 60) : null,
      diapers: b?.totalDiapers || null,
      wet: b?.wetDiapers ?? 0,
      dirty: b?.dirtyDiapers ?? 0,
      mixed: b?.mixedDiapers ?? 0,
      sleepMin: Math.round(sleepMs / MINUTE) || null,
      nightSleepMin: Math.round(nightMs / MINUTE),
      naps: joined.filter((s) => s.nap && careDayOf(s.start) === date).length,
      longestSleep: longest ? { min: Math.round((longest.end - longest.start) / MINUTE), startMs: longest.start, endMs: longest.end } : null,
      meals: inp.meals.filter((m) => (m.food ?? '').trim() && recordDay(m) === date).length,
      doses: inp.health.filter((h) => isDose(h) && recordDay(h) === date).length,
      baths: acts.filter((r) => activityKindOf(r) === 'bath').length,
      activityMin: Math.round(acts.filter((r) => activityKindOf(r) === 'activity').reduce((sum, r) => sum + (activityMinutes(r) ?? 0), 0)),
      fussyMin: Math.round(acts.filter((r) => activityKindOf(r) === 'fussy').reduce((sum, r) => sum + (activityMinutes(r) ?? 0), 0)),
      pumpSessions: pumps.length,
      pumpedMl: roundMl(pumps.reduce((sum, s) => sum + (s.volumeMl ?? 0), 0)),
    };
  });
}

/** True when nothing with a daily total was logged. */
export const isEmptyDay = (f: DayFacts): boolean =>
  f.feeds === null && f.diapers === null && f.sleepMin === null && !f.meals && !f.doses && !f.baths && !f.activityMin && !f.fussyMin && !f.pumpSessions;

const logged = (values: Array<number | null>): number[] => values.filter((v): v is number => v !== null);

const average = (values: Array<number | null>): number | null => {
  const list = logged(values);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
};

function usualOf(values: Array<number | null>): number | null {
  const list = logged(values).sort((a, b) => a - b);
  if (list.length < cfg.usualMinDays) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

export const formatPerDay = {
  milk: (n: number) => `${Math.round(n)} mL`,
  sleep: (n: number) => formatSleepMinutes(n),
  count: (n: number) => oneDecimal(n),
};

const milkCompare = (now: number, before: number): 'same' | 'more' | 'less' =>
  before <= 0 || Math.abs(now - before) <= before * cfg.milkCloseRatio ? 'same' : now > before ? 'more' : 'less';
const sleepCompare = (now: number, before: number): 'same' | 'more' | 'less' =>
  Math.abs(now - before) <= cfg.sleepCloseMin ? 'same' : now > before ? 'more' : 'less';

/** "Milk was 120 mL less and sleep 1 h 10 min more than usual." */
function compareSentence(
  milk: [number | null, number | null],
  sleep: [number | null, number | null],
  than: string,
  same: string
): string | null {
  const parts: Array<{ what: string; how: 'same' | 'more' | 'less'; by: string }> = [];
  if (milk[0] !== null && milk[1] !== null) {
    parts.push({ what: 'milk', how: milkCompare(milk[0], milk[1]), by: `${Math.round(Math.abs(milk[0] - milk[1]))} mL` });
  }
  if (sleep[0] !== null && sleep[1] !== null) {
    parts.push({ what: 'sleep', how: sleepCompare(sleep[0], sleep[1]), by: formatSleepMinutes(Math.abs(sleep[0] - sleep[1])) });
  }
  if (!parts.length) return null;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (parts.every((p) => p.how === 'same')) {
    return `${cap(parts.map((p) => p.what).join(' and '))} ${parts.length > 1 ? 'were' : 'was'} ${same}.`;
  }
  return parts
    .map((p) => `${cap(p.what)} was ${p.how === 'same' ? same : `${p.by} ${p.how} than ${than}`}.`)
    .join(' ');
}

// ---------------------------------------------------------------------------
// Things worth knowing, for one day or a whole week
// ---------------------------------------------------------------------------

export interface ReportEvent {
  kind: 'temperature' | 'stool' | 'reaction' | 'symptom' | 'weight' | 'food' | 'vaccine' | 'milestone';
  /** Shown first and marked. */
  warn: boolean;
  date: string;
  time: string;
  text: string;
  detail?: string;
}

const TEMPERATURE_WORDS = { low: 'low', normal: 'normal', elevated: 'mildly elevated', fever: 'fever' };

function collectEvents(from: string, to: string, inp: ReportInputs): ReportEvent[] {
  const inRange = (d: string | null | undefined): d is string => Boolean(d) && d! >= from && d! <= to;
  const out: ReportEvent[] = [];
  for (const g of inp.growth) {
    const date = getGrowthRecordDate(g);
    if (!inRange(date) || !g.temperature || g.temperature <= 0) continue;
    const t = classifyTemperature(g.temperature, getAgeDaysOnDate(date, inp.birthDate));
    if (t.severity === 'normal') continue;
    out.push({
      kind: 'temperature',
      warn: t.severity === 'fever',
      date,
      time: hhmm(g.time),
      text: `Temperature ${g.temperature.toFixed(1)} °C (${TEMPERATURE_WORDS[t.severity]})`,
      detail: t.severity === 'fever' ? t.guidance : undefined,
    });
  }
  for (const r of inp.routine) {
    const date = getRoutineCareDay(r);
    if (!inRange(date) || !isStoolWarning(r.stool)) continue;
    out.push({ kind: 'stool', warn: true, date, time: hhmm(r.time), text: `Stool colour: ${formatStoolWord(r.stool)}`, detail: APP_CONFIG.diaper.stoolWarningText });
  }
  // One line a day: several watery diapers belong together.
  const watery = new Map<string, { count: number; time: string }>();
  for (const r of inp.routine) {
    const date = getRoutineCareDay(r);
    if (!inRange(date) || !isWateryStool(r)) continue;
    const seen = watery.get(date);
    const time = hhmm(r.time);
    watery.set(date, { count: (seen?.count ?? 0) + 1, time: seen && seen.time < time ? seen.time : time });
  }
  for (const [date, { count, time }] of watery) {
    out.push({ kind: 'stool', warn: false, date, time, text: count === 1 ? 'Watery stool' : `Watery stool, ${count} times` });
  }
  for (const m of inp.meals) {
    const date = recordDay(m);
    const food = (m.food ?? '').trim();
    if (!inRange(date) || !food) continue;
    if (hasReaction(m)) out.push({ kind: 'reaction', warn: true, date, time: hhmm(m.time), text: `Reaction to ${food}: ${m.reaction}` });
    else if (m.first_time) out.push({ kind: 'food', warn: false, date, time: hhmm(m.time), text: `First time trying ${food}` });
  }
  for (const h of inp.health) {
    const date = recordDay(h);
    if (h.kind === 'symptom' && inRange(date) && (h.symptom ?? '').trim()) {
      out.push({ kind: 'symptom', warn: false, date, time: hhmm(h.time), text: `Symptom: ${h.symptom!.trim()}` });
    }
  }
  for (const v of inp.vaccines) {
    if (inRange(v.given_date?.slice(0, 10)) && v.vaccine) {
      out.push({ kind: 'vaccine', warn: false, date: v.given_date!.slice(0, 10), time: '', text: `Vaccine given: ${[v.vaccine, v.dose_label].filter(Boolean).join(', ')}` });
    }
  }
  for (const m of inp.milestones) {
    if (inRange(m.date)) out.push({ kind: 'milestone', warn: false, date: m.date, time: '', text: `Milestone: ${m.title}` });
  }
  return out.sort((a, b) => Number(b.warn) - Number(a.warn) || a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export interface ReportNote {
  date: string;
  time: string;
  text: string;
  by: string;
}

/** Words the app itself puts in a remark; they say nothing new in a report. */
const AUTO_REMARK = /^(Latch \((left|right|both)[^)]*\)|Fresh EBM)$/i;

function collectNotes(from: string, to: string, inp: ReportInputs): ReportNote[] {
  const out: ReportNote[] = [];
  const add = (r: { date: string | null; time: string | null; remark: string | null; name: string | null }, what: string) => {
    const text = (r.remark ?? '').trim();
    const date = recordDay(r);
    if (!text || !date || date < from || date > to || AUTO_REMARK.test(text)) return;
    out.push({ date, time: hhmm(r.time), text: `${what}: ${text}`, by: (r.name ?? '').trim() });
  };
  for (const r of inp.routine) {
    const fed = (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
    add(r, fed ? 'Feed' : 'Diaper');
  }
  for (const r of inp.sleeps) add(r, r.sleep_type === 'nap' ? 'Nap' : 'Sleep');
  for (const r of inp.meals) add(r, (r.food ?? '').trim() || 'Meal');
  for (const r of inp.health) add(r, (r.medicine ?? r.symptom ?? '').trim() || 'Health');
  for (const r of inp.activities) add(r, activityTitle(r));
  for (const n of inp.notes) {
    if (n.date >= from && n.date <= to && n.text.trim()) out.push({ date: n.date, time: '', text: n.text.trim(), by: (n.by ?? '').trim() });
  }
  // In the order of the day: a time before the daily breakpoint is late in it.
  const at = (n: ReportNote) => {
    const after = Boolean(n.time) && careDayOfDateTime(n.date, n.time) !== n.date;
    return `${n.date} ${after ? '1' : '0'} ${n.time}`;
  };
  return out.sort((a, b) => at(a).localeCompare(at(b)));
}

// ---------------------------------------------------------------------------
// Daily report
// ---------------------------------------------------------------------------

export interface DailyReport {
  date: string;
  facts: DayFacts;
  /** Middle of the days before; null for a running day or with too few days logged. */
  usual: { milkMl: number | null; sleepMin: number | null; diapers: number | null; feeds: number | null };
  range: { minMl: number; maxMl: number; targetMl: number } | null;
  summary: string[];
  events: ReportEvent[];
  feeds: Array<{ time: string; text: string }>;
  meals: Array<{ time: string; text: string }>;
  doses: Array<{ time: string; text: string }>;
  activities: Array<{ time: string; text: string }>;
  measures: Array<{ time: string; weightKg: number | null; lengthCm: number | null; headCm: number | null; temperature: number | null; checkup: boolean }>;
  notes: ReportNote[];
  empty: boolean;
}

export function buildDailyReport(date: string, inp: ReportInputs, name: string): DailyReport {
  const all = buildDayFacts(shiftYmd(date, -cfg.usualDays), date, inp);
  const facts = all[all.length - 1];
  const before = facts.running ? [] : all.slice(0, -1);
  const usual = {
    milkMl: usualOf(before.map((f) => f.milkMl)),
    sleepMin: usualOf(before.map((f) => f.sleepMin)),
    diapers: usualOf(before.map((f) => f.diapers)),
    feeds: usualOf(before.map((f) => f.feeds)),
  };

  const inDay = <T extends { date: string | null; time: string | null }>(rows: T[]) => {
    const order = (r: T) => new Date(`${r.date}T${hhmm(r.time) || '00:00'}`).getTime();
    return rows.filter((r) => recordDay(r) === date).sort((a, b) => order(a) - order(b));
  };
  const feeds = clusterFeedSessions(inp.routine)
    .filter((s) => s.dateKey === date)
    .map((s) => ({
      time: s.time,
      text: [
        s.ebmMl > 0 && s.formulaMl > 0
          ? `${formatMl(s.totalMl)} mL (${formatMl(s.ebmMl)} breast milk, ${formatMl(s.formulaMl)} formula)`
          : s.totalMl > 0
            ? `${formatMl(s.totalMl)} mL ${s.ebmMl > 0 ? 'breast milk' : 'formula'}`
            : '',
        s.hasBreastfeed ? `breastfeed${s.breastfeedMin > 0 ? ` ${formatSleepMinutes(s.breastfeedMin)}` : ''}` : '',
        !s.hasBreastfeed && s.totalMl <= 0 ? `${formatSleepMinutes(s.durationMin)}, amount not logged` : '',
      ]
        .filter(Boolean)
        .join(', '),
    }));
  const measures = [
    ...inp.growth
      .filter((g) => getGrowthRecordDate(g) === date && (g.daily_weight || g.daily_length || g.temperature))
      .sort((a, b) => hhmm(a.time).localeCompare(hhmm(b.time)))
      .map((g) => ({
        time: hhmm(g.time),
        weightKg: g.daily_weight || null,
        lengthCm: g.daily_length || null,
        headCm: null,
        temperature: g.temperature || null,
        checkup: false,
      })),
    ...inp.checkups
      .filter((m) => m.date.slice(0, 10) === date)
      .map((m) => ({
        time: '',
        weightKg: m.weightKg || null,
        lengthCm: m.lengthCm || null,
        headCm: m.headCircumferenceCm || null,
        temperature: null,
        checkup: true,
      })),
  ];
  const events = collectEvents(date, date, inp);
  const notes = collectNotes(date, date, inp);
  const empty = isEmptyDay(facts) && !events.length && !notes.length && !measures.length;

  const did: string[] = [];
  if (facts.feeds !== null) did.push(`had ${count(facts.feeds, 'feed')}${facts.milkMl !== null ? ` with ${formatMl(facts.milkMl)} mL of milk` : ''}`);
  if (facts.sleepMin !== null) did.push(`slept ${formatSleepMinutes(facts.sleepMin)}`);
  if (facts.diapers !== null) did.push(`had ${count(facts.diapers, 'diaper change')}`);
  const summary: string[] = [];
  if (did.length) {
    const list = did.length > 1 ? `${did.slice(0, -1).join(', ')} and ${did[did.length - 1]}` : did[0];
    summary.push(`${name} ${list}${facts.running ? ' so far' : ''}.`);
  }
  const compared = compareSentence([facts.milkMl, usual.milkMl], [facts.sleepMin, usual.sleepMin], 'usual', 'about the same as usual');
  if (compared) summary.push(compared);

  return {
    date,
    facts,
    usual,
    range: inp.milkRange(date),
    summary,
    events,
    feeds,
    meals: inDay(inp.meals)
      .filter((m) => (m.food ?? '').trim())
      .map((m) => ({ time: hhmm(m.time), text: [m.food!.trim(), (m.amount ?? '').trim()].filter(Boolean).join(', ') })),
    doses: inDay(inp.health)
      .filter(isDose)
      .map((h) => ({ time: hhmm(h.time), text: [h.medicine!.trim(), h.dose ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : ''].filter(Boolean).join(', ') })),
    activities: inDay(inp.activities).map((a) => {
      const min = activityMinutes(a);
      return { time: hhmm(a.time), text: [activityTitle(a), min ? formatSleepMinutes(min) : ''].filter(Boolean).join(', ') };
    }),
    measures,
    notes,
    empty,
  };
}

// ---------------------------------------------------------------------------
// Weekly report
// ---------------------------------------------------------------------------

export interface WeekAverages {
  milkMl: number | null;
  sleepMin: number | null;
  diapers: number | null;
  feeds: number | null;
  nightFeeds: number | null;
  naps: number | null;
}

export interface WeeklyReport {
  from: string;
  to: string;
  /** The week is not over yet. */
  running: boolean;
  days: DayFacts[];
  /** Per day, over the finished days that have that item logged. */
  avg: WeekAverages;
  avgBefore: WeekAverages;
  /** Finished days with anything logged, and finished days in all. */
  loggedDays: number;
  finishedDays: number;
  range: { minMl: number; maxMl: number; targetMl: number } | null;
  /** Longest sleep that ended in the week. */
  longestSleep: { min: number; startMs: number; endMs: number } | null;
  weight: { kg: number; date: string; checkup: boolean; change: { grams: number; days: number; sinceDate: string } | null } | null;
  totals: { meals: number; baths: number; activityMin: number; fussyMin: number; pumpSessions: number; pumpedMl: number };
  medicines: Array<{ name: string; doses: number }>;
  summary: string[];
  events: ReportEvent[];
  notes: ReportNote[];
  empty: boolean;
}

const averagesOf = (facts: DayFacts[]): WeekAverages => {
  const done = facts.filter((f) => !f.running);
  return {
    milkMl: average(done.map((f) => f.milkMl)),
    sleepMin: average(done.map((f) => f.sleepMin)),
    diapers: average(done.map((f) => f.diapers)),
    feeds: average(done.map((f) => f.feeds)),
    nightFeeds: average(done.map((f) => (f.feeds === null ? null : f.nightFeeds))),
    naps: average(done.map((f) => (f.sleepMin === null ? null : f.naps))),
  };
};

/** Last weigh-in of the week against the last one before it. Home and clinic scales differ, so they are never mixed. */
function weekWeight(from: string, to: string, inp: ReportInputs): WeeklyReport['weight'] {
  const home = inp.growth
    .filter((g) => g.daily_weight && g.daily_weight > 0)
    .map((g) => ({ date: getGrowthRecordDate(g), time: hhmm(g.time), kg: g.daily_weight as number }));
  const clinic = inp.checkups
    .filter((m) => m.weightKg && m.weightKg > 0)
    .map((m) => ({ date: m.date.slice(0, 10), time: '', kg: m.weightKg as number }));
  for (const [list, checkup] of [[home, false], [clinic, true]] as const) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    const last = sorted.filter((w) => w.date >= from && w.date <= to).pop();
    if (!last) continue;
    const base = sorted.filter((w) => w.date < from && w.date >= shiftYmd(from, -cfg.weightLookbackDays)).pop();
    const days = base ? Math.round((new Date(`${last.date}T12:00`).getTime() - new Date(`${base.date}T12:00`).getTime()) / 86_400_000) : 0;
    return {
      kg: last.kg,
      date: last.date,
      checkup,
      change: base && days > 0 ? { grams: Math.round((last.kg - base.kg) * 1000), days, sinceDate: base.date } : null,
    };
  }
  return null;
}

/** First day of the week the reports open on: the last full week, or the running one on its last day. */
export function openingWeek(today: string): string {
  const start = weekStartOf(today);
  return today === shiftYmd(start, 6) ? start : shiftYmd(start, -7);
}

export const weekStartOf = (day: string): string => toYmd(startOfWeek(new Date(`${day}T12:00`)));

export function buildWeeklyReport(from: string, inp: ReportInputs, name: string): WeeklyReport {
  const to = shiftYmd(from, 6);
  const today = careDayOf(inp.nowMs);
  const both = buildDayFacts(shiftYmd(from, -7), to, inp);
  const days = both.slice(7);
  const done = days.filter((f) => !f.running);
  const avg = averagesOf(days);
  const avgBefore = averagesOf(both.slice(0, 7));
  const medicines = new Map<string, { name: string; doses: number }>();
  for (const h of inp.health) {
    const day = recordDay(h);
    if (!isDose(h) || !day || day < from || day > to) continue;
    const label = h.medicine!.trim();
    const seen = medicines.get(label.toLowerCase()) ?? { name: label, doses: 0 };
    seen.doses += 1;
    medicines.set(label.toLowerCase(), seen);
  }
  const events = collectEvents(from, to, inp);
  const notes = collectNotes(from, to, inp);
  const weight = weekWeight(from, to, inp);
  const longestSleep = days.reduce<WeeklyReport['longestSleep']>(
    (a, f) => (f.longestSleep && (!a || f.longestSleep.min > a.min) ? f.longestSleep : a),
    null
  );

  const summary: string[] = [];
  const parts: string[] = [];
  if (avg.milkMl !== null) parts.push(`${formatPerDay.milk(avg.milkMl)} of milk`);
  if (avg.sleepMin !== null) parts.push(`${formatPerDay.sleep(avg.sleepMin)} of sleep`);
  if (avg.diapers !== null) parts.push(`${formatPerDay.count(avg.diapers)} diaper changes`);
  if (parts.length) {
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
    summary.push(`On an average day ${name} had ${list}.`);
  }
  const compared = compareSentence([avg.milkMl, avgBefore.milkMl], [avg.sleepMin, avgBefore.sleepMin], 'the week before', 'about the same as the week before');
  if (compared) summary.push(compared);

  const sum = (pick: (f: DayFacts) => number) => days.reduce((a, f) => a + pick(f), 0);
  return {
    from,
    to,
    running: to >= today,
    days,
    avg,
    avgBefore,
    loggedDays: done.filter((f) => !isEmptyDay(f)).length,
    finishedDays: done.length,
    range: inp.milkRange(to < today ? to : today),
    longestSleep,
    weight,
    totals: {
      meals: sum((f) => f.meals),
      baths: sum((f) => f.baths),
      activityMin: sum((f) => f.activityMin),
      fussyMin: sum((f) => f.fussyMin),
      pumpSessions: sum((f) => f.pumpSessions),
      pumpedMl: roundMl(sum((f) => f.pumpedMl)),
    },
    medicines: [...medicines.values()].sort((a, b) => b.doses - a.doses),
    summary,
    events,
    notes,
    empty: days.every(isEmptyDay) && !events.length && !notes.length && !weight,
  };
}

// ---------------------------------------------------------------------------
// Words shared by the screen and the shared text
// ---------------------------------------------------------------------------

/** "21 to 27 December" or "28 December to 3 January". */
export function formatWeekRange(from: string, to: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8, 10)) : formatDateWords(from)} to ${formatDateWords(to)}`;
}

export function diaperWords(f: Pick<DayFacts, 'wet' | 'dirty' | 'mixed'>): string {
  return [f.wet ? `${f.wet} wet` : '', f.dirty ? `${f.dirty} dirty` : '', f.mixed ? `${f.mixed} wet and dirty` : ''].filter(Boolean).join(', ');
}

export function sleepWords(f: DayFacts): string {
  const nap = (f.sleepMin ?? 0) - f.nightSleepMin;
  return [
    f.nightSleepMin > 0 ? `${formatSleepMinutes(f.nightSleepMin)} night` : '',
    nap > 0 ? `${formatSleepMinutes(nap)} in naps` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

export function weightChangeWords(change: { grams: number; days: number; sinceDate: string }): string {
  const g = Math.abs(change.grams);
  const since = `since ${formatDateWords(change.sinceDate)}`;
  if (g === 0) return `No change ${since}`;
  const words = `${g} g ${change.grams > 0 ? 'more' : 'less'} ${since}`;
  return change.days >= cfg.weightPerDayMinDays ? `${words}, about ${Math.round(g / change.days)} g a day` : words;
}

const eventLine = (e: ReportEvent, withDate: boolean) =>
  `${[withDate ? formatDateWords(e.date) : '', e.time].filter(Boolean).join(' ')}${withDate || e.time ? ': ' : ''}${e.text}${e.detail ? `. ${e.detail}` : ''}`;
const noteLine = (n: ReportNote, withDate: boolean) =>
  `${[withDate ? formatDateWords(n.date) : '', n.time].filter(Boolean).join(' ')}${withDate || n.time ? ' ' : ''}${n.text}${n.by ? ` (${n.by})` : ''}`;

const section = (title: string, lines: string[]) => (lines.length ? ['', title, ...lines.map((l) => `- ${l}`)] : []);

type Weight = (kg: number) => string;
type Length = (cm: number) => string;

export function measureWords(m: DailyReport['measures'][number], weight: Weight, length: Length): string {
  return [
    m.weightKg ? weight(m.weightKg) : '',
    m.lengthCm ? length(m.lengthCm) : '',
    m.headCm ? `head ${length(m.headCm)}` : '',
    m.temperature ? `${m.temperature.toFixed(1)} °C` : '',
    m.checkup ? 'at a checkup' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** The daily report as plain text, for a message to another caregiver. */
export function dailyReportText(r: DailyReport, name: string, weight: Weight, length: Length): string {
  const f = r.facts;
  const at = (x: { time: string; text: string }) => `${x.time} ${x.text}`.trim();
  return [
    `${name}, ${formatDateWords(r.date, { weekday: true })}${f.running ? ' (so far)' : ''}`,
    ...(r.empty ? ['Nothing logged.'] : r.summary),
    ...section('Worth knowing', r.events.map((e) => eventLine(e, false))),
    ...section('Feeds', r.feeds.map(at)),
    ...section('Sleep', [
      sleepWords(f),
      f.longestSleep ? `Longest ${formatSleepMinutes(f.longestSleep.min)} (${clockOf(f.longestSleep.startMs)} to ${clockOf(f.longestSleep.endMs)})` : '',
    ].filter(Boolean)),
    ...section('Diapers', [diaperWords(f)].filter(Boolean)),
    ...section('Meals', r.meals.map(at)),
    ...section('Medicine', r.doses.map(at)),
    ...section('Bath and activities', r.activities.map(at)),
    ...section('Measured', r.measures.map((m) => at({ time: m.time, text: measureWords(m, weight, length) }))),
    ...section('Notes', r.notes.map((n) => noteLine(n, false))),
  ].join('\n');
}

export function weeklyReportText(r: WeeklyReport, name: string, weight: Weight): string {
  return [
    `${name}, week of ${formatWeekRange(r.from, r.to)}${r.running ? ' (so far)' : ''}`,
    ...(r.empty ? ['Nothing logged.'] : r.summary),
    ...section('Weight', r.weight ? [`${weight(r.weight.kg)} on ${formatDateWords(r.weight.date)}`, ...(r.weight.change ? [weightChangeWords(r.weight.change)] : [])] : []),
    ...section('Worth knowing', r.events.map((e) => eventLine(e, true))),
    ...section(
      'Day by day',
      r.days
        .filter((f) => !isEmptyDay(f))
        .map((f) =>
          `${formatDateWords(f.date, { weekday: true })}: ${[
            f.milkMl !== null ? `${formatMl(f.milkMl)} mL` : '',
            f.feeds !== null ? count(f.feeds, 'feed') : '',
            f.sleepMin !== null ? `${formatSleepMinutes(f.sleepMin)} sleep` : '',
            f.diapers !== null ? count(f.diapers, 'diaper') : '',
          ]
            .filter(Boolean)
            .join(', ')}${f.running ? ' (so far)' : ''}`
        )
    ),
    ...section('Medicine', r.medicines.map((m) => `${m.name}: ${count(m.doses, 'dose')}`)),
    ...section('Also this week', weekTotalsWords(r)),
    ...section('Notes', r.notes.map((n) => noteLine(n, true))),
  ].join('\n');
}

export function weekTotalsWords(r: WeeklyReport): string[] {
  const t = r.totals;
  return [
    t.meals ? count(t.meals, 'meal') : '',
    t.baths ? count(t.baths, 'bath') : '',
    t.activityMin ? `${formatSleepMinutes(t.activityMin)} of activities` : '',
    t.fussyMin ? `${formatSleepMinutes(t.fussyMin)} fussy` : '',
    t.pumpSessions ? `${count(t.pumpSessions, 'pumping session')}${t.pumpedMl ? `, ${formatMl(t.pumpedMl)} mL` : ''}` : '',
  ].filter(Boolean);
}
