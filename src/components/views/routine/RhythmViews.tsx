import React, { useEffect, useMemo, useState } from 'react';
import { useHistoryNeed } from '../../../hooks/useHistoryNeed';
import { useHorizontalSwipe } from '../../../hooks/useHorizontalSwipe';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../types';
import type { RunningActivity, TimedActivityKind } from '../../../lib/activityTimerStore';
import { activityKindOf, activitySpan, activityTitle } from '../../../utils/activitySummary';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import { useElementWidth } from '../../../hooks/useElementWidth';
import { timelineDotScale } from '../../../utils/timelineScale';
import { formatSleepMinutes, getSleepSpans } from '../../../utils/sleepSummary';
import {
  formatDiaperLoadText,
  formatStoolWord,
  getRoutineRecordDate,
  isStoolWarning,
  parseDiaperLoadCount,
  parseStoolValue,
} from '../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../appConfig';
import type { RunningSleep } from '../../../lib/sleepTimerStore';
import { formatChartDay, formatDateWords } from '../../../utils/formatDate';
import { ChartTipBody, ChartTipFrame } from '../../charts/ChartTip';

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
  // Inside the Rhythms card the day comes from the card's date selector; elsewhere it has its own arrows.
  const shared = useRhythmDate();
  const [ownDate, setOwnDate] = useState(today);
  const [date, setDate] = shared ?? [ownDate, setOwnDate];
  // An old day may be before the recent history loaded at start.
  useHistoryNeed(date < today ? date : null);
  const [focus, setFocus] = useState<LaneKind | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [pickKey, setPickKey] = useState<string | null>(null);
  const activeKey = hoverKey ?? pickKey;
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  // Swipe sideways to change day (round 3 review, P5): left = next day, right = previous day.
  const swipe = useHorizontalSwipe(
    () => {
      if (date < today) setDate(shiftYmd(date, 1));
    },
    () => setDate(shiftYmd(date, -1))
  );
  useEffect(() => {
    setPickKey(null);
    setHoverKey(null);
  }, [date]);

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
  const LABEL_W = 52;
  const PAD_R = 6;
  const LANE_H = 30;
  const TRACK_H = 6;
  const TOP = 6;
  const trackW = Math.max(120, W - LABEL_W - PAD_R);
  const x = (min: number) => LABEL_W + (min / DAY_MIN) * trackW;
  const laneY = (i: number) => TOP + i * LANE_H + LANE_H / 2;
  const H = TOP + lanes.length * LANE_H + 18;

  const data = useMemo(() => {
    const dayStart = new Date(`${date}T00:00`).getTime();
    const dayEnd = dayStart + DAY_MS;
    const dayRoutine = routine.filter((r) => getRoutineRecordDate(r) === date);
    const feeds = dayRoutine
      .filter(isFeed)
      .map((r) => ({
        id: r.id,
        min: clockMin(r.time),
        ml: (r.emb_mL ?? 0) + (r.formula_mL ?? 0),
        ebm: r.emb_mL ?? 0,
        formula: r.formula_mL ?? 0,
        durationMin: r.feed_duration_min ?? 0,
        time: (r.time ?? '').slice(0, 5),
        by: r.name ?? '',
        remark: r.remark ?? '',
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
      }))
      .filter((d): d is typeof d & { min: number } => d.min !== null);
    const dayMeals = meals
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
      }))
      .filter((m): m is typeof m & { min: number } => m.min !== null);
    const doses = medicine
      .filter((h) => isMedicineDose(h) && h.date === date)
      .map((h) => ({
        id: h.id,
        min: clockMin(h.time),
        time: (h.time ?? '').slice(0, 5),
        name: (h.medicine ?? '').trim(),
        dose: h.dose !== null && h.dose !== undefined ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : '',
        what: [h.medicine ?? '', h.dose !== null && h.dose !== undefined ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : ''].filter(Boolean).join(' '),
      }))
      .filter((d): d is typeof d & { min: number } => d.min !== null);
    const now = Date.now();
    const spans = getSleepSpans(sleep).map((s) => ({
      id: String(s.record.id),
      start: s.span.start,
      end: s.span.end,
      running: false,
      night: s.record.sleep_type === 'night',
    }));
    if (runningSleep) spans.push({ id: 'running', start: runningSleep.startMs, end: now, running: true, night: runningSleep.type === 'night' });
    const sleeps = spans
      .map((s) => ({ ...s, from: Math.max(s.start, dayStart), to: Math.min(s.end, dayEnd) }))
      .filter((s) => s.to > s.from)
      .map((s) => ({ ...s, fromMin: (s.from - dayStart) / 60_000, toMin: (s.to - dayStart) / 60_000 }));
    const sleepMin = sleeps.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
    const totalMl = feeds.reduce((a, f) => a + f.ml, 0);
    const barsFor = (kind: TimedActivityKind, running: RunningActivity | null) => {
      const list = activities
        .filter((r) => activityKindOf(r) === kind)
        .map((r) => ({ r, span: activitySpan(r) }))
        .filter((x): x is { r: ActivityRecord; span: { start: number; end: number } } => x.span !== null)
        .map(({ r, span }) => ({ id: String(r.id), start: span.start, end: span.end, running: false, what: activityTitle(r) }));
      if (running) {
        list.push({ id: 'running', start: running.startMs, end: now, running: true, what: running.activity || DATA_KINDS[kind].label });
      }
      return list
        .map((s) => ({ ...s, from: Math.max(s.start, dayStart), to: Math.min(s.end, dayEnd) }))
        .filter((s) => s.to > s.from)
        .map((s) => ({ ...s, fromMin: (s.from - dayStart) / 60_000, toMin: (s.to - dayStart) / 60_000 }));
    };
    const baths = barsFor('bath', runningBath);
    const acts = barsFor('activity', runningActivity);
    const activityMin = acts.reduce((a, s) => a + (s.toMin - s.fromMin), 0);
    return { feeds, diapers, dayMeals, doses, sleeps, sleepMin, totalMl, baths, acts, activityMin };
  }, [routine, meals, sleep, medicine, runningSleep, activities, runningBath, runningActivity, date]);

  const nowMin = date === today ? new Date().getHours() * 60 + new Date().getMinutes() : null;
  const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml));
  const feedDots = timelineDotScale(trackW, TRACK_H, data.feeds.map((f) => x(f.min)));
  const mealDots = timelineDotScale(trackW, TRACK_H, data.dayMeals.map((m) => x(m.min)));
  // Diaper dots get the full size range (up to 1.5 times the bar) so the load is easy to read.
  const diaperDots = timelineDotScale(trackW, TRACK_H, data.diapers.map((d) => x(d.min)), { maxR: TRACK_H * 1.5 });
  // Diaper dot: size follows the load (x1 smallest, full size at chartFullSizeLoad); a dirty
  // diaper is filled with its stool colour when one was logged.
  const diaperShare = (load: number) => Math.min(1, load / Math.max(1, APP_CONFIG.diaper.chartFullSizeLoad));
  // Any logged stool colour wins; a wet diaper is diaper blue; stool with no colour logged is grey.
  const diaperFill = (d: { dirty: boolean; stoolColour: string | null }) =>
    d.stoolColour ?? (d.dirty ? APP_CONFIG.diaper.stoolUnknownChartColour : DATA_KINDS.diaper.chart);
  const anyStoolNoColour = data.diapers.some((d) => d.dirty && !d.stoolColour);
  const dayStools = Array.from(
    new Map(
      data.diapers
        .filter((d) => d.stoolColour && d.stool)
        .map((d) => [d.stool, { colour: d.stoolColour as string, warning: d.stoolWarning, code: d.stoolCode }]),
    ),
  ).sort(([, a], [, b]) => stoolOrder(a.code) - stoolOrder(b.code));
  const doseDots = timelineDotScale(trackW, TRACK_H, data.doses.map((d) => x(d.min)));
  const faded = (k: LaneKind) => (focus !== null && focus !== k ? 0.25 : 1);

  const totals: Record<LaneKind, string> = {
    milk: data.feeds.length ? `${data.totalMl} mL (${data.feeds.length})` : '0',
    meal: String(data.dayMeals.length),
    diaper: String(data.diapers.length),
    sleep: data.sleepMin > 0 ? formatSleepMinutes(data.sleepMin) : '0',
    bath: String(data.baths.length),
    activity: data.activityMin > 0 ? formatSleepMinutes(data.activityMin) : '0',
    medicine: String(data.doses.length),
  };
  const empty = data.feeds.length + data.diapers.length + data.dayMeals.length + data.sleeps.length + data.doses.length + data.baths.length + data.acts.length === 0;

  // Everything on the timeline that can be tapped, with where it sits and what its tooltip says.
  type TipRow = React.ComponentProps<typeof ChartTipBody>['rows'][number];
  type Item = { key: string; lane: LaneKind; x1: number; x2: number; title: string; rows: TipRow[] };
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
  const items: Item[] = [];
  for (const f of data.feeds) {
    const rows: TipRow[] = [];
    if (f.ebm > 0) rows.push({ label: 'Breast milk', value: `${f.ebm} mL`, colour: DATA_KINDS.milk.chart });
    if (f.formula > 0) rows.push({ label: 'Formula', value: `${f.formula} mL`, colour: DATA_KINDS.milk.chart, opacity: 0.5 });
    if (f.durationMin > 0) rows.push({ label: 'Breastfeed', value: formatSleepMinutes(f.durationMin) });
    if (rows.length === 0) rows.push({ label: 'Breastfeed' });
    items.push({ key: `milk:${f.id}`, lane: 'milk', x1: x(f.min), x2: x(f.min), title: `${f.time} · ${DATA_KINDS.milk.label}`, rows: [...rows, ...extra(f.by, f.remark)] });
  }
  for (const m of data.dayMeals) {
    items.push({
      key: `meal:${m.id}`,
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
    });
  }
  for (const d of data.diapers) {
    items.push({
      key: `diaper:${d.id}`,
      lane: 'diaper',
      x1: x(d.min),
      x2: x(d.min),
      title: `${d.time} · ${DATA_KINDS.diaper.label}`,
      rows: [
        {
          label: d.what,
          value: d.load > 1 ? formatDiaperLoadText(d.load) : undefined,
          colour: diaperFill(d),
        },
        ...(d.stool && d.stool !== d.what
          ? [{ label: `Stool: ${d.stool}`, colour: d.stoolColour ?? undefined }]
          : []),
        ...(d.stoolWarning ? [{ label: APP_CONFIG.diaper.stoolWarningText }] : []),
        ...extra(d.by, d.remark),
      ],
    });
  }
  for (const d of data.doses) {
    items.push({
      key: `medicine:${d.id}`,
      lane: 'medicine',
      x1: x(d.min),
      x2: x(d.min),
      title: `${d.time} · ${DATA_KINDS.medicine.label}`,
      rows: [{ label: d.name || DATA_KINDS.medicine.label, value: d.dose || undefined, colour: DATA_KINDS.medicine.chart }],
    });
  }
  for (const s of data.sleeps) {
    const whole = (s.end - s.start) / 60_000;
    const onDay = s.toMin - s.fromMin;
    items.push({
      key: `sleep:${s.id}`,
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
      ],
    });
  }
  for (const k of ['bath', 'activity'] as const) {
    for (const s of k === 'bath' ? data.baths : data.acts) {
      items.push({
        key: `${k}:${s.id}`,
        lane: k,
        x1: x(s.fromMin),
        x2: x(s.toMin),
        title: `${clockAt(s.start)} to ${s.running ? 'now' : clockAt(s.end)}`,
        rows: [
          {
            label: s.what || DATA_KINDS[k].label,
            value: `${formatSleepMinutes((s.end - s.start) / 60_000)}${s.running ? ' so far' : ''}`,
            colour: DATA_KINDS[k].chart,
            opacity: s.running ? 0.55 : 1,
          },
        ],
      });
    }
  }
  const activeItem = activeKey ? items.find((it) => it.key === activeKey) ?? null : null;

  // Find the item nearest the finger or pointer, in the lane under it. Dots are small on a phone,
  // so a tap counts within `reach` pixels of a dot or bar.
  const hitTest = (e: React.MouseEvent<SVGSVGElement>, reach: number): string | null => {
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

  return (
    <div className="flex flex-col gap-3 min-w-0" data-no-swipe-back {...swipe}>
      {!shared && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setDate(shiftYmd(date, -1))} aria-label="Previous day" className={tinyBtn}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-sm font-bold text-stone-900 dark:text-white">{dayLabel(date, today)}</div>
          <button
            type="button"
            onClick={() => setDate(shiftYmd(date, 1))}
            disabled={date >= today}
            aria-label="Next day"
            className={tinyBtn}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tap a kind to bring its lane forward; tap again to show all. */}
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
      >
      <div ref={ref} className="w-full min-w-0">
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block select-none cursor-pointer"
          role="img"
          aria-label={`${dayLabel(date, today)}: ${lanes.map((k) => `${DATA_KINDS[k].label} ${totals[k]}`).join(', ')}`}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse') setHoverKey(hitTest(e, 10));
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setHoverKey(null);
          }}
          onClick={(e) => {
            const k = hitTest(e, 22);
            setPickKey((prev) => (k === null || prev === k ? null : k));
          }}
        >
          {[0, 6, 12, 18, 24].map((h) => (
            <g key={h}>
              <line x1={x(h * 60)} y1={TOP} x2={x(h * 60)} y2={TOP + lanes.length * LANE_H} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-800" />
              <text
                x={x(h * 60)}
                y={H - 4}
                fontSize="10"
                textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}
                className="fill-stone-500 dark:fill-stone-400 font-mono"
              >
                {`${h}:00`}
              </text>
            </g>
          ))}
          {lanes.map((k, i) => (
            <g key={k} opacity={faded(k)}>
              <text x="0" y={laneY(i) + 3.5} fontSize="10" fontWeight="700" className="fill-stone-600 dark:fill-stone-300">
                {DATA_KINDS[k].label}
              </text>
              <line x1={x(0)} y1={laneY(i)} x2={x(DAY_MIN)} y2={laneY(i)} strokeWidth={TRACK_H} strokeLinecap="round" className="stroke-stone-100 dark:stroke-stone-800" />
              {k === 'milk' &&
                data.feeds.map((f, n) => (
                  <circle key={f.id} data-tip-key={`milk:${f.id}`} cx={x(f.min)} cy={laneY(i)} r={feedDots.radius(f.ml / maxMl, n)} fill={DATA_KINDS.milk.chart} />
                ))}
              {k === 'meal' &&
                data.dayMeals.map((m, n) => (
                  <circle
                    key={m.id}
                    data-tip-key={`meal:${m.id}`}
                    cx={x(m.min)}
                    cy={laneY(i)}
                    r={mealDots.radius(0.6, n)}
                    fill={DATA_KINDS.meal.chart}
                    stroke={m.firstTime ? DATA_KINDS.meal.chart : 'none'}
                    strokeWidth={m.firstTime ? 2 : 0}
                    strokeOpacity="0.35"
                  />
                ))}
              {k === 'diaper' &&
                data.diapers.map((d, n) => (
                  <circle
                    key={d.id}
                    data-tip-key={`diaper:${d.id}`}
                    cx={x(d.min)}
                    cy={laneY(i)}
                    r={diaperDots.radius(diaperShare(d.load), n)}
                    fill={diaperFill(d)}
                    stroke={d.stoolWarning ? STOOL_WARNING_RING : DATA_KINDS.diaper.chart}
                    strokeWidth="1.5"
                  />
                ))}
              {k === 'medicine' &&
                data.doses.map((d, n) => (
                  <circle key={d.id} data-tip-key={`medicine:${d.id}`} cx={x(d.min)} cy={laneY(i)} r={doseDots.radius(0.5, n)} fill={DATA_KINDS.medicine.chart} />
                ))}
              {k === 'sleep' &&
                data.sleeps.map((s) => (
                  <rect
                    key={s.id}
                    data-tip-key={`sleep:${s.id}`}
                    x={x(s.fromMin)}
                    y={laneY(i) - TRACK_H}
                    width={Math.max(2, x(s.toMin) - x(s.fromMin))}
                    height={TRACK_H * 2}
                    rx="3"
                    fill={DATA_KINDS.sleep.chart}
                    opacity={s.running ? 0.55 : 1}
                  />
                ))}
              {(k === 'bath' || k === 'activity') &&
                (k === 'bath' ? data.baths : data.acts).map((s) => (
                  <rect
                    key={s.id}
                    data-tip-key={`${k}:${s.id}`}
                    x={x(s.fromMin)}
                    y={laneY(i) - TRACK_H}
                    width={Math.max(3, x(s.toMin) - x(s.fromMin))}
                    height={TRACK_H * 2}
                    rx="3"
                    fill={DATA_KINDS[k].chart}
                    opacity={s.running ? 0.55 : 1}
                  />
                ))}
            </g>
          ))}
          {nowMin !== null && (
            <line x1={x(nowMin)} y1={TOP - 2} x2={x(nowMin)} y2={TOP + lanes.length * LANE_H} strokeWidth="1.5" className="pointer-events-none stroke-stone-900 dark:stroke-white" />
          )}
          {/* Ring around the item whose tooltip is showing. */}
          {activeItem && (() => {
            const li = lanes.indexOf(activeItem.lane);
            if (li < 0) return null;
            const cy = laneY(li);
            return activeItem.x2 - activeItem.x1 > 1 ? (
              <rect
                x={activeItem.x1 - 3}
                y={cy - TRACK_H - 3}
                width={Math.max(8, activeItem.x2 - activeItem.x1 + 6)}
                height={TRACK_H * 2 + 6}
                rx="5"
                fill="none"
                strokeWidth="1.5"
                className="pointer-events-none stroke-stone-900 dark:stroke-white"
              />
            ) : (
              <circle cx={activeItem.x1} cy={cy} r={TRACK_H + 4} fill="none" strokeWidth="1.5" className="pointer-events-none stroke-stone-900 dark:stroke-white" />
            );
          })()}
        </svg>
      </div>
      </ChartTipFrame>

      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
        <span>Milk dot size = volume</span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full" style={{ background: DATA_KINDS.diaper.chart }} />
          Wet
        </span>
        <span>Diaper dot size = load</span>
        {dayStools.map(([word, { colour, warning }]) => (
          <span key={word} className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full border"
              style={{ background: colour, borderColor: warning ? STOOL_WARNING_RING : DATA_KINDS.diaper.chart }}
            />
            {word} stool
          </span>
        ))}
        {anyStoolNoColour && (
          <span className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full border"
              style={{ background: APP_CONFIG.diaper.stoolUnknownChartColour, borderColor: DATA_KINDS.diaper.chart }}
            />
            Stool, colour not logged
          </span>
        )}
        {nowMin !== null && <span>Line = now</span>}
        <span>Tap a dot or bar for details</span>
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
} | null>(null);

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

