import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useHistoryNeed } from '../../../hooks/useHistoryNeed';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../lib/activityTimerStore';
import { activityKindOf, activitySpan, activityTitle } from '../../../utils/activitySummary';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import { useElementWidth } from '../../../hooks/useElementWidth';
import { feedMark, timelineDotScale } from '../../../utils/timelineScale';
import { stripDays, usePinchZoom, useTrendStrip } from '../../../hooks/useTrendStrip';
import { formatSleepMinutes, getSleepSpans } from '../../../utils/sleepSummary';
import {
  formatDiaperLoadText,
  formatStoolWord,
  getRoutineRecordDate,
  isStoolWarning,
  normalizeFeedingMethod,
  parseDiaperLoadCount,
  parseStoolValue,
} from '../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../appConfig';
import type { RunningSleep } from '../../../lib/sleepTimerStore';
import { formatChartDay, formatDateWords } from '../../../utils/formatDate';
import { ChartTipBody, ChartTipFrame } from '../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit, type RhythmEditTarget } from '../../charts/RhythmEdit';
import { loggedByText } from '../../../utils/caregiver';
import { roundMl } from '../../../utils/mlAmount';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */

const DAY_MIN = 24 * 60;
const DAY_MS = DAY_MIN * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shiftYmd = (date: string, days: number) => {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return ymd(d);
};
const dayLabel = (date: string, today: string) =>
  date === today
    ? 'Today'
    : date === shiftYmd(today, -1)
      ? 'Yesterday'
      : new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const clockMin = (time: string | null): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v < DAY_MIN ? v : null;
};
const isFeed = (r: RoutineRecord) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
const isDiaper = (r: RoutineRecord) => Boolean(r.diaper || r.stool);
/** Outline of a diaper dot whose stool colour should go to the doctor (pale, red, black). */
const STOOL_WARNING_RING = '#dc2626';
const stoolOrder = (code: string) => APP_CONFIG.diaper.stoolTypeOptions.findIndex((o) => o.code === code);

const tinyBtn =
  'w-9 h-9 rounded-full border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-default';

// ---------------------------------------------------------------------------
// Day timeline
// ---------------------------------------------------------------------------

type LaneKind = Extract<DataKind, 'milk' | 'meal' | 'diaper' | 'sleep' | 'bath' | 'activity' | 'medicine'>;

const isMedicineDose = (r: HealthRecord) => (r.kind ?? 'medicine') === 'medicine' && Boolean((r.medicine ?? '').trim());

interface DayRhythmProps {
  routine: RoutineRecord[];
  meals: MealRecord[];
  sleep: SleepRecord[];
  /** Rows of the `health` table. */
  medicine: HealthRecord[];
  runningSleep: RunningSleep | null;
  /** Bath and activities (Activity card); each lane appears once one has been logged or is running. */
  activities?: ActivityRecord[];
  runningActivities?: Partial<Record<TimedActivityKind, RunningActivity | null>>;
  showMeals: boolean;
  /** Always show the medicine lane (Routine). Otherwise it appears once a dose has been logged. */
  alwaysShowMedicine?: boolean;
}

const LABEL_W = 52;
const LANE_H = 30;
const TRACK_H = 6;
/** Row above the lanes that names each day of the strip. */
const HEAD_H = 16;
const TOP = HEAD_H + 4;
const laneY = (i: number) => TOP + i * LANE_H + LANE_H / 2;

type TipRow = React.ComponentProps<typeof ChartTipBody>['rows'][number];
/** Something on the timeline that can be tapped, with where it sits (px in its day) and what its tooltip says. */
type DayItem = { key: string; lane: LaneKind; x1: number; x2: number; title: string; rows: TipRow[]; target?: RhythmEditTarget };
type SleepSpanRow = { id: string; start: number; end: number; running: boolean; night: boolean; by?: string; record?: SleepRecord };

interface DayInputs {
  routine: RoutineRecord[];
  meals: MealRecord[];
  medicine: HealthRecord[];
  sleepSpans: SleepSpanRow[];
  activities: ActivityRecord[];
  runningBath: RunningActivity | null;
  runningActivity: RunningActivity | null;
}

