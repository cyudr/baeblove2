import React from 'react';
import { APP_CONFIG } from '../../appConfig';
import { DATA_KINDS } from '../../lib/dataKinds';

/**
 * The small drawings of the Overview cards below Growth (owner, Jan 1 2027: "more visual"). Each one is
 * drawn from logged data and sits above or beside the words that say the same, so all are aria-hidden.
 */

const DAY_MS = 86_400_000;
const polar = (r: number, share: number) => {
  const a = share * 2 * Math.PI - Math.PI / 2;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
};
const arc = (r: number, from: number, to: number) => {
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, Math.min(to, from + 0.9999));
  return `M${x1} ${y1}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2} ${y2}`;
};
const roundClass = 'w-16 h-16 shrink-0';

/** One drop for each diaper: blue when wet only, the stool's colour with a blue edge when dirty. */
export const DiaperDrops: React.FC<{ wetOnly: number; stoolByColour: Record<string, number>; dirty: number }> = ({ wetOnly, stoolByColour, dirty }) => {
  const cfg = APP_CONFIG.diaper;
  const stools = Object.entries(stoolByColour).flatMap(([code, n]) => Array.from({ length: n }, () => cfg.stoolChartColours[code] ?? cfg.stoolUnknownChartColour));
  while (stools.length < dirty) stools.push(cfg.stoolUnknownChartColour);
  const fills = [...Array.from({ length: wetOnly }, () => cfg.wetChartColour as string), ...stools];
  return (
    <div className="flex flex-wrap gap-1" aria-hidden="true">
      {fills.map((fill, i) => (
        <svg key={i} viewBox="0 0 24 28" className="w-4 h-5">
          <path d="M12 2C12 2 3 12.5 3 18a9 9 0 0 0 18 0C21 12.5 12 2 12 2Z" fill={fill} stroke={cfg.wetChartColour} strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      ))}
    </div>
  );
};

/** The day as a 24 hour dial, its start at the top: sleep in colour, a line at the time now. */
export const SleepDial: React.FC<{ dayStartMs: number; now: number; spans: { start: number; end: number }[] }> = ({ dayStartMs, now, spans }) => {
  const share = (ms: number) => Math.min(1, Math.max(0, (ms - dayStartMs) / DAY_MS));
  const shown = spans.map((s) => [share(s.start), share(Math.min(s.end, now))] as const).filter(([a, b]) => b > a);
  const [x1, y1] = polar(30, share(now));
  const [x2, y2] = polar(48, share(now));
  return (
    <svg viewBox="0 0 100 100" className={roundClass} aria-hidden="true">
      <circle cx="50" cy="50" r="40" fill="none" strokeWidth="14" className="stroke-stone-100 dark:stroke-stone-800" />
      {shown.map(([a, b]) => (
        <path key={a} d={arc(40, a, Math.max(b, a + 0.006))} fill="none" strokeWidth="14" stroke={DATA_KINDS.sleep.chart} />
      ))}
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="4" strokeLinecap="round" className="stroke-red-500 dark:stroke-red-400" />
      <path d="M58 57a14 14 0 1 1-13-19 11 11 0 0 0 13 19Z" fill={DATA_KINDS.sleep.chart} />
    </svg>
  );
};

/** A bar for each of the last days, oldest first, today last; parts are stacked from the bottom. */
export const DayBars: React.FC<{ days: number[][]; colours: string[]; className?: string }> = ({ days, colours, className = 'h-10' }) => {
  const max = Math.max(1, ...days.map((d) => d.reduce((a, b) => a + b, 0)));
  return (
    <div className={`flex items-end gap-1 ${className}`} aria-hidden="true">
      {days.map((parts, i) => (
        <div key={i} className="flex-1 h-full flex flex-col-reverse gap-px rounded-sm bg-stone-100 dark:bg-stone-800 overflow-hidden">
          {parts.map((v, k) => (v > 0 ? <div key={k} style={{ height: `${(v / max) * 100}%`, background: colours[k] }} /> : null))}
        </div>
      ))}
    </div>
  );
};