export const DailyBars: React.FC<{
  values: DayValue[];
  colours: Array<{ fill: string; opacity: number }>;
  format: (total: number) => string;
  ariaLabel: string;
  /** Names of the stacked parts (bottom first), listed in the tooltip. */
  partLabels?: string[];
  /** How a part is written in the tooltip; defaults to `format`. */
  formatPart?: (part: number) => string;
}> = ({ values, colours, format, ariaLabel, partLabels, formatPart = format }) => {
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
  // Room for the top axis label (about 5.6 px per monospace character at 9 px).
  const LEFT = Math.max(30, Math.ceil(format(max).length * 5.6) + 8);
  const plotH = H - TOP - BOTTOM;
  const slot = (W - LEFT) / values.length;
  const barW = Math.max(2, Math.min(22, slot * 0.62));
  const y = (v: number) => TOP + plotH - (v / max) * plotH;
  const logged = totals.filter((t) => t > 0);
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  const labelEvery = values.length > 10 ? 7 : 1;
  return (
    <ChartTipFrame
      activeKey={activeValue ? activeValue.date : null}
      onDismiss={() => {
        setPickDate(null);
        setHoverDate(null);
      }}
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
            ]}
          />
        ) : null
      }
    >
    <div ref={ref} className="w-full min-w-0">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block select-none" role="img" aria-label={ariaLabel}>
        <line x1={LEFT} y1={y(0)} x2={W} y2={y(0)} strokeWidth="1" className="stroke-stone-200 dark:stroke-stone-700" />
        <text x={LEFT - 4} y={y(max) + 3} fontSize="9" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
          {format(max)}
        </text>
        <text x={LEFT - 4} y={y(0) + 3} fontSize="9" textAnchor="end" className="fill-stone-500 dark:fill-stone-400 font-mono">
          0
        </text>
        {avg !== null && (
          <>
            <line x1={LEFT} y1={y(avg)} x2={W} y2={y(avg)} strokeWidth="1" strokeDasharray="4 3" className="stroke-stone-400 dark:stroke-stone-500" />
            <text x={W} y={y(avg) - 3} fontSize="9" textAnchor="end" className="fill-stone-600 dark:fill-stone-300 font-mono">
              {`average ${format(avg)}`}
            </text>
          </>
        )}
        {values.map((v, i) => {
          const cx = LEFT + slot * i + slot / 2;
          let base = 0;
          const active = activeDate === v.date;
          return (
            <g
              key={v.date}
              data-tip-key={v.date}
              className="cursor-pointer"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHoverDate(v.date);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setHoverDate(null);
              }}
              onClick={() => setPickDate((d) => (d === v.date ? null : v.date))}
            >
              {/* The whole day column is the tap target, not only the bar. */}
              <rect
                x={LEFT + slot * i + 1}
                y={TOP - 4}
                width={Math.max(0, slot - 2)}
                height={plotH + 8}
                rx="4"
                className={active ? 'fill-stone-100 dark:fill-stone-800' : 'fill-transparent'}
              />
              {v.parts.map((part, n) => {
                if (part <= 0) return null;
                const top = y(base + part);
                const h = y(base) - top;
                base += part;
                return <rect key={n} x={cx - barW / 2} y={top} width={barW} height={Math.max(1, h)} rx="2" fill={colours[n].fill} opacity={colours[n].opacity} />;
              })}
              {(values.length - 1 - i) % labelEvery === 0 && (
                <text x={cx} y={H - 5} fontSize="9" textAnchor="middle" className="fill-stone-500 dark:fill-stone-400 font-mono">
                  {values.length > 10 ? formatChartDay(v.date) : new Date(`${v.date}T12:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
    </ChartTipFrame>
  );
};

export const lastDays = (n: number, end: string = ymd(new Date())): string[] =>
  Array.from({ length: n }, (_, i) => shiftYmd(end, i - (n - 1)));

const avgOfLogged = (values: DayValue[]): number | null => {
  const totals = values.map((v) => v.parts.reduce((a, b) => a + b, 0)).filter((t) => t > 0);
  return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
};
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

export const SleepTrend: React.FC<{ sleep: SleepRecord[] }> = ({ sleep }) => {
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const values = useMemo<DayValue[]>(() => {
    const spans = getSleepSpans(sleep);
    return lastDays(days, end).map((date) => {
      const start = new Date(`${date}T00:00`).getTime();
      const end = start + DAY_MS;
      let nap = 0;
      let night = 0;
      for (const { record, span } of spans) {
        const overlap = Math.min(span.end, end) - Math.max(span.start, start);
        if (overlap <= 0) continue;
        if (record.sleep_type === 'night') night += overlap / 3_600_000;
        else nap += overlap / 3_600_000;
      }
      return { date, parts: [night, nap] };
    });
  }, [sleep, days, end]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const avg = avgOfLogged(values);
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
      {any ? (
        <DailyBars
          values={values}
          colours={[
            { fill: DATA_KINDS.sleep.chart, opacity: 1 },
            { fill: DATA_KINDS.sleep.chart, opacity: 0.45 },
          ]}
          format={(h) => `${oneDecimal(h)} h`}
          formatPart={(h) => formatSleepMinutes(h * 60)}
          partLabels={['Night', 'Nap']}
          ariaLabel={`Sleep hours per day, last ${days} days`}
        />
      ) : (
        <p className="text-xs text-stone-500 dark:text-stone-400">No sleep logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

export const MealsTrend: React.FC<{ meals: MealRecord[] }> = ({ meals }) => {
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const dates = useMemo(() => lastDays(days, end), [days, end]);
  const values = useMemo<DayValue[]>(
    () =>
      dates.map((date) => {
        const day = meals.filter((m) => m.date === date);
        const first = day.filter((m) => m.first_time).length;
        return { date, parts: [day.length - first, first] };
      }),
    [meals, dates]
  );
  const newFoods = values.reduce((a, v) => a + v.parts[1], 0);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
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
      {any ? (
        <DailyBars
          values={values}
          colours={[
            { fill: DATA_KINDS.meal.chart, opacity: 0.45 },
            { fill: DATA_KINDS.meal.chart, opacity: 1 },
          ]}
          format={oneDecimal}
          partLabels={['Meals', 'New foods']}
          ariaLabel={`Meals per day, last ${days} days`}
        />
      ) : (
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
  const { values, perMedicine } = useMemo(() => {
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
      return { date, parts: [top, day.length - top] };
    });
    return { values: vals, perMedicine: ranked.map(([, v]) => v) };
  }, [doses, dates]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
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
      {any ? (
        <DailyBars
          values={values}
          colours={[
            { fill: DATA_KINDS.medicine.chart, opacity: 1 },
            { fill: DATA_KINDS.medicine.chart, opacity: 0.45 },
          ]}
          format={oneDecimal}
          partLabels={perMedicine.length > 1 ? [perMedicine[0].name, 'Other medicines'] : [perMedicine[0]?.name || 'Doses', '']}
          ariaLabel={`Medicine doses per day, last ${days} days`}
        />
      ) : (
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
