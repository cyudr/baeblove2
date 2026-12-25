import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../../lib/activityTimerStore';
import type { RunningSleep } from '../../../../lib/sleepTimerStore';
import { APP_CONFIG } from '../../../../appConfig';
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
import { getAgeDaysOnDate, getRoutineRecordDate } from '../../../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../../../utils/formatDate';
import { feedMark } from '../../../../utils/timelineScale';
import { ChartTipBody, ChartTipFrame } from '../../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit } from '../../../charts/RhythmEdit';
import { KindToggle } from '../../../common/KindToggle';
import { SUB_TAB_TRACK, subTabButton } from '../../../common/subTabStyles';
import { type AlignAxis, WEEKDAYS, indexByDay, labelStep, sequenceColour, sequenceNumbers, weekdayDays, weekdayIndex } from './alignRhythmLayout';
import { useStripSetup } from './DailyBars';
import { WET, type DayItem, buildDayData, buildDayItems, diaperFill, diaperShare, toSleepSpanRows } from './dayRhythmData';
import { RhythmRangeContext, zoomedInView } from './rhythmRange';
import { DAY_MIN, type LaneKind, STOOL_WARNING_RING, firstDate, isMedicineDose, oneDecimal, shiftYmd, tinyBtn, ymd } from './rhythmShared';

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
/** Kinds with a length, drawn as bars; the others are dots on top of them. */
const BAR_KINDS: LaneKind[] = ['sleep', 'bath', 'activity'];
const ALL_KINDS: LaneKind[] = ['milk', 'meal', 'diaper', 'sleep', 'bath', 'activity', 'medicine'];
const AXES: Array<{ value: AlignAxis; label: string }> = [
  { value: 'date', label: 'Date' },
  { value: 'day', label: 'Day number' },
  { value: 'weekday', label: 'Day of week' },
];

/** Marks are coloured by which one of the day they are, or by their kind (stool colour for diapers). */
type ColourBy = 'number' | 'kind';

