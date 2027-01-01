import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { careNightBands, careToday, clockHourMarks, feedMergeGapMin, toDayMinute } from '../../../../lib/dayTimes';
import { useHistoryNeed } from '../../../../hooks/useHistoryNeed';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../../lib/activityTimerStore';
import { activityKindOf } from '../../../../utils/activitySummary';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { useElementWidth } from '../../../../hooks/useElementWidth';
import { feedMark, timelineDotScale } from '../../../../utils/timelineScale';
import { useTouchInspect } from '../../../../hooks/useTouchInspect';
import { useItemCache } from '../../../../hooks/useItemCache';
import { usePinchZoom } from '../../../../hooks/useTrendStrip';
import type { PlannedFeedSlot } from '../../../../utils/milkPlan';
import { getRoutineCareDay } from '../../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../../appConfig';
import { useApp } from '../../../../context/AppContext';
import type { RunningSleep } from '../../../../lib/sleepTimerStore';
import { formatChartDay, formatDateWords } from '../../../../utils/formatDate';
import { ChartTipFrame } from '../../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit } from '../../../charts/RhythmEdit';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import { DayFeedMark } from './DayFeedMark';
import { DayItemTip } from './DayItemTip';
import { RhythmRangeContext, useRhythmDate, useRhythmZoom } from './rhythmRange';
import {
  WET,
  type DayData,
  type DayInputs,
  type DayItem,
  buildDayData,
  buildDayItems,
  plannedFeedItems,
  plannedFeedMarks,
  MILK_TIME_FONT,
  placeMilkTimes,
  dayTotals,
  diaperFill,
  diaperShare,
  timedBars,
  toSleepSpanRows,
} from './dayRhythmData';
import {
  DAY_MIN,
  type LaneKind,
  STOOL_WARNING_RING,
  dayLabel,
  isMedicineDose,
  recordDay,
  shiftYmd,
  stoolOrder,
  tinyBtn,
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
  /** Feeds still ahead, from the same planner as the Milk intake bar: dashed rings on the Milk line (owner, Jan 1 2027). */
  plannedFeeds?: PlannedFeedSlot[];
  /** Always show the medicine lane (Routine). Otherwise it appears once a dose has been logged. */
  alwaysShowMedicine?: boolean;
  /**
   * Overview's Day at a glance (owner's layout, Jan 1 2027): plain lanes with no legend, kind buttons or
   * totals, and one top row with this title, the date selector in the middle and `right` at the end. On
   * another day a Today button joins `right`, which is told so to take less room.
   */
  glance?: { title: React.ReactNode; right: (isToday: boolean) => React.ReactNode };
}

const LABEL_W = 52;
const LANE_H = 30;
const LANE_TRACK_H = 6;
/** Row above the lanes that names each day of the strip. */
const HEAD_H = 16;
const TOP = HEAD_H + 4;
/** Day at a glance tells formula from EBM by colour. */
const GLANCE_EBM = '#10b981';
const GLANCE_FORMULA = '#f59e0b';
const glanceMilk = (f: { ebm: number; formula: number }) => (f.ebm > f.formula ? GLANCE_EBM : GLANCE_FORMULA);
/** Small to look at, easy to hit: the date selector shares Day at a glance's top row. */
const glanceBtn =
  'w-7 min-[380px]:w-8 h-11 -my-2 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default';
/** Extra room on Day at a glance's Milk lane for the feed times above and below its track. */
const MILK_TIMES_H = 20;

