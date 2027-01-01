import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useElementWidth } from '../../hooks/useElementWidth';
import { clockHourMarks } from '../../lib/dayTimes';
import { DATA_KINDS } from '../../lib/dataKinds';
import { ChartTipFrame } from '../charts/ChartTip';
import { DayItemTip } from '../views/routine/rhythm/DayItemTip';
import { WET, buildDayItems, diaperShare } from '../views/routine/rhythm/dayRhythmData';
import { DAY_MIN } from '../views/routine/rhythm/rhythmShared';
import { useTodayMarks } from './useTodayMarks';

const LABEL_W = 56;
const LANE_H = 27;
const TRACK_H = 8;
const PAD = 6;
/** How far from a mark, in px, a tap still counts as on it. */
const REACH = 22;

/**
 * Overview "Day at a glance": today only, one lane each for milk, meals (once on meals), diapers and
 * sleep (owner's layout, Jan 1 2027). Tap a mark for its details. Other days, the other kinds and
 * editing are on the Rhythms Day timeline in Routine.
 */
export const OverviewToday: React.FC<{ onNavigateTab: (tab: string) => void }> = ({ onNavigateTab }) => {
  const { activeProfile } = useApp();
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const [pickKey, setPickKey] = useState<string | null>(null);
  const { date, data, showMeals, nowMin } = useTodayMarks();

  if (activeProfile?.type === 'fetal') return null;

  const lanes = (['milk', 'meal', 'diaper', 'sleep'] as const).filter((k) => k !== 'meal' || showMeals);
  const x = (min: number) => LABEL_W + PAD + (min / DAY_MIN) * (W - LABEL_W - PAD * 2);
  const y = (lane: number) => 4 + lane * LANE_H + LANE_H / 2;
  const bottom = 4 + lanes.length * LANE_H;
  const H = bottom + 22;
  const key = (kind: string, id: string | number) => `${date}|${kind}:${id}`;
  const items = buildDayItems(date, data, x);
  const picked = pickKey === null ? null : items.find((it) => it.key === pickKey) ?? null;

  const pick = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const lane = lanes[Math.floor((((e.clientY - box.top) / box.height) * H - 4) / LANE_H)];
    let best: string | null = null;
    let reach = REACH;
    for (const it of items) {
      if (it.lane !== lane) continue;
      const d = Math.max(0, it.x1 - px, px - it.x2);
      if (d < reach) {
        best = it.key;
        reach = d;
      }
    }
    setPickKey((was) => (was === best ? null : best));
  };

  const openRecords = () => {
    onNavigateTab('routine');
    // Routine may still be loading: wait for its Records card, for up to 3 seconds.
    let tries = 0;
    const find = () => {
      const el = document.getElementById('routine-records');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if ((tries += 1) < 30) window.setTimeout(find, 100);
    };
    window.setTimeout(find, 100);
  };

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 sm:p-5 flex flex-col gap-2 transition-colors">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-stone-900 dark:text-white">Day at a glance</h2>
        <button
          type="button"
          onClick={openRecords}
          className="-my-2.5 -mr-1.5 min-h-11 px-1.5 flex items-center gap-0.5 text-xs text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
        >
          All records
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <ChartTipFrame
        activeKey={picked?.key ?? null}
        placement="above"
        onDismiss={() => setPickKey(null)}
        tip={picked ? <DayItemTip item={picked} onClose={() => setPickKey(null)} /> : null}
      >
        <div ref={ref} className="w-full">
          <svg
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="block select-none cursor-pointer"
            role="img"
            aria-label={`Today: ${data.feeds.length} feeds, ${showMeals ? `${data.dayMeals.length} meals, ` : ''}${data.diapers.length} diapers, ${data.sleeps.length} sleeps`}
            onClick={pick}
          >
            {lanes.map((k, i) => (
              <React.Fragment key={k}>
                <text x="0" y={y(i) + 4} fontSize="11.5" fontWeight="600" className="fill-stone-600 dark:fill-stone-300">
                  {DATA_KINDS[k].label}
                </text>
                <rect x={LABEL_W} y={y(i) - TRACK_H / 2} width={W - LABEL_W} height={TRACK_H} rx={TRACK_H / 2} className="fill-stone-100 dark:fill-stone-800" />
                {k === 'milk' &&
                  data.feeds.map((f) => (
                    <circle
                      key={f.id}
                      data-tip-key={key('milk', f.id)}
                      cx={x(f.min)}
                      cy={y(i)}
                      r={f.ml > 0 ? 5 : 3.5}
                      className={f.ml <= 0 && f.breastfed ? 'fill-violet-600' : f.ebm > f.formula ? 'fill-emerald-500' : 'fill-amber-500'}
                    />
                  ))}
                {k === 'meal' &&
                  data.dayMeals.map((m) => (
                    <circle key={m.id} data-tip-key={key('meal', m.id)} cx={x(m.min)} cy={y(i)} r="5" fill={DATA_KINDS.meal.chart} />
                  ))}
                {k === 'diaper' &&
                  data.diapers.map((d) => (
                    <circle key={d.id} data-tip-key={key('diaper', d.id)} cx={x(d.min)} cy={y(i)} r={4 + diaperShare(d.load) * 3} fill={WET} />
                  ))}
                {k === 'sleep' &&
                  data.sleeps.map((s) => (
                    <rect
                      key={s.id}
                      data-tip-key={key('sleep', s.id)}
                      x={x(s.fromMin)}
                      y={y(i) - 4.5}
                      width={Math.max(2, x(s.toMin) - x(s.fromMin))}
                      height="9"
                      rx="3"
                      fill={DATA_KINDS.sleep.chart}
                    />
                  ))}
              </React.Fragment>
            ))}
            <rect x={x(nowMin) - 0.75} y="2" width="1.5" height={bottom} className="fill-red-600 dark:fill-red-500" />
            {clockHourMarks(6).map(({ at, hour }) => (
              <text
                key={at}
                x={at > 23 ? W : x(at * 60)}
                y={H - 4}
                fontSize="11"
                textAnchor={at > 23 ? 'end' : 'middle'}
                className="fill-stone-500 dark:fill-stone-400 font-mono"
              >
                {`${hour}:00`}
              </text>
            ))}
          </svg>
        </div>
      </ChartTipFrame>
    </section>
  );
};