function readChoice(): { kinds: LaneKind[]; axis: AlignAxis; colour: ColourBy } {
  const fallback = { kinds: ['milk', 'sleep'] as LaneKind[], axis: 'date' as AlignAxis, colour: 'number' as ColourBy };
  try {
    const raw = JSON.parse(window.localStorage.getItem(cfg.storageKey) ?? 'null');
    const kinds = ALL_KINDS.filter((k) => Array.isArray(raw?.kinds) && raw.kinds.includes(k));
    return {
      kinds: kinds.length ? kinds : fallback.kinds,
      axis: AXES.some((a) => a.value === raw?.axis) ? raw.axis : fallback.axis,
      colour: raw?.colour === 'kind' ? 'kind' : fallback.colour,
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
  opacity: number;
  /** Which one of its kind that day, counted from midnight. */
  n: number;
}

/** While colour tells the number, the shape tells the kind of a dot. */
const SHAPES: Partial<Record<LaneKind, string>> = {
  diaper: 'M-0.86,-0.86H0.86V0.86H-0.86Z',
  meal: 'M0,-1.15L1.15,0L0,1.15L-1.15,0Z',
  medicine: 'M0,-1.05L1.1,0.85H-1.1Z',
};
/** Number ink that reads on every sequence colour. */
const NUMBER_INK = '#1c1917';
/** Middle of a mark's number: a bar moves it clear of the dots on top, or leaves it out (null). */
function numberY(m: Mark, day: Mark[]): number | null {
  if (m.halfW < NUMBER_MIN_HALF_W || m.y2 - m.y1 < 10.5) return null;
  const mid = (m.y1 + m.y2) / 2;
  if (m.dot) return mid;
  const clear = (at: number) => !day.some((d) => d.dot && Math.abs(d.cx - m.cx) < d.halfW + 4 && d.y1 < at + 5 && d.y2 > at - 5);
  return [mid, m.y1 + 7, m.y2 - 7].find(clear) ?? null;
}
/** Narrowest mark that has room for its number. */
const NUMBER_MIN_HALF_W = 5.4;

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
  const today = ymd(new Date());
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const id = window.setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const { displayZoom } = useApp();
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
    } catch {
      // Private browsing: the choice lasts until the tab is closed.
    }
  };
  const runningBath = runningActivities.bath ?? null;
  const runningActivity = runningActivities.activity ?? null;
  const available = useMemo(
    () =>
      ALL_KINDS.filter((k) => {
        if (k === 'meal') return showMeals;
        if (k === 'bath') return Boolean(runningBath) || activities.some((r) => activityKindOf(r) === 'bath');
        if (k === 'activity') return Boolean(runningActivity) || activities.some((r) => activityKindOf(r) === 'activity');
        return true;
      }),
    [showMeals, activities, runningBath, runningActivity]
  );
  const chosen = choice.kinds.filter((k) => available.includes(k));
  const kinds = chosen.length ? chosen : available.slice(0, 1);
  const axes = birthDate ? AXES : AXES.filter((a) => a.value !== 'day');
  const axis = axes.some((a) => a.value === choice.axis) ? choice.axis : 'date';
  const byWeekday = axis === 'weekday';
  const byNumber = choice.colour === 'number';

  // --- Size and zoom ---------------------------------------------------------------------------
  const firstLogged = useMemo(
    () =>
      firstDate([
        ...routine.map((r) => getRoutineRecordDate(r)),
        ...meals.map((m) => m.date),
        ...sleep.map((s) => s.date),
        ...activities.map((a) => a.date),
        ...medicine.filter(isMedicineDose).map((h) => h.date),
      ]),
    [routine, meals, sleep, activities, medicine]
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

  const weekday = useMemo(() => weekdayDays(end, zoomed.exact), [end, zoomed.exact]);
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
    [routine, meals, medicine, sleep, runningSleep, activities, runningSleep ? minute : 0]
  );
  const kindKey = kinds.join();
  const marksByDay = useMemo(() => {
    const dotKinds = kinds.filter((k) => !BAR_KINDS.includes(k));
    const hasBars = dotKinds.length < kinds.length;
    const barW = Math.max(1.5, Math.min(30, dayW * 0.74));
    // Several kinds of dots stand side by side once a day is wide enough for them.
    const spread = dotKinds.length > 1 && dayW / dotKinds.length >= 7 ? Math.min(byNumber ? 18 : 14, (dayW * 0.86) / dotKinds.length) : 0;
    const maxR = Math.max(1.4, Math.min(byNumber ? 9 : 7, (spread || dayW * 0.8) / 2));
    const minR = byNumber && maxR >= 6.5 ? NUMBER_MIN_HALF_W + 0.4 : Math.max(1.2, maxR * 0.45);
    const size = (share: number) => minR + (maxR - minR) * Math.min(1, Math.max(0, share));
    const out = new Map<string, Mark[]>();
    for (const { date, x } of shownDays) {
      const data = buildDayData(date, { ...dayRecords(date), runningBath, runningActivity });
      const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml));
      const cx = x + dayW / 2;
      const marks: Mark[] = [];
      const items = buildDayItems(date, data, y);
      const numbers = sequenceNumbers(items, dayRecords(date).routine);
      for (const item of items) {
        if (!kinds.includes(item.lane)) continue;
        const n = numbers.get(item.key) ?? 1;
        const colour = byNumber ? sequenceColour(n) : DATA_KINDS[item.lane].chart;
        if (BAR_KINDS.includes(item.lane)) {
          const y2 = Math.max(item.x1 + 2, item.x2);
          marks.push({ item, dot: false, cx, halfW: barW / 2, y1: item.x1, y2, fill: colour, stroke: byNumber && kinds.length - dotKinds.length > 1 ? DATA_KINDS[item.lane].chart : undefined, n, opacity: item.key.endsWith(':running') ? 0.45 : dotKinds.length ? 0.6 : 0.85 });
          continue;
        }
        const id = item.key.slice(item.key.indexOf(':') + 1);
        const at = cx + (dotKinds.indexOf(item.lane) - (dotKinds.length - 1) / 2) * spread;
        let r = size(0.6);
        let fill = colour;
        let stroke = hasBars && maxR >= 3 ? '#ffffff' : undefined;
        if (item.lane === 'diaper') {
          const d = data.diapers.find((row) => String(row.id) === id);
          if (d) {
            r = size(diaperShare(d.load));
            if (!byNumber) fill = diaperFill(d);
            stroke = d.stoolWarning ? STOOL_WARNING_RING : byNumber ? stroke : WET;
          }
        }
        if (item.lane === 'milk') {
          // As on the Day timeline: size is the amount, and a feed stretches over how long it took.
          r = size((data.feeds.find((f) => String(f.id) === id)?.ml ?? 0) / maxMl);
          const mark = feedMark(item.x1, item.x2, r);
          if (mark.kind === 'pill') {
            marks.push({ item, dot: true, cx: at, halfW: mark.height / 2, y1: mark.x, y2: mark.x + mark.width, fill, stroke, opacity: 1, n });
            continue;
          }
        }
        marks.push({ item, dot: true, cx: at, halfW: r, y1: item.x1 - r, y2: item.x1 + r, fill, stroke, opacity: 1, n });
      }
      // Long bars first, dots on top, big dots under small ones.
      marks.sort((a, b) => Number(a.dot) - Number(b.dot) || b.halfW - a.halfW);
      out.set(date, marks);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownDays, dayRecords, kindKey, byNumber, dayW, y, runningBath, runningActivity, runningBath || runningActivity ? minute : 0]);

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
  }, [kindKey, axis]);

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
  const hourMarks = Array.from({ length: 24 / hourStep + 1 }, (_, i) => i * hourStep);
  // Night runs over midnight, so it is a band at the top and one at the bottom.
  const nightBands = [
    [0, cfg.night.endHour],
    [cfg.night.startHour, 24],
  ];
  // Night is named beside the hours, half way between two of them; more than once so one shows when zoomed in.
  const nightLabels = hourMarks.slice(0, -1).map((h) => h + hourStep / 2).filter((h) => {
    const inNight = h < cfg.night.endHour || h > cfg.night.startHour;
    return inNight && (hourStep > 1 || Math.floor(h) % 2 === 0);
  });
  const drawDay = useItemCache([marksByDay]);
  const now = new Date();
  const nowY = y(now.getHours() * 60 + now.getMinutes());
  const todayX = shownDays.find((d) => d.date === today)?.x ?? null;
  const labelEvery = labelStep(slotW, axis === 'day' ? 26 : 40, axis === 'day' ? [1, 2, 5, 10, 20] : [1, 2, 7, 14, 28]);
  const dayNumber = (date: string) => getAgeDaysOnDate(date, birthDate);
  const labels = byWeekday
    ? WEEKDAYS.map((text, i) => ({ key: text, x: slotW * (i + 0.5), text, on: weekdayIndex(today) === i }))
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
              if (next.length) choose({ kinds: next });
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
        onDismiss={() => {
          setPickKey(null);
          setHoverKey(null);
        }}
        tip={
          active && activeDate ? (
            <ChartTipBody
              title={active.item.title}
              rows={[
                { label: `${formatDateWords(activeDate, { weekday: true })}${activeNumber !== null ? ` · Day ${activeNumber}` : ''}` },
                ...(byNumber ? [{ label: `${DATA_KINDS[active.item.lane].label} number ${active.n} that day`, colour: sequenceColour(active.n) }] : []),
                ...active.item.rows,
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
              {nightLabels.map((h) => (
                <text key={`night-${h}`} x={AXIS_W - 6} y={y(h * 60) + 3} fontSize="9" fontWeight="700" textAnchor="end" className="fill-slate-600 dark:fill-slate-300">
                  Night
                </text>
              ))}
              {hourMarks.map((h) => (
                <text key={h} x={AXIS_W - 6} y={y(h * 60) + 3.5} fontSize="10" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
                  {`${h}:00`}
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
              aria-label={`${kinds.map((k) => DATA_KINDS[k].label).join(', ')} by time of day, ${viewText}`}
            >
              {nightBands.map(([from, to]) => (
                <rect key={from} x={0} y={y(from * 60)} width={contentW} height={y(to * 60) - y(from * 60)} className="fill-slate-500/15 dark:fill-slate-400/20" />
              ))}
              {todayX !== null && !byWeekday && (
                <rect x={todayX + 1} y={TOP} width={Math.max(0, dayW - 2)} height={hoursH} className="fill-emerald-500/10 dark:fill-emerald-400/12" />
              )}
              {hourMarks.map((h) => (
                <line
                  key={h}
                  x1={0}
                  y1={y(h * 60)}
                  x2={contentW}
                  y2={y(h * 60)}
                  strokeWidth="1"
                  className={h % 12 === 0 ? 'stroke-stone-300 dark:stroke-stone-600' : 'stroke-stone-200 dark:stroke-stone-800'}
                />
              ))}
              {byWeekday &&
                WEEKDAYS.slice(1).map((d, i) => (
                  <line key={d} x1={slotW * (i + 1)} y1={TOP} x2={slotW * (i + 1)} y2={TOP + hoursH} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-800" />
                ))}
              {shownDays.map(({ date }) =>
                drawDay(date, null, () => (
                  <g key={date}>
                    {(marksByDay.get(date) ?? []).map((m, _, day) => {
                      const shape = byNumber && m.dot ? SHAPES[m.item.lane] : undefined;
                      const mid = (m.y1 + m.y2) / 2;
                      const paint = {
                        'data-tip-key': m.item.key,
                        fill: m.fill,
                        opacity: m.opacity,
                        stroke: m.stroke,
                        strokeWidth: m.stroke ? Math.min(1.25, m.halfW * 0.35) : undefined,
                      };
                      const numberAt = byNumber ? numberY(m, day) : null;
                      return (
                        <React.Fragment key={m.item.key}>
                          {shape ? (
                            <path {...paint} d={shape} transform={`translate(${m.cx} ${mid}) scale(${m.halfW})`} vectorEffect="non-scaling-stroke" />
                          ) : (
                            <rect
                              {...paint}
                              x={m.cx - m.halfW}
                              y={m.y1}
                              width={m.halfW * 2}
                              height={m.y2 - m.y1}
                              rx={m.dot ? m.halfW : Math.min(3, m.halfW)}
                            />
                          )}
                          {numberAt !== null && (
                            <text x={m.cx} y={numberAt + 3} fontSize="8.5" fontWeight="700" textAnchor="middle" fill={m.dot ? NUMBER_INK : undefined} className={`pointer-events-none ${m.dot ? '' : 'fill-stone-900 dark:fill-white'}`}>
                              {m.n}
                            </text>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </g>
                ))
              )}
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.6875rem] text-stone-600 dark:text-stone-300">
        {/* On: colours and numbers by order on the day. Off: each kind's own colour (owner, Dec 25 2026). */}
        <button
          type="button"
          role="switch"
          aria-checked={byNumber}
          onClick={() => choose({ colour: byNumber ? 'kind' : 'number' })}
          className="basis-full min-h-9 flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer touch-manipulation"
        >
          <span
            aria-hidden="true"
            className={`w-10 h-6 p-0.5 rounded-full flex items-center transition-colors shrink-0 ${
              byNumber ? 'bg-emerald-600 justify-end' : 'bg-stone-300 dark:bg-stone-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
          </span>
          Sequence numbers
        </button>
        {byNumber && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="img" aria-label="Colours of the first to the eighth of the day, grey for later ones">
            {[...cfg.sequenceColours, cfg.laterColour].map((colour, i, all) => (
              <span key={colour} className="flex items-center gap-1 font-mono tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: colour }} />
                {i === all.length - 1 ? `${i + 1}+` : i + 1}
              </span>
            ))}
          </div>
        )}
        {byNumber &&
          kinds.filter((k) => !BAR_KINDS.includes(k)).length > 1 &&
          kinds
            .filter((k) => !BAR_KINDS.includes(k))
            .map((k) => (
              <span key={k} className="flex items-center gap-1">
                <svg width="10" height="10" viewBox="-1.3 -1.3 2.6 2.6" className="fill-stone-500 dark:fill-stone-400" aria-hidden="true">
                  {SHAPES[k] ? <path d={SHAPES[k]} /> : <circle r="1" />}
                </svg>
                {DATA_KINDS[k].label}
              </span>
            ))}
        {/* Several kinds of bars are told apart by their outline. */}
        {byNumber &&
          kinds.filter((k) => BAR_KINDS.includes(k)).length > 1 &&
          kinds
            .filter((k) => BAR_KINDS.includes(k))
            .map((k) => (
              <span key={k} className="flex items-center gap-1">
                <span className="w-3 h-2.5 rounded-xs border-2" style={{ borderColor: DATA_KINDS[k].chart }} aria-hidden="true" />
                {DATA_KINDS[k].label}
              </span>
            ))}
      </div>
      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
        {byNumber && <span>Number = order on that day, from midnight</span>}
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-2 rounded-xs bg-slate-500/25 dark:bg-slate-400/30" aria-hidden="true" />
          {`Night, ${cfg.night.startHour}:00 to ${cfg.night.endHour}:00`}
        </span>
        {axis === 'day' && <span>Days since birth</span>}
        {byWeekday && <span>{weekday.weeks === 1 ? 'The last 7 days' : `Last ${weekday.weeks} weeks side by side, newest on the right`}</span>}
        {kinds.includes('milk') && <span>Milk dot size = volume</span>}
        {kinds.includes('diaper') && <span>{byNumber ? 'Diaper size = load' : 'Diaper dot size = load, colour = stool'}</span>}
        {todayX !== null && end === today && <span>Red line = now</span>}
        <span>Pinch sideways for days, up and down for hours</span>
        <span>{rhythmEdit ? 'Tap a mark for details and Edit' : 'Tap a mark for details'}</span>
      </div>
    </div>
  );
};