/**
 * Day timeline (owner, Dec 18 2026): one continuous strip of days that scrolls sideways like the
 * Milk intake bar. Lane names stay still on the left; each day is one card width, joined to the
 * next at a line (the daily breakpoint) with the day's name above it. The kind buttons and legend show the day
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
  plannedFeeds,
  alwaysShowMedicine = false,
  glance,
}) => {
  const TRACK_H = glance ? 8 : LANE_TRACK_H;
  // Milk is the first lane.
  const milkExtra = glance ? MILK_TIMES_H : 0;
  const laneY = (i: number) => TOP + i * LANE_H + LANE_H / 2 + (i === 0 ? milkExtra / 2 : milkExtra);
  const { dayTimes } = useApp();
  const today = careToday();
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
  const runningFussy = runningActivities.fussy ?? null;
  const showFussy = useMemo(() => Boolean(runningFussy) || activities.some((r) => activityKindOf(r) === 'fussy'), [activities, runningFussy]);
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
    ...(showFussy ? (['fussy'] as LaneKind[]) : []),
    ...(showMedicine ? (['medicine'] as LaneKind[]) : []),
  ];
  const H = TOP + milkExtra + lanes.length * LANE_H + 18;
  const x = (min: number) => (min / DAY_MIN) * panelW;

  // Days in the strip: from the birth date (or the first logged day) up to today.
  const earliestLogged = useMemo(() => {
    let first: string | null = null;
    const see = (d: string | null | undefined) => {
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && (!first || d < first)) first = d;
    };
    for (const r of routine) see(getRoutineCareDay(r));
    for (const m of meals) see(recordDay(m));
    for (const h of medicine) if (isMedicineDose(h)) see(recordDay(h));
    return first as string | null;
  }, [routine, meals, medicine, dayTimes.dayBreak]);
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
    return toSleepSpanRows(sleep, runningSleep);
  }, [sleep, runningSleep]);

  // The planner returns a new list each time: keep the old one while nothing in it changed.
  const plannedKey = JSON.stringify(plannedFeeds ?? []);
  const planned = useMemo(() => JSON.parse(plannedKey) as PlannedFeedSlot[], [plannedKey]);

  // Only the days near the one in view are drawn; the rest are empty spaces of the same width.
  const models = useMemo(() => {
    const inp: DayInputs = { routine, meals, medicine, sleepSpans, activities, runningBath, runningActivity, runningFussy };
    const out = new Map<string, { data: DayData; items: DayItem[]; totals: Record<LaneKind, string> }>();
    const from = Math.max(0, visibleIdx - nearby);
    const to = Math.min(dates.length - 1, visibleIdx + nearby);
    for (let i = from; i <= to; i += 1) {
      const d = dates[i];
      const data = buildDayData(d, inp);
      const xAt = (min: number) => (min / DAY_MIN) * panelW;
      const items = buildDayItems(d, data, xAt);
      if (d === today) items.push(...plannedFeedItems(d, planned, xAt));
      out.set(d, { data, items, totals: dayTotals(data) });
    }
    return out;
  }, [routine, meals, medicine, sleepSpans, activities, runningBath, runningActivity, runningFussy, planned, today, dates, visibleIdx, panelW, nearby, dayTimes.dayBreak]);

  const shown = models.get(visible) ?? models.get(dates[dates.length - 1]);
  const shownData = shown?.data;
  const totals = shown?.totals ?? dayTotals(buildDayData(visible, { routine: [], meals: [], medicine: [], sleepSpans: [], activities: [], runningBath: null, runningActivity: null, runningFussy: null }));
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
    shownData.feeds.length + shownData.diapers.length + shownData.dayMeals.length + shownData.sleeps.length + shownData.doses.length + shownData.baths.length + shownData.acts.length + shownData.fussy.length === 0;
  const faded = (k: LaneKind) => (focus !== null && focus !== k ? 0.25 : 1);
  const activeItem = activeKey ? models.get(activeKey.split('|')[0])?.items.find((it) => it.key === activeKey) ?? null : null;

  const closeTip = () => {
    setPickKey(null);
    setHoverKey(null);
  };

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
  // Marks near the daily breakpoint spill over the day line, so the days on either side are searched too.
  const hitTest = (px: number, py: number, day: string, reach: number, keepLane = false): string | null => {
    const items: DayItem[] = [];
    for (const [nd, off] of [[day, 0], [shiftYmd(day, -1), -panelW], [shiftYmd(day, 1), panelW]] as const) {
      for (const it of models.get(nd)?.items ?? []) items.push(off ? { ...it, x1: it.x1 + off, x2: it.x2 + off } : it);
    }
    let li = py < TOP + milkExtra + LANE_H ? (py < TOP ? -1 : 0) : Math.floor((py - TOP - milkExtra) / LANE_H);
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
  const drawDay = useItemCache([models, dayTimes, dates, lanes.join(), panelW, visible, focus, today, Math.floor(Date.now() / 60_000)]);

  const renderDay = (d: string, i: number) => {
    const model = models.get(d);
    if (!model) return <div key={d} className="shrink-0" style={{ width: panelW, height: H }} aria-hidden="true" />;
    const { data } = model;
    const nowMin = d === today ? toDayMinute(new Date().getHours() * 60 + new Date().getMinutes()) : null;
    const ahead = d === today ? plannedFeedMarks(d, planned) : [];
    const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml), ...ahead.map((f) => f.volumeMl));
    const feedDots = timelineDotScale(panelW, TRACK_H, [...data.feeds, ...ahead].map((f) => x(f.min)));
    const mealDots = timelineDotScale(panelW, TRACK_H, data.dayMeals.map((m) => x(m.min)));
    // Diaper dots get the full size range (up to 1.5 times the bar) so the load is easy to read.
    const diaperDots = timelineDotScale(panelW, TRACK_H, data.diapers.map((m) => x(m.min)), { maxR: TRACK_H * 1.5 });
    const doseDots = timelineDotScale(panelW, TRACK_H, data.doses.map((m) => x(m.min)));
    const active = activeItem && activeItem.key.startsWith(`${d}|`) ? activeItem : null;
    // What each mark looks like as drawn, so the ring of the tapped one fits around it exactly.
    const shapes = new Map<string, { kind: 'dot'; cx: number; r: number } | { kind: 'bar'; x: number; w: number; h: number; rx: number }>();
    const first = i === 0;
    const last = d === today;
    const laneBottom = TOP + milkExtra + lanes.length * LANE_H;
    const milkTimes = glance && panelW >= 200 ? placeMilkTimes([...data.feeds.map((f) => ({ id: f.id, min: f.min, time: f.time, planned: false })), ...ahead.map((f) => ({ id: f.id, min: f.min, time: f.time, planned: true }))], x, panelW) : [];
    // Hour marks every 1, 2, 3, 6, 12 or 24 hours, whichever keeps them about 44 px apart.
    const hourStep = [1, 2, 3, 6, 12, 24].find((st) => (st * panelW) / 24 >= 44) ?? 24;
    const hourMarks = clockHourMarks(hourStep, dayTimes).filter((m) => m.at < 24);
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
        {/* Day name, at the line where this day starts; shorter as the day narrows. */}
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
        {/* The night (the family's own times) behind the lanes, as on the Align chart. */}
        {!glance && careNightBands(dayTimes).map(([from, to]) => (
          <rect key={from} x={x(from)} y={TOP} width={x(to) - x(from)} height={laneBottom - TOP} className="pointer-events-none fill-slate-500/10 dark:fill-slate-400/15" />
        ))}
        {hourMarks.map(({ at }) =>
          at === 0 || glance ? null : (
            <line key={at} x1={x(at * 60)} y1={TOP} x2={x(at * 60)} y2={laneBottom} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-800" />
          )
        )}
        {hourMarks.map(({ at, hour }) => (
          <text
            key={at}
            x={at === 0 ? 3 : x(at * 60)}
            y={H - 4}
            fontSize="10"
            textAnchor={at === 0 ? 'start' : 'middle'}
            className="fill-stone-500 dark:fill-stone-400 font-mono"
          >
            {`${hour}:00`}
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
        {/* The daily breakpoint: where this day joins the day before. Marks near it are drawn over it. */}
        {!first && <line x1={0.75} y1={2} x2={0.75} y2={laneBottom} strokeWidth="1.5" className="pointer-events-none stroke-stone-400 dark:stroke-stone-500" />}
      </svg>
      {/* Marks sit on a layer above every day's background and may spill over it, so the days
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
                    x(f.endMin),
                    feedDots.size(f.ml / maxMl)
                  );
                  const fr = feedDots.radius(f.ml / maxMl, n);
                  shapes.set(
                    `${d}|milk:${f.id}`,
                    mark.kind === 'pill' ? { kind: 'bar', x: mark.x, w: mark.width, h: mark.height, rx: mark.height / 2 } : { kind: 'dot', cx: mark.cx, r: fr }
                  );
                  return <DayFeedMark key={f.id} feed={f} mark={mark} r={fr} cy={laneY(li)} x={x} tipKey={`${d}|milk:${f.id}`} milkFill={glance ? glanceMilk(f) : undefined} />;
              })}
            {k === 'milk' &&
              ahead.map((f, n) => {
                const r = feedDots.radius(f.volumeMl / maxMl, data.feeds.length + n);
                shapes.set(`${d}|planned:${f.id}`, { kind: 'dot', cx: x(f.min), r });
                return (
                  <circle
                    key={`planned-${f.id}`}
                    data-tip-key={`${d}|planned:${f.id}`}
                    cx={x(f.min)}
                    cy={laneY(li)}
                    r={Math.max(2, r - 0.75)}
                    stroke={DATA_KINDS.milk.chart}
                    strokeWidth="1.5"
                    strokeDasharray="2.5 2"
                    className="fill-white dark:fill-stone-900"
                  />
                );
              })}
            {/* Feed times (owner, Jan 1 2027). */}
            {k === 'milk' &&
              milkTimes.map((t) => (
                <text
                  key={`time-${t.id}`}
                  x={t.cx}
                  y={laneY(li) + (t.above ? -12 : 19)}
                  fontSize={MILK_TIME_FONT}
                  fontWeight="600"
                  textAnchor="middle"
                  className={`font-mono ${t.planned ? 'fill-emerald-700 dark:fill-emerald-400' : 'fill-stone-700 dark:fill-stone-200'}`}
                >
                  {t.time}
                </text>
              ))}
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
            {(k === 'bath' || k === 'activity' || k === 'fussy') &&
              timedBars(data, k).map((s) => (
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

  const dateSelector = (
    <>
      <button
        type="button"
        onClick={() => setDate(shiftYmd(visible, -1))}
        disabled={visibleIdx <= 0}
        aria-label="Previous day"
        className={glance ? glanceBtn : tinyBtn}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <div className={`font-bold text-stone-900 dark:text-white ${glance ? 'text-xs whitespace-nowrap' : 'text-sm'}`}>
        {glance && visible < shiftYmd(today, -1) ? formatDateWords(visible) : dayLabel(visible, today)}
      </div>
      <button
        type="button"
        onClick={() => setDate(shiftYmd(visible, 1))}
        disabled={visible >= today}
        aria-label="Next day"
        className={glance ? glanceBtn : tinyBtn}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </>
  );

  return (
    <div className="flex flex-col gap-3 min-w-0" data-no-swipe-back>
      {glance ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center">
          {glance.title}
          <div className="flex items-center">{dateSelector}</div>
          <div className="flex items-center justify-end gap-1">
            {visible !== today && (
              <button
                type="button"
                onClick={() => setDate(today)}
                aria-label="Back to today"
                className="relative h-7 px-2 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 cursor-pointer after:absolute after:-inset-y-2 after:inset-x-0"
              >
                Today
              </button>
            )}
            {glance.right(visible === today)}
          </div>
        </div>
      ) : (
        !shared && <div className="flex items-center justify-between gap-2">{dateSelector}</div>
      )}

      {/* Tap a kind to bring its lane forward; tap again to show all. Totals are for the day in view. */}
      {!glance && (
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
      )}

      <ChartTipFrame
        activeKey={activeItem ? activeItem.key : null}
        placement="above"
        onDismiss={closeTip}
        tip={activeItem ? <DayItemTip item={activeItem} onClose={closeTip} /> : null}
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

      {!glance && (
      <div className={`flex flex-wrap gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400`}>
        <span>Milk dot size = volume, feeds within {feedMergeGapMin()} min are one dot</span>
        {shownData?.feeds.some((f) => f.breastfed) && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: DATA_KINDS.latch.chart }} />
            Breastfeed
          </span>
        )}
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
        {visible === today && planned.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full border border-dashed" style={{ borderColor: DATA_KINDS.milk.chart }} />
            Projected feed
          </span>
        )}
        {visible === today && <span>Red line = now</span>}
        <span>Scroll sideways for other days, pinch to zoom</span>
        <span>{rhythmEdit ? 'Tap a dot or bar for details and Edit' : 'Tap a dot or bar for details'}</span>
      </div>
      )}
      {empty && <p className="text-xs text-stone-500 dark:text-stone-400">Nothing logged on this day.</p>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7 / 30 day bars (sleep hours, meals, medicine doses)
// ---------------------------------------------------------------------------
