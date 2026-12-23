import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useHistoryNeed } from '../../../../hooks/useHistoryNeed';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../../lib/activityTimerStore';
import { activityKindOf, activitySpan, activityTitle } from '../../../../utils/activitySummary';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { useElementWidth } from '../../../../hooks/useElementWidth';
import { feedMark, timelineDotScale } from '../../../../utils/timelineScale';
import { useTouchInspect } from '../../../../hooks/useTouchInspect';
import { useItemCache } from '../../../../hooks/useItemCache';
import { usePinchZoom } from '../../../../hooks/useTrendStrip';
import { formatSleepMinutes, getSleepSpans } from '../../../../utils/sleepSummary';
import {
  formatDiaperLoadText,
  formatStoolWord,
  getRoutineRecordDate,
  isStoolWarning,
  normalizeFeedingMethod,
  parseDiaperLoadCount,
  parseStoolValue,
} from '../../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../../appConfig';
import type { RunningSleep } from '../../../../lib/sleepTimerStore';
import { formatChartDay } from '../../../../utils/formatDate';
import { ChartTipBody, ChartTipFrame } from '../../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit, type RhythmEditTarget } from '../../../charts/RhythmEdit';
import { roundMl } from '../../../../utils/mlAmount';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import { RhythmRangeContext, useRhythmDate, useRhythmZoom } from './rhythmRange';
import {
  DAY_MIN,
  DAY_MS,
  type LaneKind,
  STOOL_WARNING_RING,
  clockMin,
  dayLabel,
  isDiaper,
  isFeed,
  isMedicineDose,
  pad,
  shiftYmd,
  stoolOrder,
  tinyBtn,
  ymd,
} from './rhythmShared';

// Moved out of RhythmViews.tsx with the code unchanged.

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
  const hitTest = (px: number, py: number, day: string, reach: number, keepLane = false): string | null => {
    const items: DayItem[] = [];
    for (const [nd, off] of [[day, 0], [shiftYmd(day, -1), -panelW], [shiftYmd(day, 1), panelW]] as const) {
      for (const it of models.get(nd)?.items ?? []) items.push(off ? { ...it, x1: it.x1 + off, x2: it.x2 + off } : it);
    }
    let li = Math.floor((py - TOP) / LANE_H);
    if (keepLane) li = Math.min(lanes.length - 1, Math.max(0, li));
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
  const hitTestMouse = (e: React.MouseEvent<SVGSVGElement>, day: string, reach: number) => {
    const box = e.currentTarget.getBoundingClientRect();
    return hitTest(e.clientX - box.left, e.clientY - box.top, day, reach);
  };
  useTouchInspect<string>(stripRef, {
    at: (clientX, clientY, phase) => {
      const strip = stripRef.current;
      if (!strip || dates.length === 0) return null;
      const box = strip.getBoundingClientRect();
      const px = Math.min(box.right, Math.max(box.left, clientX)) - box.left + strip.scrollLeft;
      const i = Math.min(dates.length - 1, Math.max(0, Math.floor(px / panelW)));
      // Following a finger: the nearest mark of the lane under it, however far.
      const following = phase === 'follow';
      return hitTest(px - i * panelW, clientY - box.top, dates[i], following ? Infinity : 22, following);
    },
    current: pickKey,
    select: setPickKey,
  });
  // Tapping a mark redraws only the days it leaves and enters.
  const drawDay = useItemCache([models, dates, lanes.join(), panelW, visible, focus, today, Math.floor(Date.now() / 60_000)]);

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
          if (e.pointerType === 'mouse' && !drag.current?.moved) setHoverKey(hitTestMouse(e, d, 10));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setHoverKey(null);
        }}
        onClick={(e) => {
          if (dragged.current) return;
          const k = hitTestMouse(e, d, 22);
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
            {dates.map((d, i) => drawDay(d, activeItem?.key.startsWith(`${d}|`) ? activeItem.key : null, () => renderDay(d, i)))}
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
