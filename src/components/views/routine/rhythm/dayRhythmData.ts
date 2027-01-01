import { stoolWords } from '../../../../utils/stoolTexture';
import type React from 'react';
import { careDayOf, careDayStartMs, toDayMinute } from '../../../../lib/dayTimes';
import type { PlannedFeedSlot } from '../../../../utils/milkPlan';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../../types';
import { TIMED_ACTIVITY_KINDS, type RunningActivity, type TimedActivityKind } from '../../../../lib/activityTimerStore';
import type { RunningSleep } from '../../../../lib/sleepTimerStore';
import { activityKindOf, activitySpan, activityTitle } from '../../../../utils/activitySummary';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { formatSleepMinutes, getSleepSpans } from '../../../../utils/sleepSummary';
import {
  clusterFeedSessions,
  formatDiaperLoadText,
  formatStoolWord,
  getRoutineCareDay,
  isStoolWarning,
  normalizeFeedingMethod,
  parseDiaperLoadCount,
  parseStoolValue,
} from '../../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../../appConfig';
import { formatChartDay } from '../../../../utils/formatDate';
import type { ChartTipBody } from '../../../charts/ChartTip';
import type { RhythmEditTarget } from '../../../charts/RhythmEdit';
import { formatMl, roundMl } from '../../../../utils/mlAmount';
import { DAY_MIN, type LaneKind, clockMin, isDiaper, isFeed, isMedicineDose, pad, recordDay, shiftYmd, ymd } from './rhythmShared';

/**
 * What was logged on one day and what its chart tips say, shared by the Rhythms Day timeline
 * (DayRhythm.tsx) and Align chart (AlignRhythm.tsx).
 */

type TipRow = React.ComponentProps<typeof ChartTipBody>['rows'][number];
/** Something on the timeline that can be tapped, with where it sits (px in its day) and what its tooltip says. */
export type DayItem = { key: string; lane: LaneKind; x1: number; x2: number; title: string; rows: TipRow[]; target?: RhythmEditTarget; parts?: DayItemPart[] };
/** One of the logs behind a mark that stands for several: the smaller feeds counted as one feed. */
export type DayItemPart = { key: string; time: string; what: string; detail: string; target: RhythmEditTarget };
export type SleepSpanRow = { id: string; start: number; end: number; running: boolean; night: boolean; by?: string; record?: SleepRecord };

export interface DayInputs {
  routine: RoutineRecord[];
  meals: MealRecord[];
  medicine: HealthRecord[];
  sleepSpans: SleepSpanRow[];
  activities: ActivityRecord[];
  runningBath: RunningActivity | null;
  runningActivity: RunningActivity | null;
  runningFussy: RunningActivity | null;
}

