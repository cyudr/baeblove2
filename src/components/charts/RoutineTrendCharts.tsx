import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import { careToday, feedMergeGapMin } from '../../lib/dayTimes';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeedPartSwitch } from '../common/FeedPartSwitch';
import { RangeToggle, RhythmDatePicker, RhythmRangeContext } from '../views/routine/RhythmViews';
import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { chartRangeStart } from '../../lib/historyWindow';
import type { FeedPart } from '../../lib/feedingStage';
import { Calendar, Droplets } from 'lucide-react';
import type { BabyMeasurement, ChildProfile, GrowthRecord, MealRecord, RoutineRecord } from '../../types';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';
import {
  buildDailyRoutineBucketMap,
  buildDailyWeightResolver,
  computeNextFeedRecommendation,
  DEFAULT_MILK_FORMULA,
  type DailySpanOption,
  type NextFeedRecommendation,
  type ResolvedDailyWeight,
  type RoutineInterpretation,
} from '../../utils/careInterpreter';
import { formatDateWords } from '../../utils/formatDate';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { LoggedFeedPicker, PlannedFeedModal } from './MilkBarEditModals';
import {
  countFeedsLeftToday,
  nextDayYmd,
} from '../../utils/milkPlan';
import { DiaperOutputTrendChart } from './routine/DiaperOutputTrendChart';
import { FeedingVolumeTrendChart } from './routine/FeedingVolumeTrendChart';
import { MovingMealsChart, MovingMilkChart } from './routine/MovingFeedCharts';
import { MilkDayPanel, type PlannedFeedPick } from './routine/MilkDayPanel';
import { RoutineIntervalTrendChart } from './routine/RoutineIntervalTrendChart';
import {
  ChartControls,
  formatMilkCardDateLabel,
  shiftLocalYMD,
  useChartControlState,
} from './routine/routineChartShared';

// The charts live in ./routine/; re-exported here so existing imports keep working.
export { FeedingVolumeTrendChart } from './routine/FeedingVolumeTrendChart';
export { DiaperOutputTrendChart } from './routine/DiaperOutputTrendChart';
export { RoutineIntervalTrendChart } from './routine/RoutineIntervalTrendChart';
export { ChartControls, useChartControlState, type SharedChartControls } from './routine/routineChartShared';
export type { PlannedFeedPick } from './routine/MilkDayPanel';

/** Feed holds milk and meals, with a Milk / Meals / Both switch while the baby has both. */
type TrendTab = 'day' | 'align' | 'feed' | 'diapers' | 'sleep' | 'medicine' | 'gaps';
const TREND_TABS: Array<{ value: TrendTab; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'align', label: 'Align' },
  { value: 'feed', label: 'Feed' },
  { value: 'diapers', label: 'Diapers' },
  { value: 'sleep', label: 'Sleep' },
  { value: 'medicine', label: 'Medicine' },
  { value: 'gaps', label: 'Gaps' },
];

interface RoutineSummaryAndChartsGridProps {
  records: RoutineRecord[];
  routineInsights: RoutineInterpretation;
  profile?: ChildProfile;
  growthRecords?: GrowthRecord[];
  babyMeasurements?: BabyMeasurement[];
  feedsPerDay?: number;
  nextFeedRecommendation?: NextFeedRecommendation | null;
  /**
   * Optional controls rendered under the Milk Intake card header (weight basis, prep & formula buttons).
   * Gets the weight behind the shown day's target when a past day is in view; undefined on today and
   * tomorrow (the current weight), null when the past day has no weight.
   */
  milkSuggestionSlot?: (pastDayWeight: ResolvedDailyWeight | null | undefined, pastDay: string | null) => React.ReactNode;
  /**
   * Extra Rhythms tabs drawn by the Routine tab (see routine/RhythmViews.tsx): the day timeline
   * and the sleep, meals and medicine charts. A tab is shown only when its slot is given.
   */
  daySlot?: React.ReactNode;
  /** Time of day against days (Align). */
  alignSlot?: React.ReactNode;
  sleepSlot?: React.ReactNode;
  mealsSlot?: React.ReactNode;
  medicineSlot?: React.ReactNode;
  /** Meals for the moving 24-hour solid food chart (Feed, Both). */
  meals?: MealRecord[];
  /** Feeding stage parts (src/lib/feedingStage.ts). Without milk the Milk intake card is hidden. */
  feedParts?: { milk: boolean; meal: boolean };
  /**
   * Which card to draw: both side by side (default), only the Milk intake card or only Rhythms.
   * The Routine tab draws the Milk intake card under the sleep timer and Rhythms further down.
   */
  part?: 'all' | 'milk' | 'rhythms';
  /** Tap a logged slice of the Milk intake bar: open that feed log for editing. */
  onEditFeedRecord?: (row: RoutineRecord) => void;
  /** Log a feed that was given, from a planned feed's pop-up. */
  onLogGivenFeed?: (given: { atMs: number | null; ml: number | null }) => void;
}

