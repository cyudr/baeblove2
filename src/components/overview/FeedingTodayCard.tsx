import React from 'react';
import { Target } from 'lucide-react';
import { DATA_KINDS } from '../../lib/dataKinds';
import type { DailyRoutineBucket } from '../../utils/careInterpreter';
import { formatMl } from '../../utils/mlAmount';

/**
 * Overview "Feeding today" (owner, Jan 1 2027): a ring that fills towards the day's milk target with the key
 * facts in words beside it, and nothing else. Each feed and its time is on Day at a glance's Milk line.
 */
const EBM = '#10b981';
const FORMULA = '#f59e0b';
const LATCH = DATA_KINDS.latch.chart;

const MilkRing: React.FC<{ ebmMl: number; formulaMl: number; totalMl: number; targetMl: number | null; usualMl: number | null }> = ({
  ebmMl,
  formulaMl,
  totalMl,
  targetMl,
  usualMl,
}) => {
  const R = 42;
  const C = 2 * Math.PI * R;
  // Past the target the ring is full, still split between breast milk and formula.
  const whole = Math.max(1, targetMl ?? 0, totalMl);
  const ebm = (ebmMl / whole) * C;
  const formula = (formulaMl / whole) * C;
  const usualAngle = targetMl && usualMl && usualMl < whole ? (usualMl / whole) * 360 : null;
  return (
    <div className="relative w-28 h-28 shrink-0">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="10" className="stroke-stone-100 dark:stroke-stone-800" />
        {formula > 0 && <circle cx="50" cy="50" r={R} fill="none" strokeWidth="10" stroke={FORMULA} strokeDasharray={`${formula} ${C}`} strokeDashoffset={-ebm} />}
        {ebm > 0 && <circle cx="50" cy="50" r={R} fill="none" strokeWidth="10" stroke={EBM} strokeDasharray={`${ebm} ${C}`} />}
        {usualAngle !== null && (
          <line x1={50 + R - 7} y1="50" x2={50 + R + 7} y2="50" strokeWidth="2" strokeLinecap="round" transform={`rotate(${usualAngle} 50 50)`} className="stroke-stone-900 dark:stroke-white" />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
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
  const { bucket } = p;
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

      <button
        type="button"
        onClick={p.onOpenMilk}
        aria-label="Milk intake details"
        className="text-left cursor-pointer rounded-2xl -m-1 p-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors flex items-center gap-4"
      >
        <MilkRing ebmMl={bucket.ebmMl} formulaMl={bucket.formulaMl} totalMl={bucket.totalMl} targetMl={p.targetMl} usualMl={p.usualMl} />
        <span className="min-w-0 flex-1 flex flex-col gap-2 text-xs text-stone-600 dark:text-stone-300">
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
        </span>
      </button>
    </section>
  );
};