/** Everything logged on one day, in minutes after the daily breakpoint the day starts at. */
export function buildDayData(date: string, inp: DayInputs) {
  const dayStart = careDayStartMs(date);
  const dayEnd = careDayStartMs(date, 1);
  const dayMin = (time: string | null): number | null => {
    const min = clockMin(time);
    return min === null ? null : toDayMinute(min);
  };
  const dayRoutine = inp.routine.filter((r) => getRoutineCareDay(r) === date);
  const feedLogs = dayRoutine
    .filter(isFeed)
    .map((r) => ({
      id: r.id,
      min: dayMin(r.time),
      ml: roundMl((r.emb_mL ?? 0) + (r.formula_mL ?? 0)),
      ebm: r.emb_mL ?? 0,
      formula: r.formula_mL ?? 0,
      durationMin: r.feed_duration_min ?? 0,
      // Only a latch feed is a breastfeed; a duration alone is how long the feed took.
      latch: normalizeFeedingMethod(r.feeding_method) === 'latch',
      time: (r.time ?? '').slice(0, 5),
      by: r.name ?? '',
      remark: r.remark ?? '',
      row: r,
    }))
    .filter((f): f is typeof f & { min: number } => f.min !== null);
  // Logs counted as the same feed (within the merge gap, as everywhere in the app) are one mark at
  // the feed's start, under its first log's id (owner, Dec 26 2026).
  const logOf = new Map(feedLogs.map((f) => [f.id, f]));
  const feeds = clusterFeedSessions(feedLogs.map((f) => f.row)).map((s) => {
    const logs = s.recordIds.flatMap((id) => logOf.get(id) ?? []);
    const { id, min, time } = logs[0];
    // Only a feed with a duration has a length: from its start to the end of its last log.
    const endMin = s.durationMin > 0 ? Math.min(DAY_MIN, Math.max(...logs.map((f) => f.min + f.durationMin))) : min;
    return { id, min, endMin, time, ml: s.totalMl, ebm: s.ebmMl, formula: s.formulaMl, breastfed: logs.some((f) => f.latch), logs };
  });
  const diapers = dayRoutine
    .filter(isDiaper)
    .map((r) => ({
      id: r.id,
      min: dayMin(r.time),
      dirty: Boolean(r.stool) || /dirty|poo|stool|both|mixed/i.test(r.diaper ?? ''),
      time: (r.time ?? '').slice(0, 5),
      what: r.diaper || 'Stool',
      stool: formatStoolWord(r.stool),
      stoolCode: parseStoolValue(r.stool).type,
      stoolColour: APP_CONFIG.diaper.stoolChartColours[parseStoolValue(r.stool).type] ?? null,
      stoolWarning: isStoolWarning(r.stool),
      load: parseDiaperLoadCount(r['diaper load'], 1),
      by: r.name ?? '',
      remark: r.remark ?? '',
      row: r,
    }))
    .filter((d): d is typeof d & { min: number } => d.min !== null);
  const dayMeals = inp.meals
    .filter((m) => recordDay(m) === date)
    .map((m) => ({
      id: m.id,
      min: dayMin(m.time),
      food: m.food ?? '',
      amount: m.amount ?? '',
      firstTime: Boolean(m.first_time),
      reaction: m.reaction ?? '',
      time: (m.time ?? '').slice(0, 5),
      by: m.name ?? '',
      row: m,
    }))
    .filter((m): m is typeof m & { min: number } => m.min !== null);
  const doses = inp.medicine
    .filter((h) => isMedicineDose(h) && recordDay(h) === date)
    .map((h) => ({
      id: h.id,
      min: dayMin(h.time),
      time: (h.time ?? '').slice(0, 5),
      name: (h.medicine ?? '').trim(),
      dose: h.dose !== null && h.dose !== undefined ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : '',
      by: h.name ?? '',
      row: h,
    }))
    .filter((d): d is typeof d & { min: number } => d.min !== null);
  const now = Date.now();
  const sleeps = inp.sleepSpans
    .map((s) => ({ ...s, from: Math.max(s.start, dayStart), to: Math.min(s.end, dayEnd) }))
    .filter((s) => s.to > s.from)
    .map((s) => ({ ...s, fromMin: (s.from - dayStart) / 60_000, toMin: (s.to - dayStart) / 60_000 }));
  const sleepMin = sleeps.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
  const totalMl = feeds.reduce((a, f) => roundMl(a + f.ml), 0);
  const barsFor = (kind: TimedActivityKind, running: RunningActivity | null) => {
    const list = inp.activities
      .filter((r) => activityKindOf(r) === kind)
      .map((r) => ({ r, span: activitySpan(r) }))
      .filter((x): x is { r: ActivityRecord; span: { start: number; end: number } } => x.span !== null)
      .map(({ r, span }) => ({ id: String(r.id), start: span.start, end: span.end, running: false, what: activityTitle(r), by: r.name ?? '', record: r as ActivityRecord | undefined }));
    if (running) {
      list.push({ id: 'running', start: running.startMs, end: now, running: true, what: running.activity || DATA_KINDS[kind].label, by: '', record: undefined });
    }
    return list
      .map((s) => ({ ...s, from: Math.max(s.start, dayStart), to: Math.min(s.end, dayEnd) }))
      .filter((s) => s.to > s.from)
      .map((s) => ({ ...s, fromMin: (s.from - dayStart) / 60_000, toMin: (s.to - dayStart) / 60_000 }));
  };
  const baths = barsFor('bath', inp.runningBath);
  const acts = barsFor('activity', inp.runningActivity);
  const fussy = barsFor('fussy', inp.runningFussy);
  const fussyMin = fussy.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
  const activityMin = acts.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
  return { feeds, diapers, dayMeals, doses, sleeps, sleepMin, totalMl, baths, acts, activityMin, fussy, fussyMin };
}
export type DayData = ReturnType<typeof buildDayData>;