/** A piece of ruler around the last measurement, with a pointer at it. */
export const RulerPicture: React.FC<{ value: number; unit: string }> = ({ value, unit }) => {
  const W = 140;
  const step = 14;
  const first = Math.floor(value) - 4;
  const x = (v: number) => (v - first) * step + 7;
  const marks = Array.from({ length: 19 }, (_, i) => first + i / 2).filter((v) => x(v) <= W - 4);
  return (
    <svg viewBox={`0 0 ${W} 44`} className="w-full h-auto max-w-56" aria-hidden="true">
      <rect x="1" y="18" width={W - 2} height="25" rx="5" className="fill-violet-50 dark:fill-violet-950/40 stroke-violet-300 dark:stroke-violet-800" />
      {marks.map((v) => (
        <line key={v} x1={x(v)} y1="18" x2={x(v)} y2={Number.isInteger(v) ? 28 : 23} strokeWidth="1" className="stroke-violet-400 dark:stroke-violet-600" />
      ))}
      {marks
        .filter((v) => Number.isInteger(v) && v % 2 === 0 && x(v) > 8 && x(v) < W - 8)
        .map((v) => (
          <text key={v} x={x(v)} y="38" fontSize="8" textAnchor="middle" className="fill-violet-700 dark:fill-violet-300 font-mono">
            {v}
          </text>
        ))}
      <path d={`M${x(value) - 4} 12h8l-4 7Z`} className="fill-violet-700 dark:fill-violet-400" />
      <text x={x(value)} y="9" fontSize="10" fontWeight="700" textAnchor="middle" className="fill-stone-900 dark:fill-white">
        {value} {unit}
      </text>
    </svg>
  );
};

/** How many of this age's skills have been seen. */
export const SkillRing: React.FC<{ seen: number; total: number }> = ({ seen, total }) => {
  const gap = total > 1 ? 0.018 : 0;
  return (
    <div className={`relative ${roundClass}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {Array.from({ length: total }, (_, i) => (
          <path
            key={i}
            d={arc(42, i / total + gap, (i + 1) / total - gap)}
            fill="none"
            strokeWidth="11"
            className={i < seen ? 'stroke-amber-500' : 'stroke-stone-200 dark:stroke-stone-700'}
          />
        ))}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-black tabular-nums text-stone-900 dark:text-white">
        {seen}/{total}
      </span>
    </div>
  );
};

/** A clock showing the reminder's time. */
export const ClockFace: React.FC<{ at: Date }> = ({ at }) => {
  const [hx, hy] = polar(20, ((at.getHours() % 12) + at.getMinutes() / 60) / 12);
  const [mx, my] = polar(31, at.getMinutes() / 60);
  return (
    <svg viewBox="0 0 100 100" className={roundClass} aria-hidden="true">
      <circle cx="50" cy="50" r="44" strokeWidth="6" className="fill-emerald-50 dark:fill-emerald-950/40 stroke-emerald-600 dark:stroke-emerald-500" />
      {[0, 0.25, 0.5, 0.75].map((s) => {
        const [x, y] = polar(35, s);
        return <circle key={s} cx={x} cy={y} r="2.5" className="fill-emerald-600 dark:fill-emerald-500" />;
      })}
      <line x1="50" y1="50" x2={mx} y2={my} strokeWidth="4" strokeLinecap="round" className="stroke-stone-900 dark:stroke-white" />
      <line x1="50" y1="50" x2={hx} y2={hy} strokeWidth="6" strokeLinecap="round" className="stroke-stone-900 dark:stroke-white" />
    </svg>
  );
};

/** A calendar leaf for a reminder on a later day. */
export const CalendarLeaf: React.FC<{ at: Date }> = ({ at }) => (
  <div className={`${roundClass} rounded-xl overflow-hidden border border-emerald-600 dark:border-emerald-500 flex flex-col text-center`} aria-hidden="true">
    <span className="bg-emerald-700 text-white text-[0.625rem] leading-5 font-bold">{at.toLocaleDateString('en-GB', { month: 'long' })}</span>
    <span className="flex-1 flex items-center justify-center text-2xl leading-none font-black tabular-nums text-stone-900 dark:text-white">{at.getDate()}</span>
  </div>
);

/** One finished day from start to end: milk as dots, sleep as bars. */
export const DayStrip: React.FC<{ dayStartMs: number; feeds: number[]; sleeps: { start: number; end: number }[] }> = ({ dayStartMs, feeds, sleeps }) => {
  const x = (ms: number) => 4 + Math.min(1, Math.max(0, (ms - dayStartMs) / DAY_MS)) * 112;
  return (
    <svg viewBox="0 0 120 32" className="w-full h-8" aria-hidden="true">
      <rect x="0" y="5" width="120" height="6" rx="3" className="fill-stone-100 dark:fill-stone-800" />
      <rect x="0" y="21" width="120" height="6" rx="3" className="fill-stone-100 dark:fill-stone-800" />
      {feeds.map((ts) => (
        <circle key={ts} cx={x(ts)} cy="8" r="4" fill={DATA_KINDS.milk.chart} />
      ))}
      {sleeps
        .filter((s) => s.end > dayStartMs && s.start < dayStartMs + DAY_MS)
        .map((s) => (
          <rect key={s.start} x={x(s.start)} y="19" width={Math.max(1.5, x(s.end) - x(s.start))} height="10" rx="2" fill={DATA_KINDS.sleep.chart} />
        ))}
    </svg>
  );
};
