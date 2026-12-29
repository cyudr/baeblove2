import React, { useMemo } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { useElementWidth } from '../../hooks/useElementWidth';
import type { ReportInputs } from '../../lib/careReport';
import { DATA_KINDS } from '../../lib/dataKinds';
import { careDayOf, careDayStartMs, careNightBands, clockHourMarks } from '../../lib/dayTimes';
import { feedMark, timelineDotScale } from '../../utils/timelineScale';
import { type DayInputs, buildDayData, diaperFill, diaperShare, toSleepSpanRows } from '../views/routine/rhythm/dayRhythmData';
import { DAY_MIN, type LaneKind, STOOL_WARNING_RING } from '../views/routine/rhythm/rhythmShared';

const LABEL_W = 60;
const LANE_H = 28;
const TRACK_H = 6;

/** The whole day on one strip, drawn with the same marks and colours as the Rhythms Day chart. */
export const ReportDayTimeline: React.FC<{ date: string; inputs: ReportInputs }> = ({ date, inputs }) => {
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const data = useMemo(() => {
    const inp: DayInputs = {
      routine: inputs.routine,
      meals: inputs.meals,
      medicine: inputs.health,
      sleepSpans: toSleepSpanRows(inputs.sleeps, inputs.runningSleep),
      activities: inputs.activities,
      runningBath: null,
      runningActivity: null,
      runningFussy: null,
    };
    return buildDayData(date, inp);
  }, [date, inputs]);

  const lanes = (
    [
      ['milk', data.feeds.length],
      ['meal', data.dayMeals.length],
      ['diaper', data.diapers.length],
      ['sleep', data.sleeps.length],
      ['bath', data.baths.length],
      ['activity', data.acts.length],
      ['fussy', data.fussy.length],
      ['medicine', data.doses.length],
    ] as Array<[LaneKind, number]>
  )
    .filter(([, n]) => n > 0)
    .map(([k]) => k);
  if (!lanes.length) return null;

  const plotW = Math.max(120, W - LABEL_W - 8);
  const x = (min: number) => LABEL_W + (min / DAY_MIN) * plotW;
  const y = (i: number) => 4 + i * LANE_H + LANE_H / 2;
  const bottom = 4 + lanes.length * LANE_H;
  const H = bottom + 16;
  const nowMin = careDayOf(inputs.nowMs) === date ? (inputs.nowMs - careDayStartMs(date)) / 60_000 : null;
  const maxMl = Math.max(1, ...data.feeds.map((f) => f.ml));
  const feedDots = timelineDotScale(plotW, TRACK_H, data.feeds.map((f) => x(f.min)));
  const diaperDots = timelineDotScale(plotW, TRACK_H, data.diapers.map((d) => x(d.min)), { maxR: TRACK_H * 1.5 });
  const bars = { sleep: data.sleeps, bath: data.baths, activity: data.acts, fussy: data.fussy };

  return (
    <div ref={ref} className="w-full">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className="bae-report-chart block select-none"
        role="img"
        aria-label={`The day from start to end: ${lanes.map((k) => DATA_KINDS[k].label).join(', ')}. The same records are listed below.`}
      >
        {careNightBands().map(([from, to]) => (
          <rect key={from} x={x(from)} y={4} width={x(to) - x(from)} height={bottom - 4} className="fill-slate-500/10 dark:fill-slate-400/15" />
        ))}
        {clockHourMarks(6).map(({ at, hour }) => (
          <text
            key={at}
            x={x(at * 60)}
            y={H - 3}
            fontSize="10"
            textAnchor={at < 1 ? 'start' : at > 23 ? 'end' : 'middle'}
            className="fill-stone-500 dark:fill-stone-400 font-mono"
          >
            {`${hour}:00`}
          </text>
        ))}
        {lanes.map((k, i) => (
          <g key={k}>
            <text x={0} y={y(i) + 4} fontSize="11" fontWeight="600" className="fill-stone-600 dark:fill-stone-300">
              {DATA_KINDS[k].label}
            </text>
            <line x1={x(0) + 3} y1={y(i)} x2={x(DAY_MIN) - 3} y2={y(i)} strokeWidth={TRACK_H} strokeLinecap="round" className="stroke-stone-200/70 dark:stroke-stone-800" />
            {k === 'milk' &&
              data.feeds.map((f, n) => {
                const mark = feedMark(x(f.min), x(f.endMin), feedDots.size(f.ml / maxMl));
                return mark.kind === 'pill' ? (
                  <rect key={f.id} x={mark.x} y={y(i) - mark.height / 2} width={mark.width} height={mark.height} rx={mark.height / 2} fill={DATA_KINDS.milk.chart} />
                ) : (
                  <circle key={f.id} cx={mark.cx} cy={y(i)} r={feedDots.radius(f.ml / maxMl, n)} fill={DATA_KINDS.milk.chart} />
                );
              })}
            {k === 'diaper' &&
              [...data.diapers]
                .sort((a, b) => b.load - a.load)
                .map((d) => (
                  <circle
                    key={d.id}
                    cx={x(d.min)}
                    cy={y(i)}
                    r={diaperDots.size(diaperShare(d.load))}
                    fill={diaperFill(d)}
                    stroke={d.stoolWarning ? STOOL_WARNING_RING : APP_CONFIG.diaper.wetChartColour}
                    strokeWidth="1.5"
                  />
                ))}
            {(k === 'meal' || k === 'medicine') &&
              (k === 'meal' ? data.dayMeals : data.doses).map((m) => <circle key={m.id} cx={x(m.min)} cy={y(i)} r={4.5} fill={DATA_KINDS[k].chart} />)}
            {(k === 'sleep' || k === 'bath' || k === 'activity' || k === 'fussy') &&
              bars[k].map((s) => (
                <rect
                  key={s.id}
                  x={x(s.fromMin)}
                  y={y(i) - TRACK_H}
                  width={Math.max(2.5, x(s.toMin) - x(s.fromMin))}
                  height={TRACK_H * 2}
                  rx="3"
                  fill={DATA_KINDS[k].chart}
                  opacity={s.running ? 0.55 : 1}
                />
              ))}
          </g>
        ))}
        {nowMin !== null && <line x1={x(nowMin)} y1={2} x2={x(nowMin)} y2={bottom} strokeWidth="1.5" className="stroke-red-500 dark:stroke-red-400" />}
      </svg>
    </div>
  );
};
