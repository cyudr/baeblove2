import React from 'react';
import { Target } from 'lucide-react';
import { careDayOf, careTimeMs } from '../../lib/dayTimes';
import { DATA_KINDS } from '../../lib/dataKinds';
import type { DailyRoutineBucket } from '../../utils/careInterpreter';
import type { PlannedFeedSlot } from '../../utils/milkPlan';
import { formatMl } from '../../utils/mlAmount';

/**
 * Overview "Feeding today", drawn (owner, Jan 1 2027: "more visual"): a ring that fills towards the day's
 * milk target beside the key facts, then one bar for each feed with its amount and time, and dashed bars
 * for the feeds still projected. Colours match the Milk line of Day at a glance.
 */
const EBM = '#10b981';
const FORMULA = '#f59e0b';
const LATCH = DATA_KINDS.latch.chart;
const BAR_MAX_REM = 4;

type Bar = {
  key: string;
  atMs: number;
  time: string;
  kind: 'milk' | 'latch' | 'unmeasured' | 'planned';
  ml: number;
  ebmMl: number;
  latchMin: number;
  /** What stands above the bar. */
  top: string;
  title: string;
};

function buildBars(bucket: DailyRoutineBucket, planned: PlannedFeedSlot[]): Bar[] {
  const at = (time: string) => careTimeMs(bucket.date, time.slice(0, 5));
  const out: Bar[] = [];
  const add = (time: string, b: Omit<Bar, 'atMs' | 'time'>) => {
    const atMs = at(time);
    if (atMs !== null) out.push({ ...b, atMs, time: time.slice(0, 5) });
  };
  for (const f of bucket.feedEntries) {
    const latchMin = f.hasBreastfeed ? f.breastfeedMin ?? 0 : 0;
    add(f.time, {
      key: f.sortKey,
      kind: 'milk',
      ml: f.totalMl,
      ebmMl: f.ebmMl,
      latchMin,
      top: formatMl(f.totalMl),
      title: `${f.time}, ${formatMl(f.totalMl)} mL${f.hasBreastfeed ? ` and breastfeed ${latchMin} min` : ''}`,
    });
  }
  for (const b of bucket.breastfeedEntries) {
    add(b.time, { key: `bf-${b.sortKey}`, kind: 'latch', ml: 0, ebmMl: 0, latchMin: b.durationMin, top: `${b.durationMin} min`, title: `${b.time}, breastfeed ${b.durationMin} min` });
  }
  for (const u of bucket.unmeasuredFeedEntries ?? []) {
    add(u.time, { key: `un-${u.sortKey}`, kind: 'unmeasured', ml: 0, ebmMl: 0, latchMin: 0, top: `${u.durationMin} min`, title: `${u.time}, feed ${u.durationMin} min, amount not logged` });
  }
  for (const s of planned) {
    if (careDayOf(s.atMs) !== bucket.date) continue;
    const d = new Date(s.atMs);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    out.push({ key: `plan-${s.atMs}`, atMs: s.atMs, time, kind: 'planned', ml: s.volumeMl, ebmMl: 0, latchMin: 0, top: formatMl(s.volumeMl), title: `${time}, projected ${formatMl(s.volumeMl)} mL` });
  }
  return out.sort((a, b) => a.atMs - b.atMs);
}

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

const FeedBar: React.FC<{ bar: Bar; maxMl: number }> = ({ bar, maxMl }) => {
  const height = bar.ml > 0 ? Math.max(0.5, (bar.ml / maxMl) * BAR_MAX_REM) : 0;
  const ebmPct = bar.ml > 0 ? Math.round((bar.ebmMl / bar.ml) * 100) : 0;
  const planned = bar.kind === 'planned';
  return (
    <span className="flex-1 min-w-8 max-w-14 flex flex-col items-center justify-end gap-1" title={bar.title}>
      <span className={`text-[0.625rem] leading-none font-bold tabular-nums whitespace-nowrap ${planned ? 'text-stone-500 dark:text-stone-400' : 'text-stone-900 dark:text-white'}`}>{bar.top}</span>
      {bar.kind === 'milk' && (
        <span
          className="w-5 rounded-md"
          style={{ height: `${height}rem`, background: `linear-gradient(to top, ${EBM} ${ebmPct}%, ${FORMULA} ${ebmPct}%)` }}
        />
      )}
      {planned && <span className="w-5 rounded-md border-[1.5px] border-dashed" style={{ height: `${height}rem`, borderColor: DATA_KINDS.milk.chart }} />}
      {bar.kind === 'unmeasured' && <span className="w-5 h-5 rounded-md border-2" style={{ borderColor: EBM }} />}
      {/* A breastfeed, alone or with the bottle above it. */}
      {(bar.kind === 'latch' || bar.latchMin > 0) && <span className={`w-5 rounded-md ${bar.kind === 'latch' ? 'h-5' : 'h-1.5'}`} style={{ background: LATCH }} />}
      <span className={`text-[0.625rem] leading-none font-mono tabular-nums ${planned ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-600 dark:text-stone-300'}`}>{bar.time}</span>
    </span>
  );
};

const Dot: React.FC<{ colour: string }> = ({ colour }) => <span className="w-2 h-2 rounded-full shrink-0" style={{ background: colour }} aria-hidden="true" />;

export const FeedingTodayCard: React.FC<{
  className: string;
  title: string;
  bucket: DailyRoutineBucket;
  plannedFeeds: PlannedFeedSlot[];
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
  onOpenRoutineTab: () => void;
}> = (p) => {
  const { bucket } = p;
  const bars = buildBars(bucket, p.plannedFeeds);
  const maxMl = Math.max(1, ...bars.map((b) => b.ml));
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
        </span>
      </button>

      {bars.length > 0 && (
        <button
          type="button"
          onClick={p.onOpenRoutineTab}
          aria-label={`Open Routine tab. Feeds: ${bars.map((b) => b.title).join('; ')}`}
          className="text-left cursor-pointer rounded-2xl -m-1 p-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors flex flex-col gap-2.5 min-w-0"
        >
          <span className="w-full flex items-end justify-between gap-0.5 overflow-x-auto scrollbar-none border-t border-stone-100 dark:border-stone-800 pt-3">
            {bars.map((b) => (
              <FeedBar key={b.key} bar={b} maxMl={maxMl} />
            ))}
          </span>
          {/* The split of the day, which also says what each colour is. */}
          <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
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
            {bars.some((b) => b.kind === 'planned') && (
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full border border-dashed shrink-0" style={{ borderColor: DATA_KINDS.milk.chart }} aria-hidden="true" />
                Projected
              </span>
            )}
          </span>
        </button>
      )}
    </section>
  );
};
