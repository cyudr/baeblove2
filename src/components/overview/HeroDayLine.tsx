import React from 'react';
import { careDayStartMs, clockHourMarks } from '../../lib/dayTimes';
import { useElementWidth } from '../../hooks/useElementWidth';
import { formatMl } from '../../utils/mlAmount';
import { DAY_MIN } from '../views/routine/rhythm/rhythmShared';
import { useTodayMarks } from './useTodayMarks';

const PAD = 6;
const CY = 13;
const BAR = 8;

/** Today on one line in the green Overview card: sleep as bars, feeds as dots, the next feed dashed. */
export const HeroDayLine: React.FC<{
  /** When the next feed is expected; null leaves its mark out. */
  nextFeedMs: number | null;
}> = ({ nextFeedMs }) => {
  const [ref, W] = useElementWidth<HTMLDivElement>(300);
  const { date, data, nowMin } = useTodayMarks();
  const x = (min: number) => PAD + (min / DAY_MIN) * (W - PAD * 2);
  const nextMin = nextFeedMs === null ? null : (nextFeedMs - careDayStartMs(date)) / 60_000;
  const label = [
    data.sleeps.length ? `${data.sleeps.length} ${data.sleeps.length === 1 ? 'sleep' : 'sleeps'}` : 'no sleep logged',
    data.feeds.length
      ? `feeds at ${data.feeds.map((f) => `${f.time}${f.ml > 0 ? ` ${formatMl(f.ml)} mL` : ''}`).join(', ')}`
      : 'no feeds logged',
  ].join('; ');
  return (
    <div ref={ref} className="w-full">
      <svg width={W} height={40} viewBox={`0 0 ${W} 40`} className="block" role="img" aria-label={`Today: ${label}`}>
        <rect x={PAD - BAR / 2} y={CY - BAR / 2} width={W - PAD * 2 + BAR} height={BAR} rx={BAR / 2} className="fill-white/15" />
        {data.sleeps.map((s) => (
          <rect key={s.id} x={x(s.fromMin)} y={CY - BAR / 2} width={Math.max(3, x(s.toMin) - x(s.fromMin))} height={BAR} rx="3" className="fill-indigo-300" />
        ))}
        {data.feeds.map((f) => (
          <circle
            key={f.id}
            cx={x(f.min)}
            cy={CY}
            r="5.5"
            strokeWidth="2"
            className={`stroke-emerald-900 dark:stroke-emerald-950 ${f.ml <= 0 && f.breastfed ? 'fill-violet-300' : f.ebm > f.formula ? 'fill-emerald-300' : 'fill-amber-400'}`}
          />
        ))}
        {nextMin !== null && nextMin >= 0 && nextMin <= DAY_MIN && (
          <circle cx={x(nextMin)} cy={CY} r="5" fill="none" strokeWidth="1.8" strokeDasharray="2.5 2" className="stroke-amber-400" />
        )}
        <rect x={x(nowMin) - 1} y={CY - 11} width="2" height="22" className="fill-white" />
        {clockHourMarks(6).map(({ at, hour }) => (
          <text
            key={at}
            x={at < 1 ? PAD - BAR / 2 : at > 23 ? W - PAD + BAR / 2 : x(at * 60)}
            y="37"
            fontSize="10.5"
            textAnchor={at < 1 ? 'start' : at > 23 ? 'end' : 'middle'}
            className="fill-emerald-200 font-mono"
          >
            {`${hour}:00`}
          </text>
        ))}
      </svg>
    </div>
  );
};