export const RoutineSummaryAndChartsGrid: React.FC<RoutineSummaryAndChartsGridProps> = ({
  records,
  routineInsights,
  profile,
  growthRecords = [],
  babyMeasurements = [],
  feedsPerDay = DEFAULT_MILK_FORMULA.feedsPerDay,
  nextFeedRecommendation,
  milkSuggestionSlot,
  daySlot,
  alignSlot,
  sleepSlot,
  mealsSlot,
  medicineSlot,
  meals,
  feedParts,
  part = 'all',
  onEditFeedRecord,
  onLogGivenFeed,
}) => {
  const showMilk = feedParts?.milk ?? true;
  // Tap the Milk intake bar: logged slices open the feed log, planned slices change the plan.
  const planEditsByDay = useMilkPlanEdits(profile?.id);
  const [plannedPick, setPlannedPick] = useState<PlannedFeedPick | null>(null);
  const [loggedPickRows, setLoggedPickRows] = useState<RoutineRecord[] | null>(null);
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const onEditFeedRef = useRef(onEditFeedRecord);
  onEditFeedRef.current = onEditFeedRecord;
  const handlePickLoggedFeed = useCallback((entry: { recordIds?: number[] }) => {
    const ids = new Set((entry.recordIds ?? []).filter((id) => id > 0));
    const rows = recordsRef.current
      .filter((r) => ids.has(r.id))
      .sort((a, b) => `${a.date ?? ''} ${a.time ?? ''}`.localeCompare(`${b.date ?? ''} ${b.time ?? ''}`) || a.id - b.id);
    if (rows.length === 0 || !onEditFeedRef.current) return;
    if (rows.length === 1) onEditFeedRef.current(rows[0]);
    else setLoggedPickRows(rows);
  }, []);
  const handlePickPlannedFeed = useCallback((pick: PlannedFeedPick) => setPlannedPick(pick), []);
  const closePlannedPick = useCallback(() => setPlannedPick(null), []);
  const closeLoggedPick = useCallback(() => setLoggedPickRows(null), []);
  const showMeals = Boolean(mealsSlot) && (feedParts?.meal ?? true);
  const [feedView, setFeedView] = useState<FeedPart>('both');
  const feedShowsMilk = showMilk && (!showMeals || feedView !== 'meal');
  const feedShowsMeals = showMeals && (!showMilk || feedView !== 'milk');
  // Moving 24-hour milk is always in Feed (owner, Dec 30 2026), whichever part is picked and also when
  // there is no Milk / Meals / Both switch. Both adds only the moving solid food (owner, Dec 22 2026);
  // the daily charts are under Milk and Meals.
  const feedShowsBoth = feedShowsMilk && feedShowsMeals;
  const focusDate = routineInsights.todayBucket.date;
  const todayStr = careToday();
  // One day past today shows the next-day forecast (src/utils/milkForecast.ts).
  const forecastDate = shiftLocalYMD(todayStr, 1);
  const maxSelectableMilkDate = focusDate > forecastDate ? focusDate : forecastDate;
  const birthDate =
    profile?.type === 'baby' && profile.dateOfEvent ? profile.dateOfEvent.slice(0, 10) : null;

  const routineBucketMap = useMemo(() => buildDailyRoutineBucketMap(records), [records]);

  const minSelectableMilkDate = useMemo(() => {
    let earliest: string | null = birthDate;
    for (const dateKey of routineBucketMap.keys()) {
      if (!earliest || dateKey < earliest) {
        earliest = dateKey;
      }
    }
    return earliest;
  }, [birthDate, routineBucketMap]);

  // Milk intake day strip (owner, Dec 18 2026): every day sits side by side in a sideways scroller
  // that moves freely; the header shows the day that fills most of the card.
  const stripCfg = APP_CONFIG.charts.milkIntakeStrip;
  const milkDates = useMemo(() => {
    let first = minSelectableMilkDate && minSelectableMilkDate < focusDate ? minSelectableMilkDate : shiftLocalYMD(focusDate, -6);
    const floor = shiftLocalYMD(maxSelectableMilkDate, -(stripCfg.maxDays - 1));
    if (first < floor) first = floor;
    const out: string[] = [];
    for (let d = first; d <= maxSelectableMilkDate && out.length < stripCfg.maxDays; d = shiftLocalYMD(d, 1)) out.push(d);
    return out;
  }, [minSelectableMilkDate, focusDate, maxSelectableMilkDate, stripCfg.maxDays]);

  // Opens on today, also before the records have loaded or when nothing was logged lately (owner, Dec 31 2026).
  const [visibleMilkDate, setVisibleMilkDate] = useState<string>(todayStr);
  const milkDateInputRef = useRef<HTMLInputElement | null>(null);
  const milkStripRef = useRef<HTMLDivElement | null>(null);
  const visibleMilkIdx = Math.max(0, milkDates.indexOf(visibleMilkDate));
  const isViewingToday = visibleMilkDate === todayStr;
  // Days before the loaded history window need their older rows (src/hooks/useHistoryNeed.ts).
  useHistoryNeed(visibleMilkDate < todayStr ? shiftLocalYMD(visibleMilkDate, -stripCfg.renderNearbyDays) : null);

  /** Width of a day when the strip was last lined up: its scroll position only means a day at this width. */
  const milkDayWidth = useRef(0);
  const scrollToMilkDate = (date: string, smooth: boolean) => {
    const strip = milkStripRef.current;
    const idx = milkDates.indexOf(date);
    const el = idx >= 0 ? (strip?.children[idx] as HTMLElement | undefined) : undefined;
    if (!strip || !el) return;
    const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
    milkDayWidth.current = el.offsetWidth;
    const far = Math.abs(idx - milkDates.indexOf(visibleMilkDate)) > stripCfg.smoothJumpMaxDays;
    strip.scrollTo({ left: el.offsetLeft - pad, behavior: smooth && !far ? 'smooth' : 'auto' });
    if (!smooth || far) setVisibleMilkDate(date);
  };

  // The day whose panel covers the largest share of the visible strip.
  const milkScrollFrame = useRef<number | null>(null);
  // Read when the frame runs: older days may have been added in front since the scroll.
  const milkDatesRef = useRef(milkDates);
  milkDatesRef.current = milkDates;
  const handleMilkStripScroll = () => {
    if (milkScrollFrame.current !== null) return;
    milkScrollFrame.current = requestAnimationFrame(() => {
      milkScrollFrame.current = null;
      const strip = milkStripRef.current;
      if (!strip || strip.clientWidth === 0 || strip.children.length === 0) return;
      const width = (strip.children[0] as HTMLElement).offsetWidth || 1;
      // Turning the phone also scrolls the strip, sometimes before the new width was noticed below.
      // That scroll is not the person's: keep the day instead of reading another one from it.
      if (width !== milkDayWidth.current) {
        milkDayWidth.current = width;
        scrollToMilkDateRef.current(visibleMilkDateRef.current, false);
        return;
      }
      const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
      const v0 = strip.scrollLeft;
      const v1 = v0 + strip.clientWidth;
      const guess = Math.floor((v0 - pad) / width);
      let best = -1;
      let bestVisible = -1;
      for (let i = Math.max(0, guess - 1); i <= Math.min(strip.children.length - 1, guess + 2); i += 1) {
        const el = strip.children[i] as HTMLElement;
        const seen = Math.min(el.offsetLeft + el.offsetWidth, v1) - Math.max(el.offsetLeft, v0);
        if (seen > bestVisible) {
          bestVisible = seen;
          best = i;
        }
      }
      const shown = milkDatesRef.current[best];
      if (shown) setVisibleMilkDate(shown);
    });
  };
  useEffect(() => () => {
    if (milkScrollFrame.current !== null) cancelAnimationFrame(milkScrollFrame.current);
  }, []);

  // Keep the same day in view when days are added before it (older history arrives).
  const visibleMilkDateRef = useRef(visibleMilkDate);
  visibleMilkDateRef.current = visibleMilkDate;
  useLayoutEffect(() => {
    scrollToMilkDate(visibleMilkDateRef.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milkDates, showMilk]);
  // A new child profile opens on today.
  useLayoutEffect(() => {
    scrollToMilkDate(todayStr, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);
  // Past the daily breakpoint the card moves on to the new day, unless another day was chosen.
  const lastTodayRef = useRef(todayStr);
  useLayoutEffect(() => {
    if (visibleMilkDateRef.current === lastTodayRef.current) scrollToMilkDate(todayStr, false);
    lastTodayRef.current = todayStr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayStr]);
  // Every day is as wide as the card, so a new width (phone turned, text size changed) would leave
  // the strip on another day: line the same day up again.
  const scrollToMilkDateRef = useRef(scrollToMilkDate);
  scrollToMilkDateRef.current = scrollToMilkDate;
  useEffect(() => {
    const day = milkStripRef.current?.children[0] as HTMLElement | undefined;
    if (!day || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const width = day.offsetWidth;
      if (width > 0 && width !== milkDayWidth.current) scrollToMilkDateRef.current(visibleMilkDateRef.current, false);
    });
    ro.observe(day);
    return () => ro.disconnect();
  }, [milkDates, showMilk]);
  // Back in the app after a while: today again, whichever day was left open.
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const awayMs = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (awayMs >= stripCfg.backToTodayAfterMs) scrollToMilkDateRef.current(careToday(), false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stripCfg.backToTodayAfterMs]);

  const handleJumpMilkDate = (pickedDate: string) => {
    if (!pickedDate || !/^\d{4}-\d{2}-\d{2}$/.test(pickedDate)) return;
    let clamped = pickedDate;
    if (clamped > maxSelectableMilkDate) clamped = maxSelectableMilkDate;
    if (clamped < milkDates[0]) clamped = milkDates[0];
    scrollToMilkDate(clamped, true);
  };

  // Mouse drag on laptops (touch and trackpads scroll natively).
  const milkDrag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const handleMilkPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !milkStripRef.current) return;
    milkDrag.current = { x: e.clientX, left: milkStripRef.current.scrollLeft, moved: false };
  };
  const handleMilkPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = milkDrag.current;
    const strip = milkStripRef.current;
    if (!drag || !strip) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    if (!drag.moved) strip.setPointerCapture(e.pointerId);
    drag.moved = true;
    strip.scrollLeft = drag.left - dx;
  };
  const milkDragEndedAt = useRef(0);
  const handleMilkPointerUp = () => {
    if (milkDrag.current?.moved) milkDragEndedAt.current = Date.now();
    milkDrag.current = null;
  };
  // A mouse drag through the strip ends with a click: it must not open a feed.
  const handleMilkClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - milkDragEndedAt.current < 300) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  // Tallest the totals block has been at this width: kept as its minimum height (owner, Dec 18 2026).
  const milkTopInnerRef = useRef<HTMLDivElement | null>(null);
  const [milkTopMinHeight, setMilkTopMinHeight] = useState(0);
  useEffect(() => {
    const el = milkTopInnerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight;
      if (el.offsetWidth !== width) {
        width = el.offsetWidth;
        setMilkTopMinHeight(h);
      } else {
        setMilkTopMinHeight((prev) => (h > prev ? h : prev));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showMilk]);
  useEffect(() => {
    setMilkTopMinHeight(0);
  }, [profile?.id]);

  // A short row of day marks under the header: where you are, tap one to go there.
  const rulerDates = useMemo(() => {
    const n = Math.min(stripCfg.rulerDays, milkDates.length);
    const end = Math.min(milkDates.length - 1, Math.max(n - 1, visibleMilkIdx + Math.floor(n / 2)));
    return milkDates.slice(end - n + 1, end + 1);
  }, [milkDates, visibleMilkIdx, stripCfg.rulerDays]);

  const { activeGrowthFormulaConfig, dayTimes } = useApp();

  const resolveWeightForDate = useMemo(
    () =>
      buildDailyWeightResolver(
        growthRecords,
        babyMeasurements,
        profile,
        activeGrowthFormulaConfig
      ),
    [growthRecords, babyMeasurements, profile, activeGrowthFormulaConfig]
  );

  const targetFeedCadenceHours =
    Number.isFinite(feedsPerDay) && feedsPerDay > 0 ? 24 / feedsPerDay : null;
  const [chosenTrendTab, setTrendTab] = useState<TrendTab | null>(null);
  const trendSlots: Partial<Record<TrendTab, React.ReactNode>> = { day: daySlot, align: alignSlot, sleep: sleepSlot, medicine: medicineSlot };
  const trendTabs = TREND_TABS.filter((t) => !(t.value in trendSlots) || Boolean(trendSlots[t.value]));
  // Opens on the day timeline when the Routine tab provides it.
  // Keep the chosen tab fully in view when the one-row tab strip scrolls sideways on a narrow phone.
  const trendTabListRef = useRef<HTMLDivElement | null>(null);
  const trendTab: TrendTab =
    chosenTrendTab && trendTabs.some((t) => t.value === chosenTrendTab) ? chosenTrendTab : daySlot ? 'day' : 'feed';
  useEffect(() => {
    const list = trendTabListRef.current;
    const tab = list?.querySelector<HTMLElement>('[data-active]');
    if (!list || !tab) return;
    const left = tab.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft) list.scrollTo({ left: Math.max(0, left - 4), behavior: 'smooth' });
    else if (left + tab.offsetWidth > list.scrollLeft + list.clientWidth)
      list.scrollTo({ left: left + tab.offsetWidth - list.clientWidth + 4, behavior: 'smooth' });
  }, [trendTab]);
  const trendControls = useChartControlState();
  // Sleep, meals and medicine share the milk, diaper and gap charts' daily window (7, 14 or 30 days).
  const sharedDays = typeof trendControls.dailySpan === 'number' ? trendControls.dailySpan : 30;
  const setSharedDays = (d: number) => {
    trendControls.onGranularityChange('daily');
    trendControls.onDailySpanChange(d as DailySpanOption);
  };
  // The Meals part has only the daily window buttons, so the milk chart above it stays daily too.
  const mealsViewControls = { ...trendControls, granularity: 'daily' as const, dailySpan: sharedDays as DailySpanOption };
  // Rhythms date selector (owner, Dec 2026): the Day tab shows this day and every chart ends on it.
  // null = today, so the card follows the clock past the daily breakpoint.
  const [rhythmPickedDate, setRhythmPickedDate] = useState<string | null>(null);
  useEffect(() => {
    setRhythmPickedDate(null);
  }, [profile?.id]);
  const rhythmDate = rhythmPickedDate && rhythmPickedDate < todayStr ? rhythmPickedDate : todayStr;
  const setRhythmDate = (d: string) => setRhythmPickedDate(d >= todayStr ? null : d);
  // Before today the charts end on the chosen day; on today they keep their usual end (focusDate).
  const rhythmEndDate = rhythmDate < todayStr ? rhythmDate : undefined;
  // A past day chosen in the date selector: the charts end there, so they start earlier too.
  useHistoryNeed(
    rhythmEndDate
      ? chartRangeStart(
          trendControls.granularity,
          trendControls.dailySpan,
          trendControls.weeklySpan,
          trendControls.monthlySpan,
          rhythmEndDate
        )
      : null
  );
  // Pinch zoom per chart (owner, Dec 18 2026); a span pill, another child or another window starts it afresh.
  const [rhythmZooms, setRhythmZooms] = useState<Record<string, number>>({});
  const zoomKey = trendTab === 'day' ? 'day' : `${trendTab}:${trendControls.granularity}`;
  useEffect(() => {
    setRhythmZooms({});
  }, [profile?.id, trendControls.granularity, trendControls.dailySpan, trendControls.weeklySpan, trendControls.monthlySpan]);
  const rhythmRange = {
    days: sharedDays,
    setDays: setSharedDays,
    date: rhythmDate,
    setDate: setRhythmDate,
    min: birthDate,
    zoom: rhythmZooms[zoomKey] ?? 1,
    setZoom: (z: number) => setRhythmZooms((prev) => ({ ...prev, [zoomKey]: z })),
  };

  const resolvedNextFeed = useMemo(() => {
    if (nextFeedRecommendation !== undefined) return nextFeedRecommendation;
    return computeNextFeedRecommendation(
      records,
      routineInsights.recommendedFeedMl,
      feedsPerDay,
      new Date(),
      {
        dailyTargetMl: routineInsights.estimatedTargetMl,
        ageDays: routineInsights.focusAgeDays,
        perFeedMinMl: routineInsights.perFeedMinMl,
        perFeedMaxMl: routineInsights.perFeedMaxMl,
        breastfeedsCount: routineInsights.breastfeedsCountForNextFeed,
      }
    );
  }, [
    nextFeedRecommendation,
    records,
    routineInsights.recommendedFeedMl,
    routineInsights.estimatedTargetMl,
    routineInsights.breastfeedsCountForNextFeed,
    feedsPerDay,
    dayTimes,
  ]);

  // Remaining feeds are projected only on today, and only those that still fit before the day ends.
  const feedsLeftToday = useMemo(() => countFeedsLeftToday(resolvedNextFeed, todayStr), [resolvedNextFeed, todayStr]);

  return (
    <div className={part === 'all' ? 'grid grid-cols-1 lg:grid-cols-2 gap-3.5' : undefined}>
      {/* Milk intake summary card (hidden once the baby has meals only) */}
      {part !== 'rhythms' && (
      <div className={`bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs flex-col justify-between transition-colors ${showMilk ? 'flex' : 'hidden'}`}>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-stone-700 dark:text-stone-200">
            <span className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Milk intake</span>
            </span>

            {/* Date of the day filling most of the card, and Today / Tomorrow */}
            <div className="flex items-center gap-1">
              {isViewingToday ? (
                <button
                  type="button"
                  onClick={() => scrollToMilkDate(forecastDate, true)}
                  className="px-2.5 h-10 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors cursor-pointer touch-manipulation"
                  title="Show the forecast for tomorrow"
                >
                  Tomorrow
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => scrollToMilkDate(todayStr, true)}
                  className="px-2.5 h-10 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer touch-manipulation"
                  title="Return to today"
                >
                  Today
                </button>
              )}

              <label
                title={`Jump to date (${visibleMilkDate})`}
                onClick={() => {
                  const el = milkDateInputRef.current;
                  if (el && typeof el.showPicker === 'function') {
                    try {
                      el.showPicker();
                    } catch {
                      // Fallback to native input click
                    }
                  }
                }}
                className="relative inline-flex items-center justify-center gap-1.5 px-3 h-10 min-w-32 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-700 transition-colors cursor-pointer select-none"
              >
                <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span aria-live="polite">{formatMilkCardDateLabel(visibleMilkDate, todayStr)}</span>
                <input
                  ref={milkDateInputRef}
                  type="date"
                  value={visibleMilkDate}
                  min={milkDates[0]}
                  max={maxSelectableMilkDate}
                  onChange={(e) => handleJumpMilkDate(e.target.value)}
                  aria-label="Jump to milk intake date"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {milkSuggestionSlot?.(visibleMilkDate < todayStr && visibleMilkDate !== focusDate ? resolveWeightForDate(visibleMilkDate) : undefined, visibleMilkDate < todayStr && visibleMilkDate !== focusDate ? visibleMilkDate : null)}

          {/* Totals for the day the bar below mostly shows; they stay still while the bar scrolls.
              The box never shrinks while scrolling, so the bar strip below does not jump. */}
          <div style={{ minHeight: milkTopMinHeight || undefined }}>
            <div ref={milkTopInnerRef}>
              <MilkDayPanel
                part="top"
                planEdits={planEditsByDay[visibleMilkDate]}
                todayPlanEdits={planEditsByDay[todayStr]}
                tomorrowPlanEdits={planEditsByDay[nextDayYmd(todayStr)]}
                activeMilkDate={visibleMilkDate}
                focusDate={focusDate}
                todayStr={todayStr}
                forecastDate={forecastDate}
                birthDate={birthDate}
                routineInsights={routineInsights}
                routineBucketMap={routineBucketMap}
                resolveWeightForDate={resolveWeightForDate}
                feedsPerDay={feedsPerDay}
                resolvedNextFeed={resolvedNextFeed}
                feedsLeftToday={feedsLeftToday}
              />
            </div>
          </div>
        </div>

        {/* Day marks and the sideways bar strip (owner, Dec 18 2026: only the bar scrolls) */}
        <div className="mt-4 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-end gap-0.5 mt-1" role="group" aria-label="Days">
            {rulerDates.map((d) => {
              const on = d === visibleMilkDate;
              const forecast = d === forecastDate;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => scrollToMilkDate(d, true)}
                  aria-label={`Show ${forecast ? 'the forecast for ' : ''}${formatDateWords(d)}`}
                  aria-current={on ? 'date' : undefined}
                  className="flex-1 h-4 flex items-end cursor-pointer touch-manipulation"
                >
                  <span
                    className={`block w-full rounded-full transition-all ${on ? 'h-1.5' : 'h-1'} ${
                      forecast
                        ? on
                          ? 'bg-sky-500 dark:bg-sky-400'
                          : 'bg-sky-400/40 dark:bg-sky-400/40'
                        : on
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-stone-200 dark:bg-stone-700'
                    }`}
                  />
                </button>
              );
            })}
          </div>

        {/* Day strip: swipe the bar sideways through the days; the header and totals follow the day filling most of it */}
        <div className="relative -mx-5">
          <div
            ref={milkStripRef}
            onScroll={handleMilkStripScroll}
            onPointerDown={handleMilkPointerDown}
            onPointerMove={handleMilkPointerMove}
            onPointerUp={handleMilkPointerUp}
            onPointerCancel={handleMilkPointerUp}
            onClickCapture={handleMilkClickCapture}
            role="group"
            aria-label="Milk intake by day. Scroll sideways for other days. Tap a feed to edit it."
            className="relative flex overflow-x-auto overscroll-x-contain scrollbar-none px-5 select-none"
          >
            {milkDates.map((d, i) => (
              <section
                key={d}
                aria-label={formatDateWords(d)}
                className="relative shrink-0 basis-[calc(100%-1.5rem)] min-w-0"
              >
                {/* Date line where one day's bar meets the next */}
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-stone-400 dark:bg-stone-500 z-30"
                  />
                )}
                {Math.abs(i - visibleMilkIdx) <= stripCfg.renderNearbyDays ? (
                  <MilkDayPanel
                    part="bar"
                    roundLeft={i === 0}
                    planEdits={planEditsByDay[d]}
                    todayPlanEdits={planEditsByDay[todayStr]}
                    tomorrowPlanEdits={planEditsByDay[nextDayYmd(todayStr)]}
                    onPickLoggedFeed={onEditFeedRecord ? handlePickLoggedFeed : undefined}
                    onPickPlannedFeed={profile?.id ? handlePickPlannedFeed : undefined}
                    activeMilkDate={d}
                    focusDate={focusDate}
                    todayStr={todayStr}
                    forecastDate={forecastDate}
                    birthDate={birthDate}
                    routineInsights={routineInsights}
                    routineBucketMap={routineBucketMap}
                    resolveWeightForDate={resolveWeightForDate}
                    feedsPerDay={feedsPerDay}
                    resolvedNextFeed={resolvedNextFeed}
                    feedsLeftToday={feedsLeftToday}
                  />
                ) : null}
              </section>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-linear-to-r from-white dark:from-stone-900 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-linear-to-l from-white dark:from-stone-900 to-transparent" />
        </div>
        </div>
      </div>
      )}

      {plannedPick && profile?.id && (
        <PlannedFeedModal
          pick={plannedPick}
          profileId={profile.id}
          dayHasEdits={(planEditsByDay[plannedPick.date] ?? []).length > 0}
          recommendedFeedMl={routineInsights.recommendedFeedMl}
          onLogGiven={plannedPick.forecast ? undefined : onLogGivenFeed}
          onClose={closePlannedPick}
        />
      )}
      {loggedPickRows && (
        <LoggedFeedPicker
          rows={loggedPickRows}
          onClose={closeLoggedPick}
          onPick={(row) => {
            setLoggedPickRows(null);
            onEditFeedRef.current?.(row);
          }}
        />
      )}

      {/* Rhythms: one card, one control row, Milk / Diapers / Gaps tabs */}
      {part !== 'milk' && (
      <div id="routine-rhythms" className="scroll-mt-3 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs flex flex-col gap-3 transition-colors min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Rhythm charts</h3>
          <RhythmDatePicker date={rhythmDate} today={todayStr} min={birthDate} onChange={setRhythmDate} />
          {((trendTab === 'feed' && feedShowsMilk) || trendTab === 'gaps') && (
            <span className="basis-full text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Feeds within {feedMergeGapMin()} min count as one
            </span>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Trend metric"
          ref={trendTabListRef}
          className={SUB_TAB_TRACK}
        >
          {trendTabs.map((tab) => {
            const active = trendTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active || undefined}
                onClick={() => setTrendTab(tab.value)}
                className={subTabButton(active)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {trendTab === 'feed' && showMilk && showMeals && (
          <FeedPartSwitch label="Feed rhythm" plural value={feedView} onChange={setFeedView} />
        )}
        {/* One time window for every tab, in the same place: the milk, diaper and gap charts also
            offer weekly and monthly views; sleep, meals and medicine are daily. The Day tab steps by day. */}
        {trendTab !== 'day' &&
          ((trendTab === 'feed' && feedShowsMilk) || trendTab === 'diapers' || trendTab === 'gaps' ? (
            <ChartControls {...trendControls} />
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <RangeToggle days={sharedDays} onChange={setSharedDays} />
            </div>
          ))}
        <RhythmRangeContext.Provider value={rhythmRange}>
        {trendTab !== 'feed' && trendSlots[trendTab]}

        {trendTab === 'feed' && showMilk && (
          <MovingMilkChart
            records={records}
            controls={feedShowsMilk ? trendControls : mealsViewControls}
            estimatedTargetMl={routineInsights.estimatedTargetMl}
            targetMinMl={routineInsights.targetMinMl}
            targetMaxMl={routineInsights.targetMaxMl}
            minRateMlPerKg={routineInsights.minRateMlPerKg}
            maxRateMlPerKg={routineInsights.maxRateMlPerKg}
            effectiveTargetMlPerKg={routineInsights.effectiveTargetMlPerKg}
            birthDate={birthDate}
            resolveWeightForDate={resolveWeightForDate}
          />
        )}
        {trendTab === 'feed' && feedShowsMilk && !feedShowsBoth && (
          <FeedingVolumeTrendChart
            records={records}
            estimatedTargetMl={routineInsights.estimatedTargetMl}
            recommendedFeedMl={routineInsights.recommendedFeedMl}
            targetMinMl={routineInsights.targetMinMl}
            targetMaxMl={routineInsights.targetMaxMl}
            minRateMlPerKg={routineInsights.minRateMlPerKg}
            maxRateMlPerKg={routineInsights.maxRateMlPerKg}
            effectiveTargetMlPerKg={routineInsights.effectiveTargetMlPerKg}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            resolveWeightForDate={resolveWeightForDate}
            sharedControls={trendControls}
          />
        )}
        {trendTab === 'feed' && feedShowsBoth && meals && meals.length > 0 && (
          <MovingMealsChart meals={meals} records={records} birthDate={birthDate} controls={trendControls} />
        )}
        {trendTab === 'feed' && feedShowsMeals && !feedShowsBoth && mealsSlot}
        {trendTab === 'diapers' && (
          <DiaperOutputTrendChart
            records={records}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            sharedControls={trendControls}
          />
        )}
        {trendTab === 'gaps' && (
          <RoutineIntervalTrendChart
            records={records}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            targetFeedCadenceHours={targetFeedCadenceHours}
            sharedControls={trendControls}
          />
        )}
        </RhythmRangeContext.Provider>
      </div>
      )}
    </div>
  );
};