/** Everything logged on one day, in minutes from that day's midnight. */
function buildDayData(date: string, inp: DayInputs) {
  const dayStart = new Date(`${date}T00:00`).getTime();
  const dayEnd = dayStart + DAY_MS;
  const dayRoutine = inp.routine.filter((r) => getRoutineRecordDate(r) === date);
  const feeds = dayRoutine
    .filter(isFeed)
    .map((r) => ({
      id: r.id,
      min: clockMin(r.time),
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
  const diapers = dayRoutine
    .filter(isDiaper)
    .map((r) => ({
      id: r.id,
      min: clockMin(r.time),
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
    .filter((m) => m.date === date)
    .map((m) => ({
      id: m.id,
      min: clockMin(m.time),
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
    .filter((h) => isMedicineDose(h) && h.date === date)
    .map((h) => ({
      id: h.id,
      min: clockMin(h.time),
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
  const activityMin = acts.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
  return { feeds, diapers, dayMeals, doses, sleeps, sleepMin, totalMl, baths, acts, activityMin };
}
type DayData = ReturnType<typeof buildDayData>;

// Diaper dot: size follows the load (x1 = smallest dot, full size at chartFullSizeLoad); a dirty
// diaper is filled with its stool colour when one was logged.
const diaperShare = (load: number) =>
  Math.min(1, Math.max(0, (load - 1) / Math.max(1, APP_CONFIG.diaper.chartFullSizeLoad - 1)));
// Any logged stool colour wins; a wet diaper is dodger blue; stool with no colour logged is grey.
const diaperFill = (d: { dirty: boolean; stoolColour: string | null }) =>
  d.stoolColour ?? (d.dirty ? APP_CONFIG.diaper.stoolUnknownChartColour : APP_CONFIG.diaper.wetChartColour);
const WET = APP_CONFIG.diaper.wetChartColour;

function dayTotals(data: DayData): Record<LaneKind, string> {
  return {
    milk: data.feeds.length ? `${data.totalMl} mL (${data.feeds.length})` : '0',
    meal: String(data.dayMeals.length),
    diaper: String(data.diapers.length),
    sleep: data.sleepMin > 0 ? formatSleepMinutes(data.sleepMin) : '0',
    bath: String(data.baths.length),
    activity: data.activityMin > 0 ? formatSleepMinutes(data.activityMin) : '0',
    medicine: String(data.doses.length),
  };
}

/** Tooltip items of one day; keys start with the day so a sleep across midnight stays apart. */
function buildDayItems(date: string, data: DayData, x: (min: number) => number): DayItem[] {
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
    const rows: TipRow[] = [];
    if (f.ebm > 0) rows.push({ label: 'Breast milk', value: `${f.ebm} mL`, colour: DATA_KINDS.milk.chart });
    if (f.formula > 0) rows.push({ label: 'Formula', value: `${f.formula} mL`, colour: DATA_KINDS.milk.chart, opacity: 0.5 });
    if (f.durationMin > 0) rows.push({ label: f.latch ? 'Breastfeed' : 'Duration', value: formatSleepMinutes(f.durationMin) });
    if (rows.length === 0) rows.push({ label: f.latch ? 'Breastfeed' : 'Feed' });
    // A feed with a duration is drawn from its start to its end, so the tip covers all of it.
    const endMin = f.durationMin > 0 ? Math.min(DAY_MIN, f.min + f.durationMin) : f.min;
    items.push({ key: k(`milk:${f.id}`), lane: 'milk', x1: x(f.min), x2: x(endMin), title: `${f.time} · ${DATA_KINDS.milk.label}`, rows: [...rows, ...extra(f.by, f.remark)], target: { kind: 'routine', record: f.row } });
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
        ...(d.stool && d.stool !== d.what ? [{ label: `Stool: ${d.stool}`, colour: d.stoolColour ?? undefined }] : []),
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
  for (const kind of ['bath', 'activity'] as const) {
    for (const s of kind === 'bath' ? data.baths : data.acts) {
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

/**
 * Day timeline (owner, Dec 18 2026): one continuous strip of days that scrolls sideways like the
 * Milk intake bar. Lane names stay still on the left; each day is one card width, joined to the
 * next at a midnight line with the day's name above it. The kind buttons and legend show the day
 * that fills most of the strip, and in the Rhythms card that day is the card's chosen day.
 */
export const DayRhythm: React.FC<DayRhythmProps> = ({
  routine,
  meals,
  sleep,
  medicine,
  runningSleep,
  activities = [],
  runningActivities = {},
  showMeals,
  alwaysShowMedicine = false,
}) => {
  const today = ymd(new Date());
  // Redraw once a minute so the now line keeps up with the clock.
  const [, setMinuteTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setMinuteTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const stripCfg = APP_CONFIG.charts.dayRhythmStrip;
  // Inside the Rhythms card the day comes from the card's date selector; elsewhere it has its own arrows.
  const shared = useRhythmDate();
  const minDate = React.useContext(RhythmRangeContext)?.min ?? null;
  const [ownDate, setOwnDate] = useState(today);
  const [date, setDate] = shared ?? [ownDate, setOwnDate];
  const dateRef = useRef(date);
  dateRef.current = date;
  const setDateRef = useRef(setDate);
  setDateRef.current = setDate;

  // The day filling most of the strip; it follows scrolling and the chosen day.
  const [visible, setVisible] = useState(date);
  const visibleRef = useRef(visible);
  // Older days may be before the recent history loaded at start.
  useHistoryNeed(visible < today ? shiftYmd(visible, -(stripCfg.renderNearbyDays + stripCfg.minZoomDays)) : null);
  const [focus, setFocus] = useState<LaneKind | null>(null);
  const rhythmEdit = useRhythmEdit();
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [pickKey, setPickKey] = useState<string | null>(null);
  const activeKey = hoverKey ?? pickKey;
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const viewW = Math.max(120, W - LABEL_W);
  // Pinch zoom (owner, Dec 18 2026): 1 = one day per width; out to a week, in to two hours.
  const sharedZoom = useRhythmZoom();
  const [ownZoom, setOwnZoom] = useState(1);
  const [rawZoom, setZoom] = sharedZoom ?? [ownZoom, setOwnZoom];
  const clampZoom = (z: number) => Math.min(stripCfg.maxZoom, Math.max(1 / stripCfg.minZoomDays, z));
  const zoom = clampZoom(rawZoom);
  const panelW = viewW * zoom;
  const nearby = Math.max(stripCfg.renderNearbyDays, Math.ceil(1 / zoom) + 1);
  const stripRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setPickKey(null);
    setHoverKey(null);
  }, [visible]);

  const showMedicine = useMemo(() => alwaysShowMedicine || medicine.some(isMedicineDose), [alwaysShowMedicine, medicine]);
  const runningBath = runningActivities.bath ?? null;
  const runningActivity = runningActivities.activity ?? null;
  const showBath = useMemo(() => Boolean(runningBath) || activities.some((r) => activityKindOf(r) === 'bath'), [activities, runningBath]);
  const showActivity = useMemo(
    () => Boolean(runningActivity) || activities.some((r) => activityKindOf(r) === 'activity'),
    [activities, runningActivity]
  );
  const lanes: LaneKind[] = [
    'milk',
    ...(showMeals ? (['meal'] as LaneKind[]) : []),
    'diaper',
    'sleep',
    ...(showBath ? (['bath'] as LaneKind[]) : []),
    ...(showActivity ? (['activity'] as LaneKind[]) : []),
    ...(showMedicine ? (['medicine'] as LaneKind[]) : []),
  ];
  const H = TOP + lanes.length * LANE_H + 18;
  const x = (min: number) => (min / DAY_MIN) * panelW;

  // Days in the strip: from the birth date (or the first logged day) up to today.
  const earliestLogged = useMemo(() => {
    let first: string | null = null;
    const see = (d: string | null | undefined) => {
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && (!first || d < first)) first = d;
    };
    for (const r of routine) see(getRoutineRecordDate(r));
    for (const m of meals) see(m.date);
    for (const h of medicine) if (isMedicineDose(h)) see(h.date);
    return first as string | null;
  }, [routine, meals, medicine]);
  const dates = useMemo(() => {
    let first = minDate ?? earliestLogged ?? today;
    if (!minDate) {
      const atLeast = shiftYmd(today, -(stripCfg.minDays - 1));
      if (first > atLeast) first = atLeast;
    }
    if (date < first) first = date;
    const floor = shiftYmd(today, -(stripCfg.maxDays - 1));
    if (first < floor) first = floor;
    if (first > today) first = today;
    const out: string[] = [];
    for (let d = first; d <= today && out.length < stripCfg.maxDays; d = shiftYmd(d, 1)) out.push(d);
    return out;
  }, [minDate, earliestLogged, today, date, stripCfg.minDays, stripCfg.maxDays]);
  const visibleIdx = Math.max(0, dates.indexOf(visible));

  const sleepSpans = useMemo(() => {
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
  }, [sleep, runningSleep]);

  // Only the days near the one in view are drawn; the rest are empty spaces of the same width.
  const models = useMemo(() => {
    const inp: DayInputs = { routine, meals, medicine, sleepSpans, activities, runningBath, runningActivity };
    const out = new Map<string, { data: DayData; items: DayItem[]; totals: Record<LaneKind, string> }>();
    const from = Math.max(0, visibleIdx - nearby);
    const to = Math.min(dates.length - 1, visibleIdx + nearby);
    for (let i = from; i <= to; i += 1) {
      const d = dates[i];
      const data = buildDayData(d, inp);
      out.set(d, { data, items: buildDayItems(d, data, (min) => (min / DAY_MIN) * panelW), totals: dayTotals(data) });
    }
    return out;
  }, [routine, meals, medicine, sleepSpans, activities, runningBath, runningActivity, dates, visibleIdx, panelW, nearby]);

  const shown = models.get(visible) ?? models.get(dates[dates.length - 1]);
  const shownData = shown?.data;
  const totals = shown?.totals ?? dayTotals(buildDayData(visible, { routine: [], meals: [], medicine: [], sleepSpans: [], activities: [], runningBath: null, runningActivity: null }));
  const anyStoolNoColour = Boolean(shownData?.diapers.some((d) => d.dirty && !d.stoolColour));
  const dayStools = Array.from(
    new Map(
      (shownData?.diapers ?? [])
        .filter((d) => d.stoolColour && d.stool)
        .map((d) => [d.stool, { colour: d.stoolColour as string, warning: d.stoolWarning, code: d.stoolCode }]),
    ),
  ).sort(([, a], [, b]) => stoolOrder(a.code) - stoolOrder(b.code));
  const empty =
    !shownData ||
    shownData.feeds.length + shownData.diapers.length + shownData.dayMeals.length + shownData.sleeps.length + shownData.doses.length + shownData.baths.length + shownData.acts.length === 0;
  const faded = (k: LaneKind) => (focus !== null && focus !== k ? 0.25 : 1);
  const activeItem = activeKey ? models.get(activeKey.split('|')[0])?.items.find((it) => it.key === activeKey) ?? null : null;

  // --- Scrolling -----------------------------------------------------------------------------
  // A glide to a chosen day: days passed on the way don't become the chosen day.
  const targetRef = useRef<string | null>(null);
  const scrollToDate = (d: string, smooth: boolean) => {
    const strip = stripRef.current;
    const idx = dates.indexOf(d);
    const el = idx >= 0 ? (strip?.children[idx] as HTMLElement | undefined) : undefined;
    if (!strip || !el) return;
    const far = Math.abs(idx - dates.indexOf(visibleRef.current)) > stripCfg.smoothJumpMaxDays;
    // The day's middle at the middle of the view (one day per width: the whole day).
    const left = el.offsetLeft + el.offsetWidth / 2 - strip.clientWidth / 2;
    if (smooth && !far && typeof strip.scrollTo === 'function') {
      targetRef.current = d;
      strip.scrollTo({ left, behavior: 'smooth' });
    } else {
      targetRef.current = null;
      strip.scrollLeft = left;
      visibleRef.current = d;
      setVisible(d);
      centerRef.current = null;
    }
  };
  // Where the middle of the view is, as a share of the strip, so a pinch zooms around it.
  const centerRef = useRef<number | null>(null);
  // The chosen day changed elsewhere (date selector, Today, arrows): bring it into view.
  useLayoutEffect(() => {
    if (date !== visibleRef.current) scrollToDate(date, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  // Keep the same day in view when older days are added.
  useLayoutEffect(() => {
    scrollToDate(visibleRef.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates[0], H]);
  // A pinch or a new card width keeps the same moment in the middle of the view.
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (strip && centerRef.current !== null && strip.scrollWidth > 0) {
      strip.scrollLeft = centerRef.current * strip.scrollWidth - strip.clientWidth / 2;
    } else {
      scrollToDate(visibleRef.current, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelW]);
  usePinchZoom(stripRef, (f) => setZoom(clampZoom(zoom * f)));
  // A strip drawn while hidden (folded card, other tab) has no width yet: line it up once it shows.
  const realignRef = useRef(() => {});
  realignRef.current = () => scrollToDate(visibleRef.current, false);
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || typeof ResizeObserver === 'undefined') return;
    let width = strip.clientWidth;
    const ro = new ResizeObserver(() => {
      if (strip.clientWidth !== width) {
        width = strip.clientWidth;
        if (width > 0) realignRef.current();
      }
    });
    ro.observe(strip);
    return () => ro.disconnect();
  }, []);

  const scrollFrame = useRef<number | null>(null);
  const handleScroll = () => {
    if (scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const strip = stripRef.current;
      if (!strip || strip.children.length === 0) return;
      // The day under the middle of the view.
      const width = (strip.children[0] as HTMLElement).offsetWidth || 1;
      const mid = strip.scrollLeft + strip.clientWidth / 2;
      centerRef.current = strip.scrollWidth > 0 ? mid / strip.scrollWidth : null;
      const best = Math.min(strip.children.length - 1, Math.max(0, Math.floor(mid / width)));
      const v = dates[best];
      if (!v) return;
      if (v !== visibleRef.current) {
        visibleRef.current = v;
        setVisible(v);
      }
      if (targetRef.current) {
        if (v === targetRef.current) targetRef.current = null;
        return;
      }
      if (v !== dateRef.current) setDateRef.current(v);
    });
  };
  useEffect(
    () => () => {
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    },
    []
  );

  // Mouse drag on laptops (touch and trackpads scroll natively). A drag is not a tap.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    targetRef.current = null;
    dragged.current = false;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !stripRef.current) return;
    drag.current = { x: e.clientX, left: stripRef.current.scrollLeft, moved: false };
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const strip = stripRef.current;
    if (!d || !strip) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    if (!d.moved) strip.setPointerCapture(e.pointerId);
    d.moved = true;
    dragged.current = true;
    setHoverKey(null);
    strip.scrollLeft = d.left - dx;
  };
  const handlePointerUp = () => {
    drag.current = null;
  };

  // Find the item nearest the finger or pointer, in the lane under it. Dots are small on a phone,
  // so a tap counts within `reach` pixels of a dot or bar.
  // Marks near midnight spill over the day line, so the days on either side are searched too.
  const hitTest = (e: React.MouseEvent<SVGSVGElement>, day: string, reach: number): string | null => {
    const items: DayItem[] = [];
    for (const [nd, off] of [[day, 0], [shiftYmd(day, -1), -panelW], [shiftYmd(day, 1), panelW]] as const) {
      for (const it of models.get(nd)?.items ?? []) items.push(off ? { ...it, x1: it.x1 + off, x2: it.x2 + off } : it);
    }
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    const li = Math.floor((py - TOP) / LANE_H);
    if (li < 0 || li >= lanes.length) return null;
    let best: string | null = null;
    let bestD = reach;
    for (const it of items) {
      if (it.lane !== lanes[li]) continue;
      const d = px < it.x1 ? it.x1 - px : px > it.x2 ? px - it.x2 : 0;
      if (d <= bestD) {
        best = it.key;
        bestD = d;
      }
    }
    return best;
  };

  const renderDay = (d: string, i: number) => {
    const model = models.get(d);
    if (!model) return <div key={d} className="shrink-0" style={{ width: panelW, height: H }} aria-hidden="true" />;
    const { data } = model;
    const nowMin = d === today ? new Date().getHours() * 60 + new Date().getMinutes() : null;
    const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml));
    const feedDots = timelineDotScale(panelW, TRACK_H, data.feeds.map((f) => x(f.min)));
    const mealDots = timelineDotScale(panelW, TRACK_H, data.dayMeals.map((m) => x(m.min)));
    // Diaper dots get the full size range (up to 1.5 times the bar) so the load is easy to read.
    const diaperDots = timelineDotScale(panelW, TRACK_H, data.diapers.map((m) => x(m.min)), { maxR: TRACK_H * 1.5 });
    const doseDots = timelineDotScale(panelW, TRACK_H, data.doses.map((m) => x(m.min)));
    const active = activeItem && activeItem.key.startsWith(`${d}|`) ? activeItem : null;
    // What each mark looks like as drawn, so the ring of the tapped one fits around it exactly.
    const shapes = new Map<string, { kind: 'dot'; cx: number; r: number } | { kind: 'bar'; x: number; w: number; h: number; rx: number }>();
    const first = i === 0;
    const last = d === today;
    const laneBottom = TOP + lanes.length * LANE_H;
    // Hour marks every 1, 2, 3, 6, 12 or 24 hours, whichever keeps them about 44 px apart.
    const hourStep = [1, 2, 3, 6, 12, 24].find((st) => (st * panelW) / 24 >= 44) ?? 24;
    const hourMarks = Array.from({ length: Math.ceil(24 / hourStep) }, (_, n) => n * hourStep);
    // Wrapped in a div: SVG elements have no offsetLeft, which the scrolling reads.
    return (
      <div key={d} className="relative shrink-0" style={{ width: panelW }}>
      <svg
        width={panelW}
        height={H}
        viewBox={`0 0 ${panelW} ${H}`}
        className="block select-none cursor-pointer"
        role="img"
        aria-label={`${dayLabel(d, today)}: ${lanes.map((k) => `${DATA_KINDS[k].label} ${model.totals[k]}`).join(', ')}`}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && !drag.current?.moved) setHoverKey(hitTest(e, d, 10));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setHoverKey(null);
        }}
        onClick={(e) => {
          if (dragged.current) return;
          const k = hitTest(e, d, 22);
          setPickKey((prev) => (k === null || prev === k ? null : k));
        }}
      >
        {/* Today is marked by its name in green and the now line (owner, Dec 18 2026: no shading). */}
        {/* Day name, at the midnight line where this day starts; shorter as the day narrows. */}
        {panelW >= 34 && (
          <text
            x={4}
            y={HEAD_H - 4}
            fontSize="10"
            fontWeight="700"
            className={
              d === today
                ? 'fill-emerald-700 dark:fill-emerald-400'
                : d === visible
                  ? 'fill-stone-900 dark:fill-white'
                  : 'fill-stone-500 dark:fill-stone-400'
            }
          >
            {panelW >= 150 ? dayLabel(d, today) : d === today ? 'Today' : formatChartDay(d)}
          </text>
        )}
        {hourMarks.map((h) =>
          h === 0 ? null : (
            <line key={h} x1={x(h * 60)} y1={TOP} x2={x(h * 60)} y2={laneBottom} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-800" />
          )
        )}
        {hourMarks.map((h) => (
          <text
            key={h}
            x={h === 0 ? 3 : x(h * 60)}
            y={H - 4}
            fontSize="10"
            textAnchor={h === 0 ? 'start' : 'middle'}
            className="fill-stone-500 dark:fill-stone-400 font-mono"
          >
            {`${h}:00`}
          </text>
        ))}
        {lanes.map((k, li) => (
          <line
            key={k}
            opacity={faded(k)}
            x1={first ? TRACK_H / 2 : 0}
            y1={laneY(li)}
            x2={last ? panelW - TRACK_H / 2 : panelW}
            y2={laneY(li)}
            strokeWidth={TRACK_H}
            strokeLinecap={first || last ? 'round' : 'butt'}
            className="stroke-stone-100 dark:stroke-stone-800"
          />
        ))}
        {/* Midnight: where this day joins the day before. Marks near it are drawn over it. */}
        {!first && <line x1={0.75} y1={2} x2={0.75} y2={laneBottom} strokeWidth="1.5" className="pointer-events-none stroke-stone-400 dark:stroke-stone-500" />}
      </svg>
      {/* Marks sit on a layer above every day's background and may spill over midnight, so the days
          read as one strip (owner, Dec 19 2026). Taps go to the background layer below. */}
      <svg
        width={panelW}
        height={H}
        viewBox={`0 0 ${panelW} ${H}`}
        overflow="visible"
        className="absolute inset-0 z-[1] overflow-visible pointer-events-none"
        aria-hidden="true"
      >
        {lanes.map((k, li) => (
          <g key={k} opacity={faded(k)}>
            {k === 'milk' &&
              data.feeds.map((f, n) => {
                  // Owner (Dec 19 2026): a feed with a duration stretches over it; its area shows the amount.
                  const mark = feedMark(
                    x(f.min),
                    x(Math.min(DAY_MIN, f.min + Math.max(0, f.durationMin))),
                    feedDots.size(f.ml / maxMl)
                  );
                  const fr = feedDots.radius(f.ml / maxMl, n);
                  shapes.set(
                    `${d}|milk:${f.id}`,
                    mark.kind === 'pill' ? { kind: 'bar', x: mark.x, w: mark.width, h: mark.height, rx: mark.height / 2 } : { kind: 'dot', cx: mark.cx, r: fr }
                  );
                  return mark.kind === 'pill' ? (
                    <rect
                      key={f.id}
                      data-tip-key={`${d}|milk:${f.id}`}
                      x={mark.x}
                      y={laneY(li) - mark.height / 2}
                      width={mark.width}
                      height={mark.height}
                      rx={mark.height / 2}
                      fill={DATA_KINDS.milk.chart}
                    />
                  ) : (
                    <circle key={f.id} data-tip-key={`${d}|milk:${f.id}`} cx={mark.cx} cy={laneY(li)} r={fr} fill={DATA_KINDS.milk.chart} />
                  );
              })}
            {k === 'meal' &&
              data.dayMeals.map((m, n) => (
                shapes.set(`${d}|meal:${m.id}`, { kind: 'dot', cx: x(m.min), r: mealDots.radius(0.6, n) + (m.firstTime ? 1 : 0) }),
                <circle
                  key={m.id}
                  data-tip-key={`${d}|meal:${m.id}`}
                  cx={x(m.min)}
                  cy={laneY(li)}
                  r={mealDots.radius(0.6, n)}
                  fill={DATA_KINDS.meal.chart}
                  stroke={m.firstTime ? DATA_KINDS.meal.chart : 'none'}
                  strokeWidth={m.firstTime ? 2 : 0}
                  strokeOpacity="0.35"
                />
              ))}
            {k === 'diaper' &&
              // Diaper dots keep their load size even when changes sit close together (they may
              // overlap, never shrink to look alike); bigger loads are drawn first so smaller stay on top.
              [...data.diapers].sort((a, b) => b.load - a.load).map((m) => (
                shapes.set(`${d}|diaper:${m.id}`, { kind: 'dot', cx: x(m.min), r: diaperDots.size(diaperShare(m.load)) + 0.75 }),
                <circle
                  key={m.id}
                  data-tip-key={`${d}|diaper:${m.id}`}
                  cx={x(m.min)}
                  cy={laneY(li)}
                  r={diaperDots.size(diaperShare(m.load))}
                  fill={diaperFill(m)}
                  stroke={m.stoolWarning ? STOOL_WARNING_RING : WET}
                  strokeWidth="1.5"
                />
              ))}
            {k === 'medicine' &&
              data.doses.map((m, n) => (
                shapes.set(`${d}|medicine:${m.id}`, { kind: 'dot', cx: x(m.min), r: doseDots.radius(0.5, n) }),
                <circle key={m.id} data-tip-key={`${d}|medicine:${m.id}`} cx={x(m.min)} cy={laneY(li)} r={doseDots.radius(0.5, n)} fill={DATA_KINDS.medicine.chart} />
              ))}
            {k === 'sleep' &&
              data.sleeps.map((s) => (
                shapes.set(`${d}|sleep:${s.id}`, { kind: 'bar', x: x(s.fromMin), w: Math.max(2, x(s.toMin) - x(s.fromMin)), h: TRACK_H * 2, rx: 3 }),
                <rect
                  key={s.id}
                  data-tip-key={`${d}|sleep:${s.id}`}
                  x={x(s.fromMin)}
                  y={laneY(li) - TRACK_H}
                  width={Math.max(2, x(s.toMin) - x(s.fromMin))}
                  height={TRACK_H * 2}
                  rx="3"
                  fill={DATA_KINDS.sleep.chart}
                  opacity={s.running ? 0.55 : 1}
                />
              ))}
            {(k === 'bath' || k === 'activity') &&
              (k === 'bath' ? data.baths : data.acts).map((s) => (
                shapes.set(`${d}|${k}:${s.id}`, { kind: 'bar', x: x(s.fromMin), w: Math.max(3, x(s.toMin) - x(s.fromMin)), h: TRACK_H * 2, rx: 3 }),
                <rect
                  key={s.id}
                  data-tip-key={`${d}|${k}:${s.id}`}
                  x={x(s.fromMin)}
                  y={laneY(li) - TRACK_H}
                  width={Math.max(3, x(s.toMin) - x(s.fromMin))}
                  height={TRACK_H * 2}
                  rx="3"
                  fill={DATA_KINDS[k].chart}
                  opacity={s.running ? 0.55 : 1}
                />
              ))}
          </g>
        ))}
        {/* Now line: red, with a dot on top and "Now" in the day name row (owner, Dec 18 2026). */}
        {nowMin !== null && (
          <g className="pointer-events-none">
            <line x1={x(nowMin)} y1={TOP - 2} x2={x(nowMin)} y2={laneBottom} strokeWidth="1.5" className="stroke-red-500 dark:stroke-red-400" />
            <circle cx={x(nowMin)} cy={TOP - 2} r={2.5} className="fill-red-500 dark:fill-red-400" />
            {/* Kept clear of the day name at the left edge. */}
            {x(nowMin) >= (panelW >= 150 ? 56 : 50) && (
              <text
                x={Math.min(x(nowMin), panelW - 12)}
                y={HEAD_H - 4}
                fontSize="9"
                fontWeight="700"
                textAnchor="middle"
                className="fill-red-600 dark:fill-red-400 font-mono"
              >
                Now
              </text>
            )}
          </g>
        )}
        {/* Ring around the item whose tooltip is showing. */}
        {active &&
          (() => {
            const li = lanes.indexOf(active.lane);
            if (li < 0) return null;
            const cy = laneY(li);
            const shape = shapes.get(active.key);
            if (!shape) return null;
            const GAP = 2.5;
            return shape.kind === 'bar' ? (
              <rect
                x={shape.x - GAP}
                y={cy - shape.h / 2 - GAP}
                width={shape.w + GAP * 2}
                height={shape.h + GAP * 2}
                rx={shape.rx + GAP}
                fill="none"
                strokeWidth="1.5"
                className="pointer-events-none stroke-stone-900 dark:stroke-white"
              />
            ) : (
              <circle cx={shape.cx} cy={cy} r={shape.r + GAP} fill="none" strokeWidth="1.5" className="pointer-events-none stroke-stone-900 dark:stroke-white" />
            );
          })()}
      </svg>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3 min-w-0" data-no-swipe-back>
      {!shared && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDate(shiftYmd(visible, -1))}
            disabled={visibleIdx <= 0}
            aria-label="Previous day"
            className={tinyBtn}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-sm font-bold text-stone-900 dark:text-white">{dayLabel(visible, today)}</div>
          <button
            type="button"
            onClick={() => setDate(shiftYmd(visible, 1))}
            disabled={visible >= today}
            aria-label="Next day"
            className={tinyBtn}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tap a kind to bring its lane forward; tap again to show all. Totals are for the day in view. */}
      <div className="flex flex-wrap gap-1.5">
        {lanes.map((k) => {
          const style = DATA_KINDS[k];
          const Icon = style.icon;
          const on = focus === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setFocus(on ? null : k)}
              className={`shrink-0 min-h-9 px-2.5 rounded-full text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                on ? style.solid : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{style.label}</span>
              <span className="font-mono tabular-nums opacity-80">{totals[k]}</span>
            </button>
          );
        })}
      </div>

      <ChartTipFrame
        activeKey={activeItem ? activeItem.key : null}
        placement="above"
        onDismiss={() => {
          setPickKey(null);
          setHoverKey(null);
        }}
        tip={activeItem ? <ChartTipBody title={activeItem.title} rows={activeItem.rows} /> : null}
        action={
          rhythmEdit && activeItem?.target && isEditableTarget(activeItem.target)
            ? {
                label: 'Edit',
                ariaLabel: `Edit ${activeItem.title}`,
                onClick: () => rhythmEdit.edit([activeItem.target!]),
              }
            : null
        }
      >
        <div ref={ref} className="w-full min-w-0 flex">
          {/* Lane names stay still while the days scroll. */}
          <svg width={LABEL_W} height={H} viewBox={`0 0 ${LABEL_W} ${H}`} className="block shrink-0" aria-hidden="true">
            {lanes.map((k, li) => (
              <text key={k} x="0" y={laneY(li) + 3.5} fontSize="10" fontWeight="700" opacity={faded(k)} className="fill-stone-600 dark:fill-stone-300">
                {DATA_KINDS[k].label}
              </text>
            ))}
          </svg>
          <div
            ref={stripRef}
            onScroll={handleScroll}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={() => {
              targetRef.current = null;
            }}
            onTouchStart={() => {
              targetRef.current = null;
            }}
            role="group"
            aria-label="Day timeline. Scroll sideways for other days."
            className="relative isolate flex overflow-x-auto overscroll-x-contain scrollbar-none select-none"
            style={{ width: viewW }}
          >
            {dates.map(renderDay)}
          </div>
        </div>
      </ChartTipFrame>

      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
        <span>Milk dot size = volume</span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full" style={{ background: WET }} />
          Wet
        </span>
        <span>Diaper dot size = load</span>
        {dayStools.map(([word, { colour, warning }]) => (
          <span key={word} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full border" style={{ background: colour, borderColor: warning ? STOOL_WARNING_RING : WET }} />
            {word} stool
          </span>
        ))}
        {anyStoolNoColour && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full border" style={{ background: APP_CONFIG.diaper.stoolUnknownChartColour, borderColor: WET }} />
            Stool, colour not logged
          </span>
        )}
        {visible === today && <span>Red line = now</span>}
        <span>Scroll sideways for other days, pinch to zoom</span>
        <span>{rhythmEdit ? 'Tap a dot or bar for details and Edit' : 'Tap a dot or bar for details'}</span>
      </div>
      {empty && <p className="text-xs text-stone-500 dark:text-stone-400">Nothing logged on this day.</p>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7 / 30 day bars (sleep hours, meals, medicine doses)
// ---------------------------------------------------------------------------

export interface DayValue {
  date: string;
  /** Stacked parts, bottom first. */
  parts: number[];
  /** Caregiver of each record counted that day, for the "Logged by" line of the tip. */
  by?: Array<string | null | undefined>;
}

/** Day ranges for the 7 / 14 / 30 day bars, styled like the Milk / Diapers / Gaps span pills. */
const RANGE_DAYS = [7, 14, 30];

/**
 * One time window for every Rhythms tab (owner, Dec 2026: tabs should look and behave the same).
 * The Rhythms card provides it; outside the card each chart keeps its own 7D / 14D / 30D pills.
 */
export const RhythmRangeContext = React.createContext<{
  days: number;
  setDays: (d: number) => void;
  /** Day chosen with the Rhythms date selector (YYYY-MM-DD): the Day tab shows it, the charts end on it. */
  date?: string;
  setDate?: (d: string) => void;
  /** Earliest day the Day timeline scrolls back to (the birth date). */
  min?: string | null;
  /**
   * Sideways pinch zoom of the chart showing (owner, Dec 18 2026): 1 = as the span pill sets it,
   * 2 = twice as wide. The card resets it when a span pill is tapped.
   */
  zoom?: number;
  setZoom?: (z: number) => void;
} | null>(null);

/** The Rhythms card's pinch zoom for the chart showing, or null outside the card. */
export function useRhythmZoom(): [number, (z: number) => void] | null {
  const shared = React.useContext(RhythmRangeContext);
  return shared?.setZoom ? [shared.zoom ?? 1, shared.setZoom] : null;
}

/** Days, weeks or months in one width after a pinch, and how a pinch factor changes the zoom. */
export function zoomedInView(base: number, zoom: number, min: number, max: number) {
  const clamp = (v: number) => Math.min(Math.max(min, max), Math.max(min, v));
  const exact = clamp(base / Math.max(0.0001, zoom));
  return {
    exact,
    /** Zoom after a pinch by `factor`, kept inside the limits. */
    zoomFor: (factor: number) => base / clamp(exact / factor),
  };
}

/** The Rhythms card's chosen day, or null outside the card. */
export function useRhythmDate(): [string, (d: string) => void] | null {
  const shared = React.useContext(RhythmRangeContext);
  return shared?.date && shared.setDate ? [shared.date, shared.setDate] : null;
}

/** Last day the 7 / 14 / 30 day charts show: the Rhythms card's chosen day, else today. */
function useRhythmEnd(): string {
  return useRhythmDate()?.[0] ?? ymd(new Date());
}

export function useRhythmDays(): [number, (d: number) => void, boolean] {
  const shared = React.useContext(RhythmRangeContext);
  const [own, setOwn] = useState(7);
  return shared ? [shared.days, shared.setDays, true] : [own, setOwn, false];
}

export const RangeToggle: React.FC<{ days: number; onChange: (d: number) => void }> = ({ days, onChange }) => (
  <div
    role="group"
    aria-label="Time window"
    className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70"
  >
    {RANGE_DAYS.map((d) => (
      <button
        key={d}
        type="button"
        aria-pressed={days === d}
        onClick={() => onChange(d)}
        className={`px-1.5 py-1 text-[0.625rem] font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          days === d
            ? 'bg-white dark:bg-stone-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
            : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
        }`}
      >
        {d}D
      </button>
    ))}
  </div>
);

export interface LegendItem {
  label: string;
  colour: string;
  opacity?: number;
}

/**
 * Same frame as the Milk, Diapers and Gaps tabs of the Rhythms card: range pills on top, a
 * "7-Day ..." title with a summary, the chart, then the legend under a thin line.
 */
export const TrendLayout: React.FC<{
  days: number;
  onDaysChange: (d: number) => void;
  /** True when the Rhythms card shows the shared time window above the tabs' content. */
  sharedRange?: boolean;
  /** Last day shown; named in the title when it is not today. */
  endDate?: string;
  title: string;
  summary?: string;
  legend: LegendItem[];
  note?: string;
  children: React.ReactNode;
}> = ({ days, onDaysChange, sharedRange, endDate, title, summary, legend, note, children }) => (
  <div className="flex flex-col gap-3 min-w-0">
    {!sharedRange && (
      <div className="flex flex-wrap items-center gap-1.5">
        <RangeToggle days={days} onChange={onDaysChange} />
      </div>
    )}
    <div className="space-y-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-xs font-bold text-stone-700 dark:text-stone-200">{`${days}-day ${title.toLowerCase()}${endDate && endDate !== ymd(new Date()) ? ` to ${formatDateWords(endDate)}` : ''}`}</span>
        {summary && <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 truncate">· {summary}</span>}
      </div>
      {children}
      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.625rem] text-stone-500 dark:text-stone-400">
        {legend.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1 min-w-0">
            <span className="w-2 h-2 rounded-xs shrink-0" style={{ background: l.colour, opacity: l.opacity ?? 1 }} />
            <span className="truncate">{l.label}</span>
          </span>
        ))}
      </div>
      {note && <p className="text-[0.625rem] text-stone-500 dark:text-stone-400">{note}</p>}
    </div>
  </div>
);

/** Tip button for a day column: "Edit" for one record, "Edit a record (n)" when it holds several. */
export function editAction(
  api: ReturnType<typeof useRhythmEdit>,
  targets: RhythmEditTarget[],
  pickTitle?: string
): { label: string; ariaLabel: string; onClick: () => void } | null {
  const list = targets.filter(isEditableTarget);
  if (!api || list.length === 0) return null;
  return {
    label: list.length === 1 ? 'Edit' : `Edit (${list.length})`,
    ariaLabel: list.length === 1 ? 'Edit this record' : `Choose one of ${list.length} records to edit`,
    onClick: () => api.edit(list, pickTitle),
  };
}

export const DailyBars: React.FC<{
  values: DayValue[];
  colours: Array<{ fill: string; opacity: number }>;
  format: (total: number) => string;
  ariaLabel: string;
  /** Names of the stacked parts (bottom first), listed in the tooltip. */
  partLabels?: string[];
  /** How a part is written in the tooltip; defaults to `format`. */
  formatPart?: (part: number) => string;
  /**
   * Rhythms card (owner, Dec 18 2026): `values` hold every day and scroll sideways as one strip,
   * `days` of them in view, the right edge on `end`. Without it the bars fit the width.
   */
  strip?: { days: number; end: string; setEnd: (d: string) => void; zoom?: number; setZoom?: (z: number) => void };
  /** Records counted on a day, offered by the tip's Edit button (Rhythms card only). */
  editTargets?: (date: string) => RhythmEditTarget[];
  /** Picker title when a day holds several records, for example "Which sleep to edit?". */
  editPickTitle?: string;
}> = ({ values, colours, format, ariaLabel, partLabels, formatPart = format, strip, editTargets, editPickTitle }) => {
  const rhythmEdit = useRhythmEdit();
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  // Hover (mouse) or tap (touch) a day for a floating tooltip; tap again or outside to close.
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [pickDate, setPickDate] = useState<string | null>(null);
  const activeDate = hoverDate ?? pickDate;
  const activeIndex = activeDate ? values.findIndex((v) => v.date === activeDate) : -1;
  const activeValue = activeIndex >= 0 ? values[activeIndex] : null;
  const H = 150;
  const TOP = 14;
  const BOTTOM = 20;
  const totals = values.map((v) => v.parts.reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  const plotH = H - TOP - BOTTOM;
  // Pinch zoom (owner, Dec 18 2026): at least 3 days and at most every day in one width.
  const zoomed = zoomedInView(strip ? Math.max(1, strip.days) : values.length, strip?.zoom ?? 1, 3, values.length);
  const inViewExact = strip ? zoomed.exact : values.length;
  const inView = Math.max(1, Math.round(inViewExact));
  const keys = useMemo(() => values.map((v) => v.date), [values]);
  const endIdx = strip ? Math.max(0, keys.indexOf(strip.end) >= 0 ? keys.indexOf(strip.end) : keys.length - 1) : values.length - 1;
  // Average of the logged days in view (in the strip: the `days` ending on the chosen day).
  const windowTotals = totals.slice(Math.max(0, endIdx - inView + 1), endIdx + 1);
  const logged = windowTotals.filter((t) => t > 0);
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  // Room for the axis labels (about 5.6 px per monospace character at 9 px).
  const axisChars = Math.max(format(max).length, strip && avg !== null ? format(avg).length : 0);
  const LEFT = Math.max(30, Math.ceil(axisChars * 5.6) + 8);
  const slot = (W - LEFT) / inViewExact;
  const barW = Math.max(2, Math.min(22, slot * 0.62));
  const y = (v: number) => TOP + plotH - (v / max) * plotH;
  const labelEvery = inView > 10 ? 7 : 1;
  const todayYmd = ymd(new Date());
  const scroller = useTrendStrip({
    keys,
    colW: slot,
    end: strip?.end ?? keys[keys.length - 1] ?? '',
    setEnd: strip?.setEnd ?? (() => {}),
    smoothJumpMax: APP_CONFIG.charts.trendStrip.smoothJumpMaxDays,
    enabled: Boolean(strip),
  });
  usePinchZoom(scroller.ref, (f) => strip?.setZoom?.(zoomed.zoomFor(f)), Boolean(strip?.setZoom));
  // Strip: bars start at 0 in their own scrolling svg; the axis stays still on the left.
  const X0 = strip ? 0 : LEFT;
  const plotW = strip ? slot * values.length : W;
  const bars = (
    <>
      <line x1={X0} y1={y(0)} x2={plotW} y2={y(0)} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-700" />
      {avg !== null && (
        <>
          <line x1={X0} y1={y(avg)} x2={plotW} y2={y(avg)} strokeWidth="1" strokeDasharray="4 3" className="stroke-stone-400 dark:stroke-stone-500" />
          {!strip && (
            <text x={W} y={y(avg) - 3} fontSize="9" textAnchor="end" className="fill-stone-600 dark:fill-stone-300 font-mono">
              {`average ${format(avg)}`}
            </text>
          )}
        </>
      )}
      {values.map((v, i) => {
        const cx = X0 + slot * i + slot / 2;
        let base = 0;
        const active = activeDate === v.date;
        return (
          <g
            key={v.date}
            data-tip-key={v.date}
            className="cursor-pointer"
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse' && !scroller.dragged.current) setHoverDate(v.date);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setHoverDate(null);
            }}
            onClick={() => {
              if (scroller.dragged.current) return;
              setPickDate((d) => (d === v.date ? null : v.date));
            }}
          >
            {/* The whole day column is the tap target, not only the bar. Today is tinted green. */}
            <rect
              x={X0 + slot * i + 1}
              y={TOP - 4}
              width={Math.max(0, slot - 2)}
              height={plotH + 8}
              rx="4"
              className={
                active
                  ? 'fill-stone-100 dark:fill-stone-800'
                  : v.date === todayYmd
                    ? 'fill-emerald-500/10 dark:fill-emerald-400/12'
                    : 'fill-transparent'
              }
            />
            {v.parts.map((part, n) => {
              if (part <= 0) return null;
              const top = y(base + part);
              const h = y(base) - top;
              base += part;
              return <rect key={n} x={cx - barW / 2} y={top} width={barW} height={Math.max(1, h)} rx="2" fill={colours[n].fill} opacity={colours[n].opacity} />;
            })}
            {v.date === todayYmd ? (
              <text x={cx} y={H - 5} fontSize="9" fontWeight="700" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-400 font-mono">
                Today
              </text>
            ) : (
              (values.length - 1 - i) % labelEvery === 0 && (
                <text x={cx} y={H - 5} fontSize="9" textAnchor="middle" className="fill-stone-500 dark:fill-stone-400 font-mono">
                  {inView > 10 ? formatChartDay(v.date) : new Date(`${v.date}T12:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })}
                </text>
              )
            )}
          </g>
        );
      })}
    </>
  );
  // In the strip the average is named on the still axis, so scrolling never cuts it off.
  const avgOnAxis = strip && avg !== null && Math.abs(y(avg) - y(max)) >= 10 && Math.abs(y(avg) - y(0)) >= 10;
  const axis = (
    <>
      {avgOnAxis && (
        <text x={LEFT - 4} y={y(avg!) + 3} fontSize="9" fontWeight="700" textAnchor="end" className="fill-stone-600 dark:fill-stone-300 font-mono">
          {format(avg!)}
        </text>
      )}
      <text x={LEFT - 4} y={y(max) + 3} fontSize="9" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
        {format(max)}
      </text>
      <text x={LEFT - 4} y={y(0) + 3} fontSize="9" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
        0
      </text>
    </>
  );
  return (
    <ChartTipFrame
      activeKey={activeValue ? activeValue.date : null}
      onDismiss={() => {
        setPickDate(null);
        setHoverDate(null);
      }}
      action={editAction(rhythmEdit, activeValue && editTargets ? editTargets(activeValue.date) : [], editPickTitle)}
      tip={
        activeValue ? (
          <ChartTipBody
            title={formatDateWords(activeValue.date, { weekday: true })}
            rows={[
              { label: 'Total', value: formatPart(totals[activeIndex]) },
              ...(partLabels
                ? activeValue.parts.flatMap((part, n) =>
                    part > 0
                      ? [{ label: partLabels[n] ?? '', value: formatPart(part), colour: colours[n]?.fill, opacity: colours[n]?.opacity }]
                      : []
                  )
                : []),
              ...(() => {
                const by = activeValue.by ? loggedByText(activeValue.by) : null;
                return by ? [{ label: by }] : [];
              })(),
            ]}
          />
        ) : null
      }
    >
    <div ref={ref} className="w-full min-w-0">
      {strip ? (
        <div className="flex">
          <svg width={LEFT} height={H} viewBox={`0 0 ${LEFT} ${H}`} className="block shrink-0 select-none" aria-hidden="true">
            {axis}
          </svg>
          <div
            ref={scroller.ref}
            {...scroller.handlers}
            role="group"
            aria-label={`${ariaLabel}. Scroll sideways for other days.`}
            className="relative overflow-x-auto overscroll-x-contain scrollbar-none select-none"
            style={{ width: Math.max(0, W - LEFT) }}
          >
            <svg width={plotW} height={H} viewBox={`0 0 ${plotW} ${H}`} className="block select-none" role="img" aria-label={ariaLabel}>
              {bars}
            </svg>
          </div>
        </div>
      ) : (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block select-none" role="img" aria-label={ariaLabel}>
          {axis}
          {bars}
        </svg>
      )}
    </div>
    </ChartTipFrame>
  );
};

