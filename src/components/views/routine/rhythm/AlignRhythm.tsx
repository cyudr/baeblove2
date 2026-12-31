import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../../lib/activityTimerStore';
import type { RunningSleep } from '../../../../lib/sleepTimerStore';
import { APP_CONFIG } from '../../../../appConfig';
import { preferenceChanged } from '../../../../lib/syncedPreferences';
import { careNightBands, careToday, clockHourMarks, feedMergeGapMin, isNightMinute, nightRangeText, toClockMinute, toDayMinute } from '../../../../lib/dayTimes';
import { useApp } from '../../../../context/AppContext';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { getFigureZoomScale } from '../../../../hooks/useChartContainerWidth';
import { useElementWidth } from '../../../../hooks/useElementWidth';
import { useHistoryNeed } from '../../../../hooks/useHistoryNeed';
import { useItemCache } from '../../../../hooks/useItemCache';
import { usePinchZoomXY } from '../../../../hooks/usePinchZoomXY';
import { useTouchInspect } from '../../../../hooks/useTouchInspect';
import { useTrendStrip } from '../../../../hooks/useTrendStrip';
import { activityKindOf } from '../../../../utils/activitySummary';
import { getAgeDaysOnDate, getRoutineCareDay } from '../../../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../../../utils/formatDate';
import { feedMark } from '../../../../utils/timelineScale';
import { ChartTipFrame } from '../../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit } from '../../../charts/RhythmEdit';
import { KindToggle } from '../../../common/KindToggle';
import { SUB_TAB_TRACK, subTabButton } from '../../../common/subTabStyles';
import { type AlignAxis, alignColour, BAR_KINDS, indexByDay, labelStep, layerOrder, markPath, sequenceBands, sequenceColour, sequenceNumbers, weekdayDays, weekdayIndex, weekdayNames } from './alignRhythmLayout';
import { useStripSetup } from './DailyBars';
import { WET, type DayItem, buildDayData, buildDayItems, diaperFill, diaperShare, toSleepSpanRows } from './dayRhythmData';
import { DayItemTip } from './DayItemTip';
import { RhythmRangeContext, zoomedInView } from './rhythmRange';
import { DAY_MIN, type LaneKind, STOOL_WARNING_RING, firstDate, isMedicineDose, oneDecimal, recordDay, shiftYmd, tinyBtn } from './rhythmShared';

interface AlignRhythmProps {
  routine: RoutineRecord[];
  meals: MealRecord[];
  sleep: SleepRecord[];
  /** Rows of the `health` table. */
  medicine: HealthRecord[];
  runningSleep: RunningSleep | null;
  activities: ActivityRecord[];
  runningActivities: Partial<Record<TimedActivityKind, RunningActivity | null>>;
  showMeals: boolean;
}

const cfg = APP_CONFIG.charts.alignRhythm;
const AXIS_W = 38;
const TOP = 10;
const BOTTOM = 8;
const LABEL_H = 18;
const ALL_KINDS: LaneKind[] = ['milk', 'meal', 'diaper', 'sleep', 'bath', 'activity', 'fussy', 'medicine'];
const AXES: Array<{ value: AlignAxis; label: string }> = [
  { value: 'date', label: 'Date' },
  { value: 'day', label: 'Day number' },
  { value: 'weekday', label: 'Day of week' },
];

/** Marks are coloured by which one of the day they are, or by their kind (diapers are outlined in their stool colour either way). */
type ColourBy = 'number' | 'kind';

interface AlignChoice {
  kinds: LaneKind[];
  axis: AlignAxis;
  colour: ColourBy;
  /** Kinds in the order they were switched on: the last one is drawn on top. */
  layers: LaneKind[];
  /** Diapers with stool only, leaving out wet ones. */
  stoolOnly: boolean;
}

function readChoice(): AlignChoice {
  const fallback: AlignChoice = { kinds: ['milk', 'sleep'], axis: 'date', colour: 'number', layers: [], stoolOnly: false };
  try {
    const raw = JSON.parse(window.localStorage.getItem(cfg.storageKey) ?? 'null');
    const kinds = ALL_KINDS.filter((k) => Array.isArray(raw?.kinds) && raw.kinds.includes(k));
    return {
      kinds: kinds.length ? kinds : fallback.kinds,
      axis: AXES.some((a) => a.value === raw?.axis) ? raw.axis : fallback.axis,
      colour: raw?.colour === 'kind' ? 'kind' : fallback.colour,
      layers: Array.isArray(raw?.layers) ? raw.layers.filter((k: LaneKind) => ALL_KINDS.includes(k)) : fallback.layers,
      stoolOnly: raw?.stoolOnly === true,
    };
  } catch {
    return fallback;
  }
}

