import React from 'react';
import { MILK_BAR_LABEL_ROW } from '../../utils/milkBarLayout';
import { APP_CONFIG } from '../../appConfig';
import { formatDateWords } from '../../utils/formatDate';
import type { ForecastFeed, MilkForecast } from '../../utils/milkForecast';
import { PlanFeedButton, onEmptySpace } from './routine/PlanFeedButton';

interface MilkForecastPanelProps {
  forecast: MilkForecast | null;
  feeds: ForecastFeed[];
  feedCount: number;
  perFeedMl: number;
  targetMl: number | null;
  targetMinMl: number | null;
  targetMaxMl: number | null;
  /** all = whole body; top = totals only; bar = expected feeds (the Milk intake card's sideways strip). */
  part?: 'all' | 'top' | 'bar';
  /** Per-feed target lines, shown like the other days so the card keeps its size (owner, Dec 18 2026). */
  perFeedTargetMl?: number | null;
  perFeedMinMl?: number | null;
  perFeedMaxMl?: number | null;
  feedsPerDay?: number;
  /** Tap a feed on the strip bar to change it (Milk intake card). */
  onPickFeed?: (feed: ForecastFeed) => void;
  /** Add a planned feed: the button under the strip bar, or a tap on an empty part of it. */
  onAddFeed?: () => void;
}

