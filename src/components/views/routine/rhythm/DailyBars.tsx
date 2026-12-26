import React, { useMemo, useState } from 'react';
import { careToday } from '../../../../lib/dayTimes';
import { useElementWidth } from '../../../../hooks/useElementWidth';
import { stripDays, usePinchZoom, useTrendStrip } from '../../../../hooks/useTrendStrip';
import { columnKeyAt, useTouchInspect } from '../../../../hooks/useTouchInspect';
import { useItemCache } from '../../../../hooks/useItemCache';
import { APP_CONFIG } from '../../../../appConfig';
import { formatChartDay, formatDateWords } from '../../../../utils/formatDate';
import { ChartTipBody, ChartTipFrame } from '../../../charts/ChartTip';
import { useRhythmEdit, type RhythmEditTarget } from '../../../charts/RhythmEdit';
import { loggedByText } from '../../../../utils/caregiver';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import {
  type DayValue,
  RhythmRangeContext,
  editAction,
  useRhythmDate,
  useRhythmZoom,
  zoomedInView,
} from './rhythmRange';
import { shiftYmd } from './rhythmShared';

// Moved out of RhythmViews.tsx with the code unchanged.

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
  const todayYmd = careToday();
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
  // `colours` is written inline by the charts, so its content is compared.
  const drawColumn = useItemCache([values, max, slot, X0, inView, todayYmd, JSON.stringify(colours)]);
  useTouchInspect<string>(scroller.ref, {
    at: (cx) => columnKeyAt(scroller.ref.current, cx),
    current: pickDate,
    select: setPickDate,
  });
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
      {values.map((v, i) => drawColumn(v.date, activeDate === v.date, () => {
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
      }))}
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
export function useStripSetup(firstLogged: string | null, days: number) {
  const ctx = React.useContext(RhythmRangeContext);
  const shared = useRhythmDate();
  const today = careToday();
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
