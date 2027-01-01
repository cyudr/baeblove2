import React, { useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import {
  compareWeeks,
  latchWeek,
  outputByTimeOfDay,
  powerCourseResult,
  powerPumpDays,
  sideOutputSplit,
  supplyVsIntakeToday,
} from '../../utils/nursingInsights';
import type { BreastfeedingScheduleSettings, BreastfeedingSession, RoutineRecord } from '../../types';
import { roundMl } from '../../utils/mlAmount';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';

const hourLabel = (h: number) => `${String(h % 24).padStart(2, '0')}`;

/**
 * Nursing insights: week against last week, today's supply against intake, left against right
 * output and the best time of day to express. Each block shows only when the log has the data.
 */
export const NursingInsights: React.FC<{
  sessions: BreastfeedingSession[];
  routine: RoutineRecord[];
  schedule: BreastfeedingScheduleSettings;
}> = ({ sessions, routine, schedule }) => {
  const course = schedule.powerPumpCourse ?? null;
  const courseResult = useMemo(() => (course ? powerCourseResult(course, sessions) : null), [course, sessions]);
  const week = useMemo(() => compareWeeks(sessions), [sessions]);
  const latch = useMemo(() => latchWeek(sessions), [sessions]);
  const supply = useMemo(() => supplyVsIntakeToday(sessions, routine), [sessions, routine]);
  const sides = useMemo(() => sideOutputSplit(sessions), [sessions]);
  const hours = useMemo(() => outputByTimeOfDay(sessions), [sessions]);
  const lastPowerDay = useMemo(() => powerPumpDays(sessions).slice(-1)[0] ?? null, [sessions]);

  if (!week && !latch && !supply && !sides && !hours && !courseResult) return null;

  const best = hours?.find((b) => b.isBest) ?? null;
  const maxLatch = latch ? Math.max(1, ...latch.days.map((d) => d.minutes)) : 1;
  const maxAvg = hours ? Math.max(1, ...hours.map((b) => b.avgMl)) : 1;
  // The arrow, the colour and the number all come from the same rounded change.
  const weekChange = week && week.prevAvgMl !== null ? roundMl(week.thisAvgMl - week.prevAvgMl) : null;
  const courseChange = courseResult ? roundMl(courseResult.afterAvgMl - courseResult.beforeAvgMl) : 0;
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;
  const label = 'text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300';

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 space-y-4 transition-colors">
      <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Insights</h3>

      {latch && (
        <div className="space-y-1.5">
          <div className={label}>Latching, last 7 days</div>
          <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-2xl font-black font-mono text-stone-900 dark:text-white">{latch.totalMin}</span>
            <span className="text-xs text-stone-600 dark:text-stone-300">
              min in total, {latch.prevTotalMin === null ? 'none logged the week before' : `${latch.prevTotalMin} min the week before`}
            </span>
          </div>
          <div
            className="flex items-end gap-1 h-24"
            role="img"
            aria-label={`Latching minutes a day: ${latch.days.map((d) => `${formatDateWords(d.date)} ${d.minutes}`).join(', ')}`}
          >
            {latch.days.map((d) => (
              <div key={d.date} className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-0.5">
                <span className="text-[0.625rem] font-mono tabular-nums text-stone-600 dark:text-stone-300">{d.minutes || ''}</span>
                <div
                  className={`w-full rounded-t-md ${d.minutes > 0 ? 'bg-violet-600' : 'bg-stone-200 dark:bg-stone-800'}`}
                  style={{ height: d.minutes > 0 ? `${Math.max(6, Math.round((d.minutes / maxLatch) * 70))}%` : '2%' }}
                />
              </div>
            ))}
          </div>
          <div className="flex gap-1" aria-hidden="true">
            {latch.days.map((d) => (
              <span key={d.date} className="flex-1 text-center text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {Number(d.date.slice(8, 10))}
              </span>
            ))}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Minutes a day, {formatDateWords(latch.days[0].date)} to {formatDateWords(latch.days[6].date)}.
          </p>
        </div>
      )}

      {week && (
        <div className="space-y-1">
          <div className={label}>Last 7 days</div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
              {week.thisAvgMl}
            </span>
            <span className="text-xs text-stone-600 dark:text-stone-300">mL pumped a day</span>
            {weekChange !== null && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                  weekChange >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {weekChange > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : weekChange < 0 ? <TrendingDown className="w-3.5 h-3.5" /> : null}
                {weekChange === 0 ? 'same as before' : `${signed(weekChange)} mL a day`}
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            Last 7 full days
            {week.prevAvgMl !== null ? `, against ${week.prevAvgMl} mL a day the week before` : ''}.
            {lastPowerDay ? ` Last power pump: ${formatRecentDate(lastPowerDay)}.` : ''}
          </p>
        </div>
      )}

      {course && courseResult && (
        <div className="space-y-1">
          <div className={label}>Power pump course</div>
          <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-sm font-mono font-bold text-stone-600 dark:text-stone-300">
              {courseResult.beforeAvgMl}
            </span>
            <span className="text-xs text-stone-500 dark:text-stone-400">to</span>
            <span className="text-2xl font-black font-mono text-stone-900 dark:text-white">{courseResult.afterAvgMl}</span>
            <span className="text-xs text-stone-600 dark:text-stone-300">mL a day</span>
            {courseResult.changePct !== null && (
              <span
                className={`text-xs font-bold ${
                  courseChange >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {signed(courseChange)} mL
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            Average daily output in the {APP_CONFIG.breastfeeding.powerPump.course.compareDays} days before the{' '}
            {course.days}-day course that started {formatDateWords(course.startDate)}, against the {courseResult.afterDays} full
            day{courseResult.afterDays === 1 ? '' : 's'} since it ended.
          </p>
        </div>
      )}

      {supply && (
        <div className="space-y-1.5">
          <div className={label}>Supply and intake today</div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { k: 'Expressed', v: `${supply.expressedMl}`, tone: 'text-emerald-700 dark:text-emerald-400' },
              { k: 'Baby drank', v: `${supply.drunkMl}`, tone: 'text-sky-700 dark:text-sky-400' },
              {
                k: supply.netMl >= 0 ? 'To stash' : 'From stash',
                v: `${supply.netMl >= 0 ? '+' : '−'}${Math.abs(supply.netMl)}`,
                tone: supply.netMl >= 0 ? 'text-stone-900 dark:text-white' : 'text-amber-700 dark:text-amber-400',
              },
            ].map((c) => (
              <div
                key={c.k}
                className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-2.5 py-2 min-w-0"
              >
                <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 truncate">{c.k}</div>
                <div className={`text-lg font-black font-mono tabular-nums leading-tight ${c.tone}`}>
                  {c.v}
                  <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400"> mL</span>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            "Baby drank" counts expressed-milk bottles logged in Rhythms. Latch feeds are not measured.
          </p>
        </div>
      )}

      {sides && (
        <div className="space-y-1.5">
          <div className={label}>Left and right output</div>
          <div
            className="flex h-3 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700"
            role="img"
            aria-label={`Left ${sides.leftPct} percent, right ${100 - sides.leftPct} percent`}
          >
            <div className="bg-emerald-700" style={{ width: `${sides.leftPct}%` }} />
            <div className="w-0.5 bg-white dark:bg-stone-900" />
            <div className="flex-1 bg-emerald-400" />
          </div>
          <div className="flex justify-between text-xs tabular-nums text-stone-700 dark:text-stone-200">
            <span>
              <strong className="text-emerald-800 dark:text-emerald-300">Left</strong> {sides.leftMl} mL · {sides.leftPct}%
            </span>
            <span>
              {100 - sides.leftPct}% · {sides.rightMl} mL <strong className="text-emerald-600 dark:text-emerald-300">Right</strong>
            </span>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            {sides.sessions} session{sides.sessions === 1 ? '' : 's'} with both sides entered, last {sides.days} days.
          </p>
        </div>
      )}

      {hours && (
        <div className="space-y-1.5">
          <div className={label}>Best time of day</div>
          <div className="flex items-end gap-1 h-24" role="img" aria-label="Average output per session by time of day">
            {hours.map((b) => (
              <div key={b.startHour} className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-0.5">
                <span className="text-[0.625rem] font-mono tabular-nums text-stone-600 dark:text-stone-300">
                  {b.sessions > 0 ? b.avgMl : ''}
                </span>
                <div
                  className={`w-full rounded-t-md ${
                    b.isBest ? 'bg-emerald-600' : b.sessions > 0 ? 'bg-emerald-300 dark:bg-emerald-900' : 'bg-stone-200 dark:bg-stone-800'
                  }`}
                  style={{ height: b.sessions > 0 ? `${Math.max(6, Math.round((b.avgMl / maxAvg) * 70))}%` : '2%' }}
                />
              </div>
            ))}
          </div>
          <div className="flex gap-1" aria-hidden="true">
            {hours.map((b) => (
              <span key={b.startHour} className="flex-1 text-center text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {hourLabel(b.startHour)}
              </span>
            ))}
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
            {best ? (
              <>
                Most milk per session between{' '}
                <strong className="text-stone-900 dark:text-white">
                  {hourLabel(best.startHour)}:00 and {hourLabel(best.endHour)}:00
                </strong>
                , about {best.avgMl} mL.{' '}
              </>
            ) : null}
            Average mL per session by start hour, last {APP_CONFIG.breastfeeding.insights.hourLookbackDays} days.
          </p>
        </div>
      )}
    </div>
  );
};