/** Body of the Milk intake card when it shows tomorrow: logged feeds blended with the daily target. */
export const MilkForecastPanel: React.FC<MilkForecastPanelProps> = ({
  forecast,
  feeds,
  feedCount,
  perFeedMl,
  targetMl,
  targetMinMl,
  targetMaxMl,
  part = 'all',
  perFeedTargetMl = null,
  perFeedMinMl = null,
  perFeedMaxMl = null,
  feedsPerDay,
  onPickFeed,
  onAddFeed,
}) => {
  if (part === 'bar') {
    return <ForecastStripBar forecast={forecast} feeds={feeds} targetMl={targetMl} onPickFeed={onPickFeed} onAddFeed={onAddFeed} />;
  }

  if (!forecast) {
    const { minDaysWithMilk, lookbackDays } = APP_CONFIG.feeding.milkForecast;
    return (
      <div className="mt-3 rounded-2xl border border-dashed border-stone-200 dark:border-stone-700 p-4 text-xs text-stone-500 dark:text-stone-400">
        Not enough milk feeds logged to forecast tomorrow. Log milk feeds on at least {minDaysWithMilk} of the
        last {lookbackDays} days and the forecast appears here.
      </div>
    );
  }

  const ebmPct = forecast.totalMl > 0 ? Math.round((forecast.ebmMl / forecast.totalMl) * 100) : 0;
  const diffMl = targetMl !== null && targetMl > 0 ? forecast.totalMl - targetMl : null;
  const oldest = forecast.basisDates[forecast.basisDates.length - 1];
  const newest = forecast.basisDates[0];

  return (
    <>
      <>
      {/* Same lines as the other days: total, recommended, split and feeds, per-feed target */}
      {/* The total on its own row, then Recommended, then the EBM / formula row (owner, Dec 21 2026). */}
      <div className="mt-2">
        <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
          {forecast.totalMl}{' '}
          <span className="text-base font-bold font-sans text-stone-400">mL</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-1 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {targetMl !== null && targetMl > 0 && (
            <span>
              Recommended <strong className="text-stone-800 dark:text-stone-200">{targetMl} mL</strong>
            </span>
          )}
          {targetMl !== null && targetMl > 0 && (
            <span className="text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400">
              {Math.round((forecast.totalMl / targetMl) * 100)}%
            </span>
          )}
          {targetMinMl && targetMaxMl && (
            <span className="text-[0.6875rem]">
              Range {targetMinMl}–{targetMaxMl} mL
            </span>
          )}
        </div>
      </div>

      <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
        EBM:{' '}
        <strong className="font-mono text-emerald-700 dark:text-emerald-400">{forecast.ebmMl} mL</strong>
        {' · '}
        Formula:{' '}
        <strong className="font-mono text-amber-700 dark:text-amber-400">{forecast.formulaMl} mL</strong>
        {' · '}
        <strong className="font-mono text-stone-700 dark:text-stone-200">{feedCount}</strong>{' '}
        {feedCount === 1 ? 'feed' : 'feeds'}
      </div>

      {perFeedTargetMl !== null && perFeedMinMl !== null && perFeedMaxMl !== null ? (
        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-2 tabular-nums">
          Per-feed target:{' '}
          <strong className="font-mono text-stone-800 dark:text-stone-200">{perFeedTargetMl} mL</strong>{' '}
          <span className="text-stone-400">
            ({perFeedMinMl}–{perFeedMaxMl} mL)
          </span>
          {feedsPerDay ? (
            <span className="text-stone-400">
              {' '}· for {feedsPerDay} feed{feedsPerDay === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-2 tabular-nums">
          Expected per feed: <strong className="font-mono text-stone-800 dark:text-stone-200">{perFeedMl} mL</strong>
        </div>
      )}

      </>

      {part !== 'top' && (
      <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[0.6875rem] font-mono tabular-nums">
          <span className="font-sans font-semibold text-stone-600 dark:text-stone-300">Expected feeds</span>
          {diffMl !== null && (
            <span
              className={`font-bold ${
                diffMl < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {diffMl < 0
                ? `${Math.abs(diffMl)} mL below recommended`
                : diffMl === 0
                  ? 'Matches recommended'
                  : `+${diffMl} mL above recommended`}
            </span>
          )}
        </div>

        <div className="space-y-0.5">
          {/* Same gap as the time labels above each day's bar, so the strip's bars line up and join */}
        <div
          className={`relative w-full h-5 bg-stone-100 dark:bg-stone-800 overflow-hidden flex rounded-full`}
          aria-label={`Forecast milk split: EBM ${ebmPct}%, formula ${100 - ebmPct}%`}
        >
          {forecast.ebmMl > 0 && (
            <div className="h-full bg-emerald-500/40 dark:bg-emerald-400/40" style={{ width: `${ebmPct}%` }} />
          )}
          {forecast.formulaMl > 0 && (
            <div className="h-full bg-amber-400/40 dark:bg-amber-500/40" style={{ width: `${100 - ebmPct}%` }} />
          )}
          {Array.from({ length: Math.max(0, feedCount - 1) }, (_, i) => (
            <div
              key={i}
              className="pointer-events-none absolute inset-y-0 border-l border-dashed border-stone-500/40 dark:border-stone-300/40"
              style={{ left: `${((i + 1) / feedCount) * 100}%` }}
            />
          ))}
        </div>
        </div>

        {feeds.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {feeds.map((f, i) => (
              <span
                key={`${f.time}-${i}`}
                className="inline-flex items-baseline gap-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 text-[0.6875rem] font-mono tabular-nums"
              >
                <strong className="text-sky-700 dark:text-sky-300">{f.time}</strong>
                <span className="text-stone-500 dark:text-stone-400">{f.volumeMl} mL</span>
              </span>
            ))}
          </div>
        ) : (
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            Feed times appear once there is a next feed suggestion.
          </div>
        )}

        <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
          {forecast.method === 'suggestion'
            ? `Same calculation as the next feed suggestion, for a fresh day: your baby's usual feed (last ${forecast.basisDates.length} days with milk, `
            : `Average of the last ${forecast.basisDates.length} days with milk logged (`}
          {oldest === newest ? formatDateWords(newest) : `${formatDateWords(oldest)} to ${formatDateWords(newest)}`}
          ){forecast.method === 'suggestion'
            ? `, the recommended ${targetMl} mL over your ${forecast.feedCount} feeds a day, the last 24 hours, where today is heading and diaper output.`
            : forecast.targetShare > 0
              ? `, leaning ${Math.round(forecast.targetShare * 100)}% toward the recommended ${targetMl} mL, as ${forecast.feedCount} feeds.`
              : `, as ${forecast.feedCount} feeds.`}{' '}
          Times are when your baby usually fed on those days.
        </div>
      </div>
      )}
    </>
  );
};

const TIME_TICK = 'pointer-events-none absolute -translate-x-1/2 w-px h-1 bg-sky-500/70 dark:bg-sky-300/80';
/** Feeds changed by hand: underlined time, so they stand out from the suggested ones. */
const EDITED_TEXT = 'underline decoration-dotted underline-offset-2';
const TIME_TEXT =
  'absolute -translate-x-1/2 text-[0.5625rem] leading-none font-mono tabular-nums whitespace-nowrap font-bold text-sky-700 dark:text-sky-300';

/**
 * Tomorrow's piece of the Milk intake card's sideways bar strip. Same layout and height as the other
 * days' bars (owner, Dec 18 2026): day name and gap above, feed times above and below, mL inside, legend.
 */
const ForecastStripBar: React.FC<{
  forecast: MilkForecast | null;
  feeds: ForecastFeed[];
  targetMl: number | null;
  onPickFeed?: (feed: ForecastFeed) => void;
  onAddFeed?: () => void;
}> = ({ forecast, feeds, targetMl, onPickFeed, onAddFeed }) => {
  const totalMl = forecast?.totalMl ?? 0;
  const scale = Math.max(1, targetMl ?? 0, totalMl);
  const ebmPct = forecast && totalMl > 0 ? Math.round((forecast.ebmMl / totalMl) * 100) : 0;
  const diffMl = forecast && targetMl !== null && targetMl > 0 ? totalMl - targetMl : null;
  let cum = 0;
  const slices = feeds.map((f, i) => {
    const left = (cum / scale) * 100;
    cum += f.volumeMl;
    const width = (f.volumeMl / scale) * 100;
    return { ...f, i, left, width, mid: Math.max(1, Math.min(99, left + width / 2)) };
  });
  const top = slices.filter((s) => s.i % 2 === 0);
  const bottom = slices.filter((s) => s.i % 2 === 1);
  const filledPct = Math.min(100, (totalMl / scale) * 100);

  return (
    <div className={`pt-3 space-y-2 ${onAddFeed ? 'cursor-pointer' : ''}`} onClick={onEmptySpace(onAddFeed)}>
      <div className="flex items-center justify-between gap-2 pl-2.5 pr-3 text-[0.6875rem] font-mono tabular-nums">
        <span className="font-sans font-semibold text-stone-900 dark:text-white">Tomorrow</span>
        {!forecast ? (
          <span className="text-[0.625rem] font-sans text-stone-500 dark:text-stone-400">Not enough feeds logged</span>
        ) : diffMl !== null ? (
          <span className={`font-bold ${diffMl < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {diffMl < 0 ? `${Math.abs(diffMl)} mL below target` : diffMl === 0 ? 'On target' : `+${diffMl} mL above target`}
          </span>
        ) : null}
      </div>

      <div className="relative">
        {/* Tap a feed (its time, slice or amount) to change the plan */}
        {onPickFeed &&
          slices.map((s) => (
            <button
              key={`p-${s.i}`}
              type="button"
              onClick={() => onPickFeed(s)}
              aria-label={`Change the planned feed at ${s.time}, ${s.volumeMl} mL`}
              title={`${s.edited ? 'Planned' : 'Expected'} feed ${s.time} (${s.volumeMl} mL). Tap to change.`}
              style={{ left: `${s.left}%`, width: `${s.width}%` }}
              className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-sky-500/10 focus-visible:outline-2 focus-visible:outline-sky-500"
            />
          ))}
      <div className="space-y-0.5">
        <div className={`relative w-full ${MILK_BAR_LABEL_ROW} select-none`} aria-hidden="true">
          {top.map((s) => (
            <React.Fragment key={`t-${s.i}`}>
              <span style={{ left: `${s.mid}%` }} className={`${TIME_TEXT} bottom-1.5 ${s.edited ? EDITED_TEXT : ''}`}>{s.time}</span>
              <span style={{ left: `${s.mid}%` }} className={`${TIME_TICK} bottom-0`} />
            </React.Fragment>
          ))}
        </div>
        <div
          className="relative w-full h-5 bg-stone-100 dark:bg-stone-800 rounded-r-full overflow-hidden flex"
          aria-label={forecast ? `Tomorrow's expected milk: ${totalMl} mL in ${feeds.length} feeds` : 'No forecast for tomorrow'}
        >
          {forecast && forecast.ebmMl > 0 && (
            <div className="h-full bg-emerald-500/40 dark:bg-emerald-400/40" style={{ width: `${(filledPct * ebmPct) / 100}%` }} />
          )}
          {forecast && forecast.formulaMl > 0 && (
            <div className="h-full bg-amber-400/40 dark:bg-amber-500/40" style={{ width: `${(filledPct * (100 - ebmPct)) / 100}%` }} />
          )}
          {slices.slice(1).map((s) => (
            <div
              key={`d-${s.i}`}
              className="pointer-events-none absolute inset-y-0 border-l border-dashed border-stone-500/40 dark:border-stone-300/40 z-10"
              style={{ left: `${s.left}%` }}
            />
          ))}
          {slices.map((s) =>
            s.width >= APP_CONFIG.charts.milkIntakeBar.insideVolumeMinWidthPct ? (
              <span
                key={`v-${s.i}`}
                style={{ left: `${s.left}%`, width: `${s.width}%` }}
                className="pointer-events-none select-none absolute inset-y-0 px-0.5 flex items-center justify-center overflow-hidden text-[0.625rem] leading-none font-mono tabular-nums font-semibold text-stone-800/80 dark:text-stone-100/80 z-10"
              >
                {s.volumeMl}
              </span>
            ) : null
          )}
        </div>
        <div className={`relative w-full ${MILK_BAR_LABEL_ROW} select-none`} aria-hidden="true">
          {bottom.map((s) => (
            <React.Fragment key={`b-${s.i}`}>
              <span style={{ left: `${s.mid}%` }} className={`${TIME_TICK} top-0`} />
              <span style={{ left: `${s.mid}%` }} className={`${TIME_TEXT} top-1.5 ${s.edited ? EDITED_TEXT : ''}`}>{s.time}</span>
            </React.Fragment>
          ))}
        </div>
      </div>
      </div>

      <div className="flex items-center justify-between gap-1 min-h-7 whitespace-nowrap pl-2.5 pr-3 text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
        {forecast && (
          <div className="flex flex-nowrap items-center gap-2 min-w-0 overflow-hidden">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-500/40 dark:bg-emerald-400/40" />
              EBM {ebmPct}%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-400/40 dark:bg-amber-500/40" />
              Formula {100 - ebmPct}%
            </span>
          </div>
        )}
        {onAddFeed && <PlanFeedButton onClick={onAddFeed} dayWord="tomorrow" />}
      </div>
    </div>
  );
};