/** The bars of a bath, activity or fussy lane. */
export const timedBars = (data: DayData, kind: TimedActivityKind) =>
  kind === 'bath' ? data.baths : kind === 'fussy' ? data.fussy : data.acts;

// Diaper dot: size follows the load (x1 = smallest dot, full size at chartFullSizeLoad); a dirty
// diaper is filled with its stool colour when one was logged.
export const diaperShare = (load: number) =>
  Math.min(1, Math.max(0, (load - 1) / Math.max(1, APP_CONFIG.diaper.chartFullSizeLoad - 1)));
// Any logged stool colour wins; a wet diaper is dodger blue; stool with no colour logged is grey.
export const diaperFill = (d: { dirty: boolean; stoolColour: string | null }) =>
  d.stoolColour ?? (d.dirty ? APP_CONFIG.diaper.stoolUnknownChartColour : APP_CONFIG.diaper.wetChartColour);
export const WET = APP_CONFIG.diaper.wetChartColour;

export function dayTotals(data: DayData): Record<LaneKind, string> {
  return {
    milk: data.feeds.length ? `${data.totalMl} mL (${data.feeds.length})` : '0',
    meal: String(data.dayMeals.length),
    diaper: String(data.diapers.length),
    sleep: data.sleepMin > 0 ? formatSleepMinutes(data.sleepMin) : '0',
    bath: String(data.baths.length),
    activity: data.activityMin > 0 ? formatSleepMinutes(data.activityMin) : '0',
    fussy: data.fussyMin > 0 ? formatSleepMinutes(data.fussyMin) : '0',
    medicine: String(data.doses.length),
  };
}

/** Tooltip items of one day; keys start with the day so a sleep over the daily breakpoint stays apart. */
/** The day's projected feeds (the planner's slots, as on the Milk intake bar), in minutes after the daily breakpoint. */
export function plannedFeedMarks(date: string, slots: PlannedFeedSlot[]) {
  const dayStart = careDayStartMs(date);
  return slots
    .filter((s) => careDayOf(s.atMs) === date)
    .map((s) => {
      const at = new Date(s.atMs);
      return { ...s, id: String(s.atMs), min: (s.atMs - dayStart) / 60_000, time: `${pad(at.getHours())}:${pad(at.getMinutes())}` };
    });
}

export const MILK_TIME_FONT = 9;
/** How far a time may move sideways from its mark to make room (px). */
const MILK_TIME_NUDGE = 8;
/**
 * Where each feed's time goes on the Milk line: below its mark, above it when the one before is in the way,
 * a little to the side when that is enough. With no room at all it is left out (a tap or a pinch shows it).
 */
export function placeMilkTimes<T extends { min: number; time: string }>(feeds: T[], x: (min: number) => number, width: number) {
  const ends = { below: -Infinity, above: -Infinity };
  const out: (T & { cx: number; above: boolean })[] = [];
  for (const f of [...feeds].sort((a, b) => a.min - b.min)) {
    const half = (f.time.length * MILK_TIME_FONT * 0.56) / 2;
    const wanted = Math.min(width - half - 1, Math.max(half + 3, x(f.min)));
    const at = (row: 'below' | 'above') => Math.max(wanted, ends[row] + 2 + half);
    const fits = (row: 'below' | 'above', nudge: number) => at(row) - wanted <= nudge && at(row) + half <= width;
    const row = fits('below', 0) ? 'below' : fits('above', 0) ? 'above' : fits('below', MILK_TIME_NUDGE) ? 'below' : fits('above', MILK_TIME_NUDGE) ? 'above' : null;
    if (!row) continue;
    const cx = at(row);
    ends[row] = cx + half;
    out.push({ ...f, cx, above: row === 'above' });
  }
  return out;
}