/**
 * Days of a Rhythms trend strip: from the birth date (or the first logged day) to today. Null
 * outside the Rhythms card, where the charts keep their fixed window.
 */
function useStripSetup(firstLogged: string | null, days: number) {
  const ctx = React.useContext(RhythmRangeContext);
  const shared = useRhythmDate();
  const today = ymd(new Date());
  const cfg = APP_CONFIG.charts.trendStrip;
  const first = ctx?.min ?? firstLogged ?? today;
  const atLeast = shiftYmd(today, -(Math.max(days, cfg.minDays) - 1));
  const keys = useMemo(
    () => stripDays(first < atLeast ? first : atLeast, today, cfg.maxDays),
    [first, atLeast, today, cfg.maxDays]
  );
  const zoom = useRhythmZoom();
  if (!shared) return null;
  return { keys, strip: { days, end: shared[0], setEnd: shared[1], zoom: zoom?.[0], setZoom: zoom?.[1] } };
}

export const lastDays = (n: number, end: string = ymd(new Date())): string[] =>
  Array.from({ length: n }, (_, i) => shiftYmd(end, i - (n - 1)));

const avgOfLogged = (values: DayValue[]): number | null => {
  const totals = values.map((v) => v.parts.reduce((a, b) => a + b, 0)).filter((t) => t > 0);
  return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
};
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);
/** Earliest YYYY-MM-DD among these, or null. */
const firstDate = (list: Array<string | null | undefined>): string | null => {
  let first: string | null = null;
  for (const d of list) if (d && /^\d{4}-\d{2}-\d{2}/.test(d) && (!first || d.slice(0, 10) < first)) first = d.slice(0, 10);
  return first;
};

