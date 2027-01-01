import React, { useMemo, useState } from 'react';
import { Target } from 'lucide-react';
import { DATA_KINDS } from '../../lib/dataKinds';
import { placeRingTimes, ringPath, ringPieces, ringPoint } from '../../lib/milkRing';
import { loggedByText } from '../../utils/caregiver';
import type { DailyRoutineBucket } from '../../utils/careInterpreter';
import type { PlannedFeedSlot } from '../../utils/milkPlan';
import { formatMl } from '../../utils/mlAmount';
import { ChartTipBody, ChartTipFrame } from '../charts/ChartTip';
import { plannedFeedMarks } from '../views/routine/rhythm/dayRhythmData';

/**
 * Overview "Feeding today" (owner, Jan 1 2027): a ring that fills towards the day's milk target with the key
 * facts in words beside it. Each piece of the ring is one feed with its time outside; today's projected feeds
 * follow as dashed pieces, and a tap on a piece says what it is.
 */
const EBM = '#10b981';
const FORMULA = '#f59e0b';
const LATCH = DATA_KINDS.latch.chart;

/** Ring sizes in viewBox units, which are rem / 16 on screen. */
const VIEW_W = 164;
const VIEW_H = 130;
const INNER = 40;
const OUTER = 50;
const BREAK = 2.5 / (2 * Math.PI * 45);
/** Smallest tap area of a feed, in turns: about 24 units along the ring. */
const MIN_TAP = 24 / (2 * Math.PI * 45);

interface RingFeed {
  key: string;
  time: string;
  ml: number;
  /** Share of EBM, 0 to 1. */
  ebmShare: number;
  planned: boolean;
  title: string;
  rows: React.ComponentProps<typeof ChartTipBody>['rows'];
}

function ringFeeds(bucket: DailyRoutineBucket, planned: PlannedFeedSlot[]): RingFeed[] {
  const logged = bucket.feedEntries
    .filter((f) => f.totalMl > 0)
    .map((f): RingFeed => {
      const by = loggedByText(f.loggedBy ?? []);
      return {
        key: `feed:${f.sortKey}`,
        time: f.time,
        ml: f.ebmMl + f.formulaMl,
        ebmShare: f.ebmMl / (f.ebmMl + f.formulaMl),
        planned: false,
        title: f.time ? `${f.time} · Feed` : 'Feed',
        rows: [
          ...(f.ebmMl > 0 ? [{ label: 'EBM', value: `${formatMl(f.ebmMl)} mL`, colour: EBM }] : []),
          ...(f.formulaMl > 0 ? [{ label: 'Formula', value: `${formatMl(f.formulaMl)} mL`, colour: FORMULA }] : []),
          ...(f.hasBreastfeed ? [{ label: 'Breastfeed', value: `${f.breastfeedMin ?? 0} min`, colour: LATCH }] : []),
          ...(f.durationMin ? [{ label: 'Took', value: `${f.durationMin} min` }] : []),
          ...(by ? [{ label: by }] : []),
        ],
      };
    });
  const ahead = plannedFeedMarks(bucket.date, planned)
    .filter((s) => s.volumeMl > 0)
    .map((s): RingFeed => ({
      key: `planned:${s.id}`,
      time: s.time,
      ml: s.volumeMl,
      ebmShare: 1,
      planned: true,
      title: `${s.time} · Projected feed`,
      rows: [{ label: 'Amount', value: `${formatMl(s.volumeMl)} mL`, colour: EBM, hollow: true }, ...(s.edited ? [{ label: 'Set by hand' }] : [])],
    }));
  return [...logged, ...ahead];
}