/** Tips for the projected feeds. They are not records, so there is nothing to edit. */
export function plannedFeedItems(date: string, slots: PlannedFeedSlot[], x: (min: number) => number): DayItem[] {
  return plannedFeedMarks(date, slots).map((s) => ({
    key: `${date}|planned:${s.id}`,
    lane: 'milk',
    x1: x(s.min),
    x2: x(s.min),
    title: `${s.time} · Projected feed`,
    rows: [
      { label: 'Amount', value: `${formatMl(s.volumeMl)} mL`, colour: DATA_KINDS.milk.chart },
      ...(s.edited ? [{ label: 'Set by hand' }] : []),
    ],
  }));
}

export function buildDayItems(date: string, data: DayData, x: (min: number) => number): DayItem[] {
  const clockAt = (ms: number) => {
    const d = new Date(ms);
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const day = ymd(d);
    return day === date ? hm : `${hm} (${day === shiftYmd(date, -1) ? 'day before' : day === shiftYmd(date, 1) ? 'next day' : formatChartDay(day)})`;
  };
  const extra = (by: string, remark: string): TipRow[] => [
    ...(by ? [{ label: `Logged by ${by}` }] : []),
    ...(remark ? [{ label: remark }] : []),
  ];
  const k = (s: string) => `${date}|${s}`;
  const items: DayItem[] = [];
  for (const f of data.feeds) {
    const [first, ...more] = f.logs;
    const rows: TipRow[] = [];
    if (more.length > 0) {
      rows.push({ label: `${f.logs.length} feeds counted as one`, value: f.ebm > 0 && f.formula > 0 ? `${formatMl(f.ml)} mL` : undefined });
    }
    if (f.ebm > 0) rows.push({ label: 'Breast milk', value: `${formatMl(f.ebm)} mL`, colour: DATA_KINDS.milk.chart });
    if (f.formula > 0) rows.push({ label: 'Formula', value: `${formatMl(f.formula)} mL`, colour: DATA_KINDS.milk.chart, opacity: 0.5 });
    if (f.breastfed) {
      const latchMin = f.logs.reduce((a, log) => a + (log.latch ? log.durationMin : 0), 0);
      rows.push({ label: 'Breastfeed', value: latchMin > 0 ? formatSleepMinutes(latchMin) : undefined, colour: DATA_KINDS.latch.chart });
    }
    // A feed with a duration is drawn from its start to its end, so the tip covers all of it.
    const mark = { key: k(`milk:${f.id}`), lane: 'milk' as const, x1: x(f.min), x2: x(f.endMin) };
    if (more.length > 0) {
      items.push({
        ...mark,
        title: `${f.time} to ${f.logs[f.logs.length - 1].time} · ${DATA_KINDS.milk.label}`,
        rows,
        parts: f.logs.map((log) => ({
          key: String(log.id),
          time: log.time,
          what:
            [
              log.ebm > 0 ? `Breast milk ${formatMl(log.ebm)} mL` : '',
              log.formula > 0 ? `Formula ${formatMl(log.formula)} mL` : '',
              [log.latch ? 'Breastfeed' : '', log.durationMin > 0 ? formatSleepMinutes(log.durationMin) : ''].filter(Boolean).join(' '),
            ]
              .filter(Boolean)
              .join(' · '),
          detail: [log.by ? `Logged by ${log.by}` : '', log.remark].filter(Boolean).join(' · '),
          target: { kind: 'routine', record: log.row },
        })),
      });
      continue;
    }
    if (first.durationMin > 0 && !first.latch) rows.push({ label: 'Duration', value: formatSleepMinutes(first.durationMin) });
    items.push({ ...mark, title: `${f.time} · ${DATA_KINDS.milk.label}`, rows: [...rows, ...extra(first.by, first.remark)], target: { kind: 'routine', record: first.row } });
  }
  for (const m of data.dayMeals) {
    items.push({
      key: k(`meal:${m.id}`),
      lane: 'meal',
      x1: x(m.min),
      x2: x(m.min),
      title: `${m.time} · ${DATA_KINDS.meal.label}`,
      rows: [
        { label: m.food || DATA_KINDS.meal.label, value: m.amount || undefined, colour: DATA_KINDS.meal.chart },
        ...(m.firstTime ? [{ label: 'First time trying this food' }] : []),
        ...(m.reaction ? [{ label: `Reaction: ${m.reaction}` }] : []),
        ...extra(m.by, ''),
      ],
      target: { kind: 'meal', record: m.row },
    });
  }
  for (const d of data.diapers) {
    items.push({
      key: k(`diaper:${d.id}`),
      lane: 'diaper',
      x1: x(d.min),
      x2: x(d.min),
      title: `${d.time} · ${DATA_KINDS.diaper.label}`,
      rows: [
        { label: d.what, value: d.load > 1 ? formatDiaperLoadText(d.load) : undefined, colour: diaperFill(d) },
        ...(stoolWords(d.row) && stoolWords(d.row) !== d.what ? [{ label: `Stool: ${stoolWords(d.row)}`, colour: d.stoolColour ?? undefined }] : []),
        ...(d.stoolWarning ? [{ label: APP_CONFIG.diaper.stoolWarningText }] : []),
        ...extra(d.by, d.remark),
      ],
      target: { kind: 'routine', record: d.row },
    });
  }
  for (const d of data.doses) {
    items.push({
      key: k(`medicine:${d.id}`),
      lane: 'medicine',
      x1: x(d.min),
      x2: x(d.min),
      title: `${d.time} · ${DATA_KINDS.medicine.label}`,
      rows: [{ label: d.name || DATA_KINDS.medicine.label, value: d.dose || undefined, colour: DATA_KINDS.medicine.chart }, ...extra(d.by, '')],
      target: { kind: 'medicine', record: d.row },
    });
  }
  for (const s of data.sleeps) {
    const whole = (s.end - s.start) / 60_000;
    const onDay = s.toMin - s.fromMin;
    items.push({
      key: k(`sleep:${s.id}`),
      lane: 'sleep',
      x1: x(s.fromMin),
      x2: x(s.toMin),
      title: `${clockAt(s.start)} to ${s.running ? 'now' : clockAt(s.end)}`,
      rows: [
        {
          label: s.night ? 'Night sleep' : 'Nap',
          value: `${formatSleepMinutes(whole)}${s.running ? ' so far' : ''}`,
          colour: DATA_KINDS.sleep.chart,
          opacity: s.running ? 0.55 : 1,
        },
        ...(Math.round(onDay) < Math.round(whole) ? [{ label: 'On this day', value: formatSleepMinutes(onDay) }] : []),
        ...extra(s.by ?? '', ''),
      ],
      target: s.record ? { kind: 'sleep', record: s.record } : undefined,
    });
  }
  for (const kind of TIMED_ACTIVITY_KINDS) {
    for (const s of timedBars(data, kind)) {
      items.push({
        key: k(`${kind}:${s.id}`),
        lane: kind,
        x1: x(s.fromMin),
        x2: x(s.toMin),
        title: `${clockAt(s.start)} to ${s.running ? 'now' : clockAt(s.end)}`,
        rows: [
          {
            label: s.what || DATA_KINDS[kind].label,
            value: `${formatSleepMinutes((s.end - s.start) / 60_000)}${s.running ? ' so far' : ''}`,
            colour: DATA_KINDS[kind].chart,
            opacity: s.running ? 0.55 : 1,
          },
          ...extra(s.by, ''),
        ],
        target: s.record ? { kind: 'activity', record: s.record } : undefined,
      });
    }
  }
  return items;
}

/** Sleeps as spans of time, with the running timer's sleep up to now. */
export function toSleepSpanRows(sleep: SleepRecord[], runningSleep: RunningSleep | null): SleepSpanRow[] {
  const spans: SleepSpanRow[] = getSleepSpans(sleep).map((s) => ({
    id: String(s.record.id),
    start: s.span.start,
    end: s.span.end,
    running: false,
    night: s.record.sleep_type === 'night',
    by: s.record.name ?? '',
    record: s.record,
  }));
  if (runningSleep) spans.push({ id: 'running', start: runningSleep.startMs, end: Date.now(), running: true, night: runningSleep.type === 'night' });
  return spans;
}
