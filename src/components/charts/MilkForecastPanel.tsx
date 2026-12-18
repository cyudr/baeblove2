import React from 'react';
import { APP_CONFIG } from '../../appConfig';
import { formatDateWords } from '../../utils/formatDate';
import type { ForecastFeed, MilkForecast } from '../../utils/milkForecast';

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
}) => {
  if (!forecast) {
    if (part === 'bar') return null;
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
      {part !== 'bar' && (<>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mt-2">
        <div>
          <div className="text-[0.6875rem] font-semibold text-sky-700 dark:text-sky-300">Forecast</div>
          <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
            {forecast.totalMl}{' '}
            <span className="text-base font-bold font-sans text-stone-400">mL</span>
          </div>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {targetMl !== null && targetMl > 0 && (
            <span>
              Recommended <strong className="text-stone-800 dark:text-stone-200">{targetMl} mL</strong>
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
        <strong className="font-mono text-emerald-700 dark:text-emerald-400">about {forecast.ebmMl} mL</strong>
        {' · '}
        Formula:{' '}
        <strong className="font-mono text-amber-700 dark:text-amber-400">about {forecast.formulaMl} mL</strong>
        {' · '}
        <strong className="font-mono text-stone-700 dark:text-stone-200">{feedCount}</strong>{' '}
        {feedCount === 1 ? 'feed' : 'feeds'} of about{' '}
        <strong className="font-mono text-stone-700 dark:text-stone-200">{perFeedMl} mL</strong>
      </div>

      </>)}

      {part !== 'top' && (
      <div className={`${part === 'bar' ? 'pt-3' : 'mt-4 pt-3 border-t border-stone-100 dark:border-stone-800'} space-y-2`}>
        <div className={`flex items-center justify-between gap-2 text-[0.6875rem] font-mono tabular-nums ${part === 'bar' ? 'pl-2.5 pr-3' : ''}`}>
          <span className="font-sans font-semibold text-stone-600 dark:text-stone-300">
            {part === 'bar' ? <span className="text-stone-900 dark:text-white">Tomorrow</span> : 'Expected feeds'}
          </span>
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
          {part === 'bar' && <div className="h-[1.125rem]" aria-hidden="true" />}
        <div
          className={`relative w-full h-5 bg-stone-100 dark:bg-stone-800 overflow-hidden flex ${part === 'bar' ? 'rounded-r-full' : 'rounded-full'}`}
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
          <div className={`flex flex-wrap gap-1.5 ${part === 'bar' ? 'pl-2.5 pr-3' : ''}`}>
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
          <div className={`text-[0.6875rem] text-stone-500 dark:text-stone-400 ${part === 'bar' ? 'pl-2.5 pr-3' : ''}`}>
            Feed times appear once there is a next feed suggestion.
          </div>
        )}

        {/* The owner asked for no explanation under tomorrow's bar in the Milk intake strip (Dec 18 2026) */}
        {part !== 'bar' && (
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
        )}
      </div>
      )}
    </>
  );
};