const MilkRing: React.FC<{
  feeds: RingFeed[];
  totalMl: number;
  targetMl: number | null;
  usualMl: number | null;
  activeKey: string | null;
  onPick: (key: string) => void;
}> = ({ feeds, totalMl, targetMl, usualMl, activeKey, onPick }) => {
  // Feeds past the target still fit: the ring then stands for everything logged and projected.
  const whole = Math.max(1, targetMl ?? 0, feeds.reduce((sum, f) => sum + f.ml, 0));
  const pieces = ringPieces(feeds.map((f) => f.ml), whole, BREAK);
  const times = placeRingTimes(pieces, OUTER + 3, 26, 9);
  const usualTurn = targetMl && usualMl && usualMl < whole ? usualMl / whole : null;
  const [ux1, uy1] = ringPoint(usualTurn ?? 0, INNER - 2);
  const [ux2, uy2] = ringPoint(usualTurn ?? 0, OUTER + 2);
  // Small feeds get a wider tap area, laid over their neighbours'.
  const taps = feeds
    .map((f, i) => {
      const { start, end } = pieces[i];
      const extra = Math.max(0, MIN_TAP - (end - start)) / 2;
      return { f, start: start - extra, end: end + extra, size: end - start };
    })
    .sort((a, b) => b.size - a.size);
  return (
    <div data-tip-key="ring" className="relative shrink-0 w-[10.25rem] h-[8.125rem]">
      <svg viewBox={`${-VIEW_W / 2} ${-VIEW_H / 2} ${VIEW_W} ${VIEW_H}`} className="w-full h-full select-none" role="group" aria-label="Today's feeds">
        <circle r={(INNER + OUTER) / 2} fill="none" strokeWidth={OUTER - INNER} className="stroke-stone-100 dark:stroke-stone-800" />
        {feeds.map((f, i) => {
          const { start, end } = pieces[i];
          const on = f.key === activeKey;
          const inner = on ? INNER - 1.5 : INNER;
          const outer = on ? OUTER + 1.5 : OUTER;
          const split = start + (end - start) * f.ebmShare;
          if (f.planned) {
            // Half a line width in, so the dashes stay within the ring.
            return (
              <path
                key={f.key}
                d={ringPath(start, end, inner + 0.6, outer - 0.6)}
                strokeWidth="1.2"
                strokeDasharray="3 2"
                className={`stroke-emerald-600 dark:stroke-emerald-400 ${on ? 'fill-emerald-100 dark:fill-emerald-900' : 'fill-white dark:fill-stone-900'}`}
              />
            );
          }
          return (
            <g key={f.key}>
              {f.ebmShare > 0 && <path d={ringPath(start, split, inner, outer)} fill={EBM} />}
              {f.ebmShare < 1 && <path d={ringPath(split, end, inner, outer)} fill={FORMULA} />}
            </g>
          );
        })}
        {usualTurn !== null && <line x1={ux1} y1={uy1} x2={ux2} y2={uy2} strokeWidth="2" strokeLinecap="round" className="stroke-stone-900 dark:stroke-white" />}
        {feeds.map((f, i) => {
          const at = times[i];
          return at && f.time ? (
            <text
              key={f.key}
              x={at.x}
              y={at.y}
              fontSize="9"
              textAnchor="middle"
              dominantBaseline="central"
              onClick={() => onPick(f.key)}
              aria-hidden="true"
              className={`font-mono cursor-pointer ${f.planned ? 'fill-emerald-700 dark:fill-emerald-400' : 'fill-stone-700 dark:fill-stone-200'} ${f.key === activeKey ? 'font-bold' : ''}`}
            >
              {f.time}
            </text>
          ) : null;
        })}
        {taps.map(({ f, start, end }) => (
          <path
            key={f.key}
            d={ringPath(start, end, INNER - 8, OUTER + 4)}
            fill="transparent"
            role="button"
            tabIndex={0}
            aria-label={`${f.title}, ${formatMl(f.ml)} mL`}
            aria-pressed={f.key === activeKey}
            onClick={() => onPick(f.key)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onPick(f.key);
            }}
            className="cursor-pointer outline-none focus-visible:stroke-stone-900 dark:focus-visible:stroke-white"
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight pointer-events-none">
        <span className="text-xl font-black font-mono tabular-nums text-stone-900 dark:text-white">{formatMl(totalMl)}</span>
        <span className="text-[0.625rem] text-stone-500 dark:text-stone-400">{targetMl ? `of ${formatMl(targetMl)} mL` : 'mL'}</span>
      </div>
    </div>
  );
};

const Dot: React.FC<{ colour: string }> = ({ colour }) => <span className="w-2 h-2 rounded-full shrink-0" style={{ background: colour }} aria-hidden="true" />;

export const FeedingTodayCard: React.FC<{
  className: string;
  title: string;
  bucket: DailyRoutineBucket;
  /** Today's feeds still ahead, from the same planner as the Milk intake bar. */
  plannedFeeds?: PlannedFeedSlot[];
  /** Null: no target for this age yet. */
  targetMl: number | null;
  targetStartsDay: number;
  gapMl: number | null;
  /** Milk usually logged by now, and how today compares in words. */
  usualMl: number | null;
  usualText: string;
  averageGap: string | null;
  lastFeedTime: string | null;
  lastFeedDetail: string;
  onOpenMilk: () => void;
}> = (p) => {
  const { bucket, plannedFeeds } = p;
  const feeds = useMemo(() => ringFeeds(bucket, plannedFeeds ?? []), [bucket, plannedFeeds]);
  const [picked, setPicked] = useState<string | null>(null);
  const active = feeds.find((f) => f.key === picked) ?? null;
  const MilkIcon = DATA_KINDS.milk.icon;
  const strong = 'font-bold tabular-nums text-stone-900 dark:text-white';
  return (
    <section className={`${p.className} flex flex-col gap-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-stone-900 dark:text-white">{p.title}</h2>
        <span className="text-xs text-stone-500 dark:text-stone-400">
          {bucket.feedCount} {bucket.feedCount === 1 ? 'feed' : 'feeds'}
          {p.averageGap !== null && (
            <>
              {' · average gap '}
              <span className={strong}>{p.averageGap}</span>
            </>
          )}
        </span>
      </div>

      {/* The tip opens beside the ring, over the words, so the ring and the picked piece stay in view. */}
      <ChartTipFrame
        activeKey={active ? 'ring' : null}
        tip={active && <ChartTipBody title={active.title} rows={active.rows} />}
        onDismiss={() => setPicked(null)}
        className="flex items-center gap-2"
      >
        <MilkRing
          feeds={feeds}
          totalMl={bucket.totalMl}
          targetMl={p.targetMl}
          usualMl={p.usualMl}
          activeKey={active?.key ?? null}
          onPick={(key) => setPicked((k) => (k === key ? null : key))}
        />
        <button
          type="button"
          onClick={p.onOpenMilk}
          aria-label="Milk intake details"
          className="text-left cursor-pointer rounded-2xl -my-1 -mr-1 p-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors min-w-0 flex-1 flex flex-col gap-2 text-xs text-stone-600 dark:text-stone-300"
        >
          <span className="flex gap-2">
            <Target className="w-4 h-4 shrink-0 text-stone-400 dark:text-stone-500" aria-hidden="true" />
            <span>
              <span className={strong}>
                {p.targetMl === null ? `Target from Day ${p.targetStartsDay}` : p.gapMl !== null && p.gapMl > 0 ? `${formatMl(p.gapMl)} mL to go` : 'Target reached'}
              </span>
              {p.usualMl !== null && (
                <span className="block">
                  Usually {formatMl(p.usualMl)} mL by this time, {p.usualText}
                </span>
              )}
            </span>
          </span>
          {p.lastFeedTime && (
            <span className="flex gap-2">
              <MilkIcon className="w-4 h-4 shrink-0 text-stone-400 dark:text-stone-500" aria-hidden="true" />
              <span>
                <span className={strong}>Last feed {p.lastFeedTime}</span>
                {p.lastFeedDetail && <span className="block">{p.lastFeedDetail}</span>}
              </span>
            </span>
          )}
          {/* The day's split, which also says what the ring's colours are. */}
          {(bucket.totalMl > 0 || bucket.breastfeedCount > 0) && (
            <span className="flex flex-wrap gap-x-3 gap-y-0.5 pl-1">
              {bucket.ebmMl > 0 && (
                <span className="flex items-center gap-1.5">
                  <Dot colour={EBM} />
                  EBM {formatMl(bucket.ebmMl)} mL
                </span>
              )}
              {bucket.formulaMl > 0 && (
                <span className="flex items-center gap-1.5">
                  <Dot colour={FORMULA} />
                  Formula {formatMl(bucket.formulaMl)} mL
                </span>
              )}
              {bucket.breastfeedCount > 0 && (
                <span className="flex items-center gap-1.5">
                  <Dot colour={LATCH} />
                  {bucket.breastfeedCount} {bucket.breastfeedCount === 1 ? 'breastfeed' : 'breastfeeds'}, {bucket.breastfeedMin} min
                </span>
              )}
            </span>
          )}
        </button>
      </ChartTipFrame>
    </section>
  );
};