export const SleepTrend: React.FC<{ sleep: SleepRecord[] }> = ({ sleep }) => {
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const spans = useMemo(() => getSleepSpans(sleep), [sleep]);
  const valueFor = useMemo(
    () =>
      (date: string): DayValue => {
        const start = new Date(`${date}T00:00`).getTime();
        const stop = start + DAY_MS;
        let nap = 0;
        let night = 0;
        const by: Array<string | null> = [];
        for (const { record, span } of spans) {
          const overlap = Math.min(span.end, stop) - Math.max(span.start, start);
          if (overlap <= 0) continue;
          by.push(record.name);
          if (record.sleep_type === 'night') night += overlap / 3_600_000;
          else nap += overlap / 3_600_000;
        }
        return { date, parts: [night, nap], by };
      },
    [spans]
  );
  const values = useMemo<DayValue[]>(() => lastDays(days, end).map(valueFor), [valueFor, days, end]);
  const firstLogged = useMemo(() => firstDate(sleep.map((r) => r.date)), [sleep]);
  const setup = useStripSetup(firstLogged, days);
  const stripValues = useMemo(() => setup?.keys.map(valueFor) ?? null, [setup?.keys, valueFor]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const avg = avgOfLogged(values);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => {
      const start = new Date(`${date}T00:00`).getTime();
      const stop = start + DAY_MS;
      return spans
        .filter(({ span }) => Math.min(span.end, stop) - Math.max(span.start, start) > 0)
        .map(({ record }) => ({ kind: 'sleep', record }));
    },
    [spans]
  );
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Sleep"
      summary={`Average ${avg !== null ? `${oneDecimal(avg)} h` : '—'}`}
      legend={[
        { label: 'Night', colour: DATA_KINDS.sleep.chart },
        { label: 'Nap', colour: DATA_KINDS.sleep.chart, opacity: 0.45 },
      ]}
      note="Hours asleep per calendar day. A night sleep is split at midnight."
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.sleep.chart, opacity: 1 },
            { fill: DATA_KINDS.sleep.chart, opacity: 0.45 },
          ]}
          format={(h) => `${oneDecimal(h)} h`}
          formatPart={(h) => formatSleepMinutes(h * 60)}
          partLabels={['Night', 'Nap']}
          ariaLabel={`Sleep hours per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which sleep to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No sleep logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

export const MealsTrend: React.FC<{ meals: MealRecord[] }> = ({ meals }) => {
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const dates = useMemo(() => lastDays(days, end), [days, end]);
  const valueFor = useMemo(() => {
    const byDate = new Map<string, MealRecord[]>();
    for (const m of meals) if (m.date) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
    return (date: string): DayValue => {
      const day = byDate.get(date) ?? [];
      const first = day.filter((m) => m.first_time).length;
      return { date, parts: [day.length - first, first], by: day.map((m) => m.name) };
    };
  }, [meals]);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => meals.filter((m) => m.date === date).map((record) => ({ kind: 'meal', record })),
    [meals]
  );
  const values = useMemo<DayValue[]>(() => dates.map(valueFor), [valueFor, dates]);
  const firstLogged = useMemo(() => firstDate(meals.map((m) => m.date)), [meals]);
  const setup = useStripSetup(firstLogged, days);
  const stripValues = useMemo(() => setup?.keys.map(valueFor) ?? null, [setup?.keys, valueFor]);
  const newFoods = values.reduce((a, v) => a + v.parts[1], 0);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const avg = avgOfLogged(values);
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Meals"
      summary={`Average ${avg !== null ? oneDecimal(avg) : '—'} a day`}
      legend={[
        { label: 'Meal', colour: DATA_KINDS.meal.chart, opacity: 0.45 },
        { label: 'New food', colour: DATA_KINDS.meal.chart },
      ]}
      note={`Meals per day. ${newFoods} new ${newFoods === 1 ? 'food' : 'foods'} tried in these ${days} days.`}
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.meal.chart, opacity: 0.45 },
            { fill: DATA_KINDS.meal.chart, opacity: 1 },
          ]}
          format={oneDecimal}
          partLabels={['Meals', 'New foods']}
          ariaLabel={`Meals per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which meal to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No meals logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

/** Medicine doses per day; the most given medicine is the solid part of each bar. */
export const MedicineTrend: React.FC<{ medicine: HealthRecord[] }> = ({ medicine }) => {
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const dates = useMemo(() => lastDays(days, end), [days, end]);
  const doses = useMemo(() => medicine.filter((h) => isMedicineDose(h) && h.date), [medicine]);
  const { values, perMedicine, topKey } = useMemo(() => {
    const inRange = doses.filter((h) => h.date! >= dates[0] && h.date! <= dates[dates.length - 1]);
    const counts = new Map<string, { name: string; count: number }>();
    for (const h of inRange) {
      const name = (h.medicine ?? '').trim();
      const key = name.toLowerCase();
      const c = counts.get(key) ?? { name, count: 0 };
      c.count += 1;
      counts.set(key, c);
    }
    const ranked = Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count);
    const topKey = ranked[0]?.[0] ?? null;
    const vals: DayValue[] = dates.map((date) => {
      const day = inRange.filter((h) => h.date === date);
      const top = day.filter((h) => (h.medicine ?? '').trim().toLowerCase() === topKey).length;
      return { date, parts: [top, day.length - top], by: day.map((h) => h.name) };
    });
    return { values: vals, perMedicine: ranked.map(([, v]) => v), topKey };
  }, [doses, dates]);
  const firstLogged = useMemo(() => firstDate(doses.map((h) => h.date)), [doses]);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => doses.filter((h) => h.date === date).map((record) => ({ kind: 'medicine', record })),
    [doses]
  );
  const setup = useStripSetup(firstLogged, days);
  // The strip splits every day by the medicine given most in the days in view.
  const stripValues = useMemo(() => {
    if (!setup) return null;
    const byDate = new Map<string, HealthRecord[]>();
    for (const h of doses) byDate.set(h.date!, [...(byDate.get(h.date!) ?? []), h]);
    return setup.keys.map((date): DayValue => {
      const day = byDate.get(date) ?? [];
      const top = day.filter((h) => (h.medicine ?? '').trim().toLowerCase() === topKey).length;
      return { date, parts: [top, day.length - top], by: day.map((h) => h.name) };
    });
  }, [setup?.keys, doses, topKey]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const total = perMedicine.reduce((a, m) => a + m.count, 0);
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Medicine"
      summary={`${total} ${total === 1 ? 'dose' : 'doses'}`}
      legend={
        perMedicine.length > 1
          ? [
              { label: perMedicine[0].name, colour: DATA_KINDS.medicine.chart },
              { label: 'Other medicines', colour: DATA_KINDS.medicine.chart, opacity: 0.45 },
            ]
          : [{ label: perMedicine[0]?.name || 'Dose', colour: DATA_KINDS.medicine.chart }]
      }
      note={
        perMedicine.length > 0
          ? `Doses per day: ${perMedicine.map((m) => `${m.name} ${m.count}`).join(', ')}.`
          : 'Doses per day.'
      }
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.medicine.chart, opacity: 1 },
            { fill: DATA_KINDS.medicine.chart, opacity: 0.45 },
          ]}
          format={oneDecimal}
          partLabels={perMedicine.length > 1 ? [perMedicine[0].name, 'Other medicines'] : [perMedicine[0]?.name || 'Doses', '']}
          ariaLabel={`Medicine doses per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which dose to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No medicine doses logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

/**
 * Date selector for the Rhythms card (owner, Dec 2026): previous / next day arrows, a calendar to
 * jump to any day and a Today button. The Day tab shows the chosen day; the other tabs end on it.
 */
export const RhythmDatePicker: React.FC<{
  date: string;
  today: string;
  /** Earliest day that can be picked (for example the birth date). */
  min?: string | null;
  onChange: (date: string) => void;
}> = ({ date, today, min, onChange }) => {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const go = (next: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
    let d = next > today ? today : next;
    if (min && d < min) d = min;
    onChange(d);
  };
  const stepBtn =
    'w-9 h-9 flex items-center justify-center rounded-md text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 hover:text-stone-900 dark:hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer touch-manipulation';
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 p-0.5">
        <button type="button" onClick={() => go(shiftYmd(date, -1))} disabled={Boolean(min && date <= min)} aria-label="Previous day" className={stepBtn}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        <label
          onClick={() => {
            const el = inputRef.current;
            if (el && typeof el.showPicker === 'function') {
              try {
                el.showPicker();
              } catch {
                // The native date input opens on tap anyway.
              }
            }
          }}
          className="relative inline-flex items-center gap-1 px-2 h-9 rounded-md text-xs font-mono tabular-nums font-semibold text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-700 transition-colors cursor-pointer select-none whitespace-nowrap"
        >
          <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{date === today ? 'Today' : date === shiftYmd(today, -1) ? 'Yesterday' : formatDateWords(date)}</span>
          <input
            ref={inputRef}
            type="date"
            value={date}
            min={min ?? undefined}
            max={today}
            onChange={(e) => go(e.target.value)}
            aria-label="Choose the day the Rhythms charts show"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
        <button type="button" onClick={() => go(shiftYmd(date, 1))} disabled={date >= today} aria-label="Next day" className={stepBtn}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      {date !== today && (
        <button
          type="button"
          onClick={() => onChange(today)}
          className="px-2.5 h-9 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer touch-manipulation"
        >
          Today
        </button>
      )}
    </div>
  );
};