/** A drawn mark: where it is in the whole chart (px), for taps and the ring around the picked one. */
interface Mark {
  item: DayItem;
  dot: boolean;
  cx: number;
  halfW: number;
  y1: number;
  y2: number;
  fill: string;
  stroke?: string;
  /** Stool colour around a diaper with stool: a heavier outline than the plain one. */
  stool?: string;
  /** Pale, red or black stool: a red ring outside the stool colour. */
  warning?: boolean;
  opacity: number;
  /** Which one of its kind that day, counted from the daily breakpoint. */
  n: number;
}


/** On/off switch with its name, under the chart. */
const ToggleSwitch: React.FC<{ label: string; on: boolean; onToggle: () => void }> = ({ label, on, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={onToggle}
    className="min-h-9 flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer touch-manipulation"
  >
    <span
      aria-hidden="true"
      className={`w-10 h-6 p-0.5 rounded-full flex items-center transition-colors shrink-0 ${
        on ? 'bg-emerald-600 justify-end' : 'bg-stone-300 dark:bg-stone-700 justify-start'
      }`}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
    </span>
    {label}
  </button>
);

/**
 * Align (owner, Dec 25 2026): time of day from top to bottom, days from left to right, so the same
 * moment of every day lines up and a habit shows as a level band. The rhythms to show are chosen
 * with the kind chips; days are named by date or day number, or gathered by day of the week. The
 * 7D / 14D / 30D pills set how many days fit. Pinching (or the buttons) zooms days and hours around
 * the fingers.
 */
export const AlignRhythm: React.FC<AlignRhythmProps> = ({
  routine,
  meals,
  sleep,
  medicine,
  runningSleep,
  activities,
  runningActivities,
  showMeals,
}) => {
  const today = careToday();
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const id = window.setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const { displayZoom, dayTimes } = useApp();
  const ctx = React.useContext(RhythmRangeContext);
  const birthDate = ctx?.min ?? null;
  const days = ctx?.days ?? 7;

  // --- What to show ----------------------------------------------------------------------------
  const [choice, setChoice] = useState(readChoice);
  const choose = (next: Partial<typeof choice>) => {
    const value = { ...choice, ...next };
    setChoice(value);
    try {
      window.localStorage.setItem(cfg.storageKey, JSON.stringify(value));
      preferenceChanged('align_rhythm');
    } catch {
      // Private browsing: the choice lasts until the tab is closed.
    }
  };
  const runningBath = runningActivities.bath ?? null;
  const runningActivity = runningActivities.activity ?? null;
  const runningFussy = runningActivities.fussy ?? null;
  const available = useMemo(
    () =>
      ALL_KINDS.filter((k) => {
        if (k === 'meal') return showMeals;
        if (k === 'bath') return Boolean(runningBath) || activities.some((r) => activityKindOf(r) === 'bath');
        if (k === 'activity') return Boolean(runningActivity) || activities.some((r) => activityKindOf(r) === 'activity');
        if (k === 'fussy') return Boolean(runningFussy) || activities.some((r) => activityKindOf(r) === 'fussy');
        return true;
      }),
    [showMeals, activities, runningBath, runningActivity, runningFussy]
  );
  const chosen = choice.kinds.filter((k) => available.includes(k));
  const kinds = chosen.length ? chosen : available.slice(0, 1);
  const layers = layerOrder(kinds, choice.layers);
  const stoolOnly = choice.stoolOnly && kinds.includes('diaper');
  const kindLabel = (k: LaneKind) => (k === 'diaper' && stoolOnly ? 'Stool' : DATA_KINDS[k].label);
  const axes = birthDate ? AXES : AXES.filter((a) => a.value !== 'day');
  const axis = axes.some((a) => a.value === choice.axis) ? choice.axis : 'date';
  const byWeekday = axis === 'weekday';
  const byNumber = choice.colour === 'number';

  // --- Size and zoom ---------------------------------------------------------------------------
  const firstLogged = useMemo(
    () =>
      firstDate([
        ...routine.map((r) => getRoutineCareDay(r)),
        ...meals.map(recordDay),
        ...sleep.map(recordDay),
        ...activities.map(recordDay),
        ...medicine.filter(isMedicineDose).map(recordDay),
      ]),
    [routine, meals, sleep, activities, medicine, dayTimes.dayBreak]
  );
  const setup = useStripSetup(firstLogged, days);
  const keys = useMemo(() => setup?.keys ?? [], [setup?.keys]);
  const end = setup?.strip.end ?? today;
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const viewW = Math.max(120, W - AXIS_W);
  const zoomed = zoomedInView(days, setup?.strip.zoom ?? 1, cfg.minDaysInView, Math.min(cfg.maxDaysInView, Math.max(1, keys.length)));
  const [hourZoom, setHourZoom] = useState(1);
  const plotH = Math.round(cfg.baseHeightPx * getFigureZoomScale(displayZoom));
  const hoursH = plotH * hourZoom;
  const viewH = TOP + plotH + BOTTOM + LABEL_H;
  const y = useCallback((min: number) => TOP + (min / DAY_MIN) * hoursH, [hoursH]);

  const weekday = useMemo(() => weekdayDays(end, zoomed.exact), [end, zoomed.exact, dayTimes.weekStart]);
  const daysInView = byWeekday ? weekday.weeks * 7 : Math.round(zoomed.exact);
  const slotW = byWeekday ? viewW / 7 : viewW / zoomed.exact;
  /** Width of one day: in the Day of week view the weeks share a weekday's column. */
  const dayW = byWeekday ? (slotW - 4) / weekday.weeks : slotW;
  const contentW = byWeekday ? viewW : slotW * keys.length;
  const contentH = TOP + hoursH + BOTTOM;

  const scroller = useTrendStrip({
    keys,
    colW: slotW,
    end,
    setEnd: setup?.strip.setEnd ?? (() => {}),
    smoothJumpMax: APP_CONFIG.charts.trendStrip.smoothJumpMaxDays,
    enabled: !byWeekday,
  });
  const axisRef = useRef<SVGSVGElement | null>(null);
  const moveAxis = () => {
    if (axisRef.current && scroller.ref.current) axisRef.current.style.transform = `translateY(${-scroller.ref.current.scrollTop}px)`;
  };

  // The point between the fingers, as shares of the chart, which stays put while zooming.
  const focus = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null);
  const live = { zoomed, hourZoom, contentW, hoursH };
  const liveRef = useRef(live);
  liveRef.current = live;
  const zoomBy = (fx: number, fy: number, px: number, py: number) => {
    const strip = scroller.ref.current;
    const now = liveRef.current;
    if (!strip) return;
    focus.current = { fx: (strip.scrollLeft + px) / now.contentW, fy: (strip.scrollTop + py - TOP) / now.hoursH, px, py };
    if (fx !== 1) setup?.strip.setZoom?.(now.zoomed.zoomFor(fx));
    if (fy !== 1) setHourZoom(Math.min(cfg.maxHourZoom, Math.max(1, now.hourZoom * fy)));
  };
  usePinchZoomXY(scroller.ref, (fx, fy, clientX, clientY) => {
    const box = scroller.ref.current?.getBoundingClientRect();
    if (box) zoomBy(fx, fy, clientX - box.left, clientY - box.top);
  });
  // Runs after the strip has put its day back at the right edge.
  useLayoutEffect(() => {
    const strip = scroller.ref.current;
    const f = focus.current;
    focus.current = null;
    if (strip && f) {
      if (!byWeekday) strip.scrollLeft = f.fx * contentW - f.px;
      strip.scrollTop = TOP + f.fy * hoursH - f.py;
    }
    moveAxis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentW, hoursH]);
  // The buttons keep the last day at the right edge and the middle of the hours.
  const zoomStep = (f: number) => zoomBy(f, f, viewW, (viewH - LABEL_H) / 2);
  const daysZoomed = Math.abs((setup?.strip.zoom ?? 1) - 1) > 0.01;
  const isZoomed = daysZoomed || hourZoom > 1.01;
  const atMost = zoomed.exact <= cfg.minDaysInView + 0.01 && hourZoom >= cfg.maxHourZoom - 0.01;
  const atLeast = zoomed.exact >= Math.min(cfg.maxDaysInView, keys.length) - 0.01 && hourZoom <= 1.01;

  // --- Days and marks --------------------------------------------------------------------------
  const shownDays = useMemo(() => {
    if (byWeekday) return weekday.days.map((d) => ({ date: d.date, x: slotW * d.column + 2 + dayW * d.week }));
    const at = keys.indexOf(end) >= 0 ? keys.indexOf(end) : keys.length - 1;
    const inView = Math.ceil(zoomed.exact);
    const near = Math.max(cfg.renderNearbyDays, inView);
    const from = Math.max(0, at - inView - near);
    return keys.slice(from, at + near + 1).map((date, i) => ({ date, x: slotW * (from + i) }));
  }, [byWeekday, weekday, keys, end, slotW, dayW, zoomed.exact]);
  const firstInView = shiftYmd(end, -(daysInView + 1));
  // Older days may be before the recent history loaded at start.
  useHistoryNeed(keys.length && firstInView < keys[0] ? keys[0] : firstInView);

  const dayRecords = useMemo(
    () => indexByDay(routine, meals, medicine, toSleepSpanRows(sleep, runningSleep), activities),
    // A running sleep grows with the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routine, meals, medicine, sleep, runningSleep, activities, runningSleep ? minute : 0, dayTimes.dayBreak]
  );
  const layerKey = layers.join();
  const marksByDay = useMemo(() => {
    const dotKinds = kinds.filter((k) => !BAR_KINDS.includes(k));
    const hasBars = dotKinds.length < kinds.length;
    const barW = Math.max(1.5, Math.min(cfg.marks.barMaxWidth, dayW * cfg.marks.barShare));
    // Several kinds of dots stand side by side once a day is wide enough for them.
    const spread = dotKinds.length > 1 && dayW / dotKinds.length >= 7 ? Math.min(14, (dayW * 0.86) / dotKinds.length) : 0;
    const lane = spread || dayW;
    const maxR = Math.max(1.2, Math.min(cfg.marks.dotMaxRadius, (lane * 0.8) / 2));
    const minR = Math.max(1, maxR * 0.5);
    const size = (share: number) => minR + (maxR - minR) * Math.min(1, Math.max(0, share));
    const out = new Map<string, Mark[]>();
    for (const { date, x } of shownDays) {
      const data = buildDayData(date, { ...dayRecords(date), runningBath, runningActivity, runningFussy });
      const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml));
      const cx = x + dayW / 2;
      const marks: Mark[] = [];
      const stools = new Set(data.diapers.filter((d) => d.dirty || d.stoolColour).map((d) => String(d.id)));
      // With stool only, wet diapers are left out before counting, so number 1 is the first stool.
      const items = buildDayItems(date, data, y).filter(
        (item) => !stoolOnly || item.lane !== 'diaper' || stools.has(item.key.slice(item.key.indexOf(':') + 1))
      );
      const numbers = sequenceNumbers(items, dayRecords(date).routine, data.sleeps);
      for (const item of items) {
        if (!kinds.includes(item.lane)) continue;
        const n = numbers.get(item.key) ?? 1;
        const colour = byNumber ? sequenceColour(item.lane, n) : alignColour(item.lane);
        if (BAR_KINDS.includes(item.lane)) {
          const y2 = Math.max(item.x1 + 2, item.x2);
          marks.push({ item, dot: false, cx, halfW: barW / 2, y1: item.x1, y2, fill: colour, stroke: byNumber ? DATA_KINDS[item.lane].chart : undefined, n, opacity: item.key.endsWith(':running') ? 0.45 : byNumber ? 0.8 : dotKinds.length ? 0.6 : 0.85 });
          continue;
        }
        const id = item.key.slice(item.key.indexOf(':') + 1);
        const at = cx + (dotKinds.indexOf(item.lane) - (dotKinds.length - 1) / 2) * spread;
        let r = size(0.6);
        let fill = colour;
        // White lifts dots off the bars under them; else the kind's own colour outlines the lightest shades.
        let stroke = hasBars && maxR >= 3 ? '#ffffff' : byNumber ? DATA_KINDS[item.lane].chart : undefined;
        let stool: string | undefined;
        let warning = false;
        if (item.lane === 'diaper') {
          const d = data.diapers.find((row) => String(row.id) === id);
          if (d) {
            r = size(diaperShare(d.load));
            // The dot stays in the diaper colour; its outline is the stool colour (owner, Dec 25 2026).
            if (!byNumber) fill = WET;
            if (stools.has(id)) stool = diaperFill(d);
            warning = d.stoolWarning;
          }
        }
        if (item.lane === 'milk') {
          // As on the Day timeline: size is the amount, and a feed stretches over how long it took.
          r = size((data.feeds.find((f) => String(f.id) === id)?.ml ?? 0) / maxMl);
          const mark = feedMark(item.x1, item.x2, r);
          if (mark.kind === 'pill') {
            marks.push({ item, dot: true, cx: at, halfW: mark.height / 2, y1: mark.x, y2: mark.x + mark.width, fill: cfg.milk.fill, stroke: colour, opacity: 1, n });
            continue;
          }
          marks.push({ item, dot: true, cx: at, halfW: r, y1: item.x1 - r, y2: item.x1 + r, fill: cfg.milk.fill, stroke: colour, opacity: 1, n });
          continue;
        }
        marks.push({ item, dot: true, cx: at, halfW: r, y1: item.x1 - r, y2: item.x1 + r, fill, stroke, stool, warning, opacity: 1, n });
      }
      // The latest rhythm switched on is on top; within one, big dots lie under small ones.
      marks.sort((a, b) => layers.indexOf(a.item.lane) - layers.indexOf(b.item.lane) || b.halfW - a.halfW);
      out.set(date, marks);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownDays, dayRecords, layerKey, stoolOnly, byNumber, dayW, y, runningBath, runningActivity, runningFussy, runningBath || runningActivity || runningFussy ? minute : 0, dayTimes.dayBreak]);

  // Feed 1 joins feed 1 of the next day to the right, feed 2 joins feed 2, and so on.
  const feedBands = useMemo(
    () =>
      sequenceBands(
        [...shownDays].sort((a, b) => a.x - b.x).map(({ date }) => (marksByDay.get(date) ?? []).filter((m) => m.item.lane === 'milk')),
        cfg.feedBand.minHeight
      ),
    [shownDays, marksByDay]
  );

  // --- Details of a mark -----------------------------------------------------------------------
  const rhythmEdit = useRhythmEdit();
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [pickKey, setPickKey] = useState<string | null>(null);
  const activeKey = hoverKey ?? pickKey;
  const activeDate = activeKey?.split('|')[0] ?? null;
  const active = activeDate ? marksByDay.get(activeDate)?.find((m) => m.item.key === activeKey) ?? null : null;
  useEffect(() => {
    setPickKey(null);
    setHoverKey(null);
  }, [layerKey, stoolOnly, axis]);

  const closeTip = () => {
    setPickKey(null);
    setHoverKey(null);
  };

  const markAt = (clientX: number, clientY: number, reach: number): string | null => {
    const strip = scroller.ref.current;
    if (!strip) return null;
    const box = strip.getBoundingClientRect();
    const px = Math.min(box.right, Math.max(box.left, clientX)) - box.left + strip.scrollLeft;
    const py = clientY - box.top + strip.scrollTop;
    let best: string | null = null;
    let bestD = reach;
    for (const { date, x } of shownDays) {
      if (x > px + 60 || x + dayW < px - 60) continue;
      for (const m of marksByDay.get(date) ?? []) {
        const dx = Math.max(0, Math.abs(px - m.cx) - m.halfW);
        const dy = Math.max(0, m.y1 - py, py - m.y2);
        // A dot on or beside a bar wins over the bar under it.
        const d = Math.hypot(dx, dy) + (m.dot ? 0 : 6);
        if (d <= bestD) {
          best = m.item.key;
          bestD = d;
        }
      }
    }
    return best;
  };
  useTouchInspect<string>(scroller.ref, {
    at: (cx, cy, phase) => markAt(cx, cy, phase === 'follow' ? Infinity : 22),
    current: pickKey,
    select: setPickKey,
  });
  const onScroll = () => {
    const strip = scroller.ref.current;
    moveAxis();
    scroller.handlers.onScroll?.();
    // Details close once their mark has scrolled away up or down.
    if (strip && active && (active.y2 < strip.scrollTop || active.y1 > strip.scrollTop + viewH - LABEL_H)) setPickKey(null);
  };
  // Dragging with the mouse also moves the hours once they are zoomed.
  const dragY = useRef<{ y: number; top: number } | null>(null);
  const draggedY = useRef(false);

  // --- Drawing ---------------------------------------------------------------------------------
  const hourStep = labelStep(hoursH / 24, 30, [1, 2, 3, 6]);
  // Whole clock hours, as hours after the daily breakpoint, which is the top of the chart.
  const hourMarks = clockHourMarks(hourStep, dayTimes);
  // A night that runs over the daily breakpoint has a band at the top and one at the bottom.
  const nights = careNightBands(dayTimes);
  const weekdays = weekdayNames();
  // Night is named beside the hours, half way between two of them; more than once so one shows when zoomed in.
  const nightLabels = hourMarks
    .map((m) => ({ at: m.at + hourStep / 2, hour: m.hour }))
    .filter((m) => m.at < 24 && isNightMinute(toClockMinute(m.at * 60, dayTimes), dayTimes) && (hourStep > 1 || m.hour % 2 === 0));
  const drawDay = useItemCache([marksByDay]);
  const now = new Date();
  const nowY = y(toDayMinute(now.getHours() * 60 + now.getMinutes(), dayTimes));
  const todayX = shownDays.find((d) => d.date === today)?.x ?? null;
  const labelEvery = labelStep(slotW, axis === 'day' ? 26 : 40, axis === 'day' ? [1, 2, 5, 10, 20] : [1, 2, 7, 14, 28]);
  const dayNumber = (date: string) => getAgeDaysOnDate(date, birthDate);
  const labels = byWeekday
    ? weekdays.map((text, i) => ({ key: text, x: slotW * (i + 0.5), text, on: weekdayIndex(today) === i }))
    : shownDays.flatMap(({ date, x }) => {
        const n = dayNumber(date);
        const isToday = date === today;
        const show =
          axis === 'day'
            ? n !== null && n % labelEvery === 0
            : isToday || (keys.length - 1 - keys.indexOf(date)) % labelEvery === 0;
        if (!show) return [];
        return [{ key: date, x: x + slotW / 2, text: axis === 'day' ? String(n) : isToday ? 'Today' : formatChartDay(date), on: isToday }];
      });
  const any = daysHaveMarks();
  function daysHaveMarks() {
    for (const { date } of shownDays) if (date > firstInView && date <= end && (marksByDay.get(date)?.length ?? 0) > 0) return true;
    return false;
  }
  const hoursInView = 24 / hourZoom;
  const viewText = `${byWeekday ? `${weekday.weeks} ${weekday.weeks === 1 ? 'week' : 'weeks'}` : `${daysInView} days`} · ${
    hoursInView >= 10 ? Math.round(hoursInView) : oneDecimal(hoursInView)
  } hours in view`;
  const activeNumber = activeDate ? dayNumber(activeDate) : null;

  if (!setup) return null;
  return (
    <div className="flex flex-col gap-3 min-w-0" data-no-swipe-back>
      {/* Always two rows (owner, Dec 25 2026), so every rhythm shows without scrolling sideways. */}
      <div className="flex flex-col gap-1.5">
        {[available.slice(0, Math.ceil(available.length / 2)), available.slice(Math.ceil(available.length / 2))].map((row, i) => (
          <KindToggle
            key={i}
            label={i === 0 ? 'Rhythms to show' : 'More rhythms to show'}
            dense
            items={row.map((kind) => ({ kind }))}
            selected={kinds}
            onToggle={(k) => {
              const kind = k as LaneKind;
              const next = kinds.includes(kind) ? kinds.filter((x) => x !== kind) : ALL_KINDS.filter((x) => x === kind || kinds.includes(x));
              // Switched on last = drawn on top (owner, Dec 31 2026).
              const under = layers.filter((x) => x !== kind);
              if (next.length) choose({ kinds: next, layers: next.includes(kind) ? [...under, kind] : under });
            }}
          />
        ))}
      </div>
      <div role="radiogroup" aria-label="Line days up by" className={SUB_TAB_TRACK}>
        {axes.map((a) => (
          <button
            key={a.value}
            type="button"
            role="radio"
            aria-checked={axis === a.value}
            onClick={() => choose({ axis: a.value })}
            className={subTabButton(axis === a.value)}
          >
            {a.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 truncate mr-auto" aria-live="polite">
          {viewText}
        </span>
        {isZoomed && (
          <button
            type="button"
            onClick={() => {
              setup.strip.setZoom?.(1);
              setHourZoom(1);
            }}
            className="px-2 h-9 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer touch-manipulation whitespace-nowrap"
          >
            Reset zoom
          </button>
        )}
        <button type="button" aria-label="Zoom out" disabled={atLeast} onClick={() => zoomStep(1 / cfg.buttonStep)} className={`${tinyBtn} shrink-0 touch-manipulation`}>
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Zoom in" disabled={atMost} onClick={() => zoomStep(cfg.buttonStep)} className={`${tinyBtn} shrink-0 touch-manipulation`}>
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <ChartTipFrame
        activeKey={active ? active.item.key : null}
        placement="side"
        onDismiss={closeTip}
        tip={
          active && activeDate ? (
            <DayItemTip
              item={active.item}
              onClose={closeTip}
              before={[
                { label: `${formatDateWords(activeDate, { weekday: true })}${activeNumber !== null ? ` · Day ${activeNumber}` : ''}` },
                ...(byNumber ? [{ label: `${kindLabel(active.item.lane)} number ${active.n} that day`, colour: sequenceColour(active.item.lane, active.n) }] : []),
              ]}
            />
          ) : null
        }
        action={
          rhythmEdit && active?.item.target && isEditableTarget(active.item.target)
            ? { label: 'Edit', ariaLabel: `Edit ${active.item.title}`, onClick: () => rhythmEdit.edit([active.item.target!]) }
            : null
        }
      >
        <div ref={ref} className="w-full min-w-0 flex">
          {/* The hours stay on the left and follow the chart up and down. */}
          <div className="shrink-0 overflow-hidden" style={{ width: AXIS_W, height: viewH - LABEL_H }} aria-hidden="true">
            <svg ref={axisRef} width={AXIS_W} height={contentH} className="block select-none">
              {nightLabels.map(({ at }) => (
                <text key={`night-${at}`} x={AXIS_W - 6} y={y(at * 60) + 3} fontSize="9" fontWeight="700" textAnchor="end" className="fill-slate-600 dark:fill-slate-300">
                  Night
                </text>
              ))}
              {hourMarks.map(({ at, hour }) => (
                <text key={at} x={AXIS_W - 6} y={y(at * 60) + 3.5} fontSize="10" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
                  {`${hour}:00`}
                </text>
              ))}
            </svg>
          </div>
          <div
            ref={scroller.ref}
            {...scroller.handlers}
            onScroll={onScroll}
            onPointerDown={(e) => {
              scroller.handlers.onPointerDown?.(e);
              draggedY.current = false;
              if (e.pointerType === 'mouse' && e.button === 0) dragY.current = { y: e.clientY, top: e.currentTarget.scrollTop };
            }}
            onPointerMove={(e) => {
              scroller.handlers.onPointerMove?.(e);
              const d = dragY.current;
              if (d) {
                if (Math.abs(e.clientY - d.y) >= 5) draggedY.current = true;
                if (draggedY.current) e.currentTarget.scrollTop = d.top - (e.clientY - d.y);
              } else if (e.pointerType === 'mouse') setHoverKey(markAt(e.clientX, e.clientY, 10));
            }}
            onPointerUp={() => {
              scroller.handlers.onPointerUp?.();
              dragY.current = null;
            }}
            onPointerCancel={() => {
              scroller.handlers.onPointerCancel?.();
              dragY.current = null;
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'mouse') return;
              setHoverKey(null);
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) dragY.current = null;
            }}
            onClick={(e) => {
              if (draggedY.current || (scroller.dragged.current && !byWeekday)) return;
              const k = markAt(e.clientX, e.clientY, 22);
              setPickKey((prev) => (k === null || prev === k ? null : k));
            }}
            role="group"
            aria-label={`Time of day by ${byWeekday ? 'day of the week' : 'day'}. ${byWeekday ? '' : 'Scroll sideways for other days. '}Pinch to zoom.`}
            className="relative isolate overscroll-x-contain scrollbar-none select-none cursor-pointer"
            style={{ width: viewW, height: viewH, overflowX: byWeekday ? 'hidden' : 'auto', overflowY: hourZoom > 1.001 ? 'auto' : 'hidden' }}
          >
            <svg
              width={contentW}
              height={contentH}
              viewBox={`0 0 ${contentW} ${contentH}`}
              className="block select-none"
              role="img"
              aria-label={`${kinds.map(kindLabel).join(', ')} by time of day, ${viewText}`}
            >
              {nights.map(([from, to]) => (
                <rect key={from} x={0} y={y(from)} width={contentW} height={y(to) - y(from)} className="fill-slate-500/15 dark:fill-slate-400/20" />
              ))}
              {todayX !== null && !byWeekday && (
                <rect x={todayX + 1} y={TOP} width={Math.max(0, dayW - 2)} height={hoursH} className="fill-emerald-500/10 dark:fill-emerald-400/12" />
              )}
              {hourMarks.map(({ at, hour }) => (
                <line
                  key={at}
                  x1={0}
                  y1={y(at * 60)}
                  x2={contentW}
                  y2={y(at * 60)}
                  strokeWidth="1"
                  className={hour % 12 === 0 ? 'stroke-stone-300 dark:stroke-stone-600' : 'stroke-stone-200 dark:stroke-stone-800'}
                />
              ))}
              {byWeekday &&
                weekdays.slice(1).map((d, i) => (
                  <line key={d} x1={slotW * (i + 1)} y1={TOP} x2={slotW * (i + 1)} y2={TOP + hoursH} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-800" />
                ))}
              {layers.map((kind) => (
                <g key={kind} data-layer={kind}>
                  {kind === 'milk' && feedBands.map((b) => (
                    <path key={b.key} d={b.path} fill={cfg.milk.fill} stroke={byNumber ? sequenceColour('milk', b.n) : alignColour('milk')} strokeWidth={cfg.feedBand.lineWidth} fillOpacity={cfg.feedBand.opacity} strokeOpacity={cfg.feedBand.opacity} data-feed-band={b.n} />
                  ))}
                  {shownDays.map(({ date }) =>
                    drawDay(`${kind}:${date}`, null, () => (
                      <g key={date}>
                        {(marksByDay.get(date) ?? []).filter((m) => m.item.lane === kind).map((m) => {
                          const outline = kind === 'milk' ? Math.min(cfg.milk.lineWidth, m.halfW * 0.7) : m.stool ? Math.min(cfg.marks.stoolOutline, m.halfW * 0.7) : Math.min(1.25, m.halfW * 0.35);
                          const ring = outline / 2 + 0.75;
                          const shape = markPath(kind, m.cx, m.halfW, m.y1, m.y2);
                          return (
                            <React.Fragment key={m.item.key}>
                              {m.warning && (
                                <rect
                                  x={m.cx - m.halfW - ring}
                                  y={m.y1 - ring}
                                  width={(m.halfW + ring) * 2}
                                  height={m.y2 - m.y1 + ring * 2}
                                  rx={m.halfW + ring}
                                  fill="none"
                                  stroke={STOOL_WARNING_RING}
                                  strokeWidth={Math.min(1.5, m.halfW * 0.4)}
                                />
                              )}
                              {shape ? (
                                <path data-tip-key={m.item.key} d={shape} fill={m.fill} stroke={m.stool ?? m.stroke} strokeWidth={m.stool || m.stroke ? outline : undefined} strokeLinejoin="round" paintOrder={m.stool ? undefined : 'stroke'} />
                              ) : (
                                <rect
                                  data-tip-key={m.item.key}
                                  x={m.cx - m.halfW}
                                  y={kind === 'bath' ? (m.y1 + m.y2) / 2 - Math.max(3, (m.y2 - m.y1) / 2) : m.y1}
                                  width={m.halfW * 2}
                                  height={kind === 'bath' ? Math.max(6, m.y2 - m.y1) : m.y2 - m.y1}
                                  rx={m.dot ? m.halfW : Math.min(3, m.halfW)}
                                  fill={kind === 'bath' ? '#ffffff' : m.fill}
                                  fillOpacity={kind === 'bath' ? 1 : m.opacity}
                                  stroke={kind === 'bath' ? DATA_KINDS.bath.chart : m.stroke}
                                  strokeWidth={kind === 'bath' ? 2 : m.stroke ? outline : undefined}
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </g>
                    ))
                  )}
                </g>
              ))}
              {todayX !== null && (
                <g className="pointer-events-none">
                  <line x1={todayX} y1={nowY} x2={todayX + dayW} y2={nowY} strokeWidth="1.5" className="stroke-red-500 dark:stroke-red-400" />
                </g>
              )}
              {active && (
                <rect
                  x={active.cx - active.halfW - 2.5}
                  y={active.y1 - 2.5}
                  width={active.halfW * 2 + 5}
                  height={active.y2 - active.y1 + 5}
                  rx={(active.dot ? active.halfW : Math.min(3, active.halfW)) + 2.5}
                  fill="none"
                  strokeWidth="1.5"
                  className="pointer-events-none stroke-stone-900 dark:stroke-white"
                />
              )}
            </svg>
            {/* The day names stay at the bottom while the hours scroll. */}
            <div className="sticky bottom-0 bg-white dark:bg-stone-900" style={{ width: contentW, height: LABEL_H }} aria-hidden="true">
              <svg width={contentW} height={LABEL_H} className="block select-none">
                {labels.map((l) => (
                  <text
                    key={l.key}
                    x={l.x}
                    y={LABEL_H - 5}
                    fontSize="10"
                    fontWeight={l.on ? 700 : undefined}
                    textAnchor="middle"
                    className={`font-mono ${l.on ? 'fill-emerald-700 dark:fill-emerald-400' : 'fill-stone-500 dark:fill-stone-400'}`}
                  >
                    {l.text}
                  </text>
                ))}
              </svg>
            </div>
          </div>
        </div>
      </ChartTipFrame>

      {!any && <p className="text-xs text-stone-500 dark:text-stone-400">None of these were logged on the days in view.</p>}
      <div className="flex items-start gap-3 text-[0.6875rem] text-stone-600 dark:text-stone-300">
        {/* The legend stays beside the toggle; with many rhythms it wraps in its own column (owner, Dec 25 2026).
            On: colours by order on the day, with no numbers on the marks. Off: each kind's own colour (owner, Dec 25 2026). */}
        <div className="shrink-0 flex flex-col">
          <ToggleSwitch label="Sequence" on={byNumber} onToggle={() => choose({ colour: byNumber ? 'kind' : 'number' })} />
          {kinds.includes('diaper') && <ToggleSwitch label="Stool only" on={stoolOnly} onToggle={() => choose({ stoolOnly: !stoolOnly })} />}
        </div>
        {byNumber && (
          <div className="flex-1 min-w-0 min-h-9 flex flex-wrap items-center content-center gap-x-2.5 gap-y-1">
            {kinds.map((k) => {
              const steps = cfg.sequenceSteps[k];
              return (
                <span key={k} role="img" aria-label={`${kindLabel(k)}: light for the first of the day, darkest from number ${steps}`} className="flex items-center gap-1">
                  {kindLabel(k)}
                  <span className="font-mono">1</span>
                  <span className="flex rounded-xs overflow-hidden">
                    {Array.from({ length: steps }, (_, i) => (
                      <span key={i} className="w-1.5 h-2.5" style={{ background: sequenceColour(k, i + 1) }} />
                    ))}
                  </span>
                  <span className="font-mono">{steps}+</span>
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
        {byNumber && <span>Light = first of the day, darker = later</span>}
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-2 rounded-xs bg-slate-500/25 dark:bg-slate-400/30" aria-hidden="true" />
          {`Night, ${nightRangeText(dayTimes)}`}
        </span>
        {axis === 'day' && <span>Days since birth</span>}
        {byWeekday && <span>{weekday.weeks === 1 ? 'The last 7 days' : `Last ${weekday.weeks} weeks side by side, newest on the right`}</span>}
        {kinds.includes('milk') && <span>Milk dot size = volume, feeds within {feedMergeGapMin()} min are one dot, band = same feed number each day</span>}
        {kinds.includes('diaper') && <span>{stoolOnly ? 'Stool' : 'Diaper'} size = load, outline = stool colour</span>}
        {[...marksByDay.values()].some((day) => day.some((m) => m.warning)) && <span>Red ring = pale, red or black stool</span>}
        {todayX !== null && end === today && <span>Red line = now</span>}
        {kinds.length > 1 && <span>The rhythm switched on last is on top</span>}
        <span>Pinch sideways for days, up and down for hours</span>
        <span>{rhythmEdit ? 'Tap a mark for details and Edit' : 'Tap a mark for details'}</span>
      </div>
    </div>
  );
};
