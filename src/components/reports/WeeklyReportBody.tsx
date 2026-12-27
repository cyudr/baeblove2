import React from 'react';
import { APP_CONFIG } from '../../appConfig';
import { UnitConverter } from '../../data/growthStandards';
import { DATA_KINDS } from '../../lib/dataKinds';
import { type WeeklyReport, clockOf, formatPerDay, weekTotalsWords, weightChangeWords } from '../../lib/careReport';
import type { UnitSystem } from '../../types';
import { formatDateWords } from '../../utils/formatDate';
import { formatSleepMinutes } from '../../utils/sleepSummary';
import { Events, Notes, Section, Summary, Tile } from './reportParts';
import { WeekBars } from './WeekBars';

const MILK = [
  { fill: DATA_KINDS.milk.chart, label: 'Breast milk' },
  { fill: DATA_KINDS.milk.chart, opacity: 0.5, label: 'Formula' },
];
const SLEEP = [
  { fill: DATA_KINDS.sleep.chart, label: 'Night' },
  { fill: DATA_KINDS.sleep.chart, opacity: 0.5, label: 'Naps' },
];
const DIAPERS = [
  { fill: APP_CONFIG.diaper.wetChartColour, label: 'Wet' },
  { fill: APP_CONFIG.diaper.stoolChartColours.BR, label: 'Dirty, or wet and dirty' },
];

export const WeeklyReportBody: React.FC<{ report: WeeklyReport; unitSystem: UnitSystem; onOpenDay: (date: string) => void }> = ({
  report: r,
  unitSystem,
  onOpenDay,
}) => {
  if (r.empty) {
    return <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400">Nothing was logged in this week.</p>;
  }
  const before = (v: number | null, format: (n: number) => string) => v !== null && `${format(v)} the week before`;
  const value = (v: number | null, format: (n: number) => string) => (v !== null ? format(v) : 'Not logged');
  const totals = weekTotalsWords(r);
  const has = (pick: (d: WeeklyReport['days'][number]) => number | null) => r.days.some((d) => pick(d) !== null);
  return (
    <div className="space-y-3">
      <Summary lines={r.summary} />
      <div>
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Milk a day" value={value(r.avg.milkMl, formatPerDay.milk)} lines={[before(r.avgBefore.milkMl, formatPerDay.milk)]} />
          <Tile label="Sleep a day" value={value(r.avg.sleepMin, formatPerDay.sleep)} lines={[before(r.avgBefore.sleepMin, formatPerDay.sleep)]} />
          <Tile label="Diapers a day" value={value(r.avg.diapers, formatPerDay.count)} lines={[before(r.avgBefore.diapers, formatPerDay.count)]} />
        </div>
        <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
          {r.finishedDays === 0
            ? 'Averages start once the first day of the week is over.'
            : `Averages of the days with that item logged${r.running ? ', without today' : ''}. ${r.loggedDays} of ${r.finishedDays} ${r.finishedDays === 1 ? 'day has' : 'days have'} records.`}
        </p>
      </div>
      <Events events={r.events} withDate />

      {has((d) => d.milkMl) && (
        <Section title="Milk" kind="milk" right="mL each day">
          <WeekBars
            days={r.days.map((d) => ({ date: d.date, running: d.running, parts: d.milkMl !== null ? [d.ebmMl, d.formulaMl] : null }))}
            colours={MILK}
            format={(n) => String(Math.round(n))}
            spoken={(n) => `${Math.round(n)} mL of milk`}
            target={r.range?.targetMl ?? null}
            onOpenDay={onOpenDay}
          />
          {r.avg.feeds !== null && (
            <p className="text-sm text-stone-700 dark:text-stone-200">
              {formatPerDay.count(r.avg.feeds)} feeds a day{r.avg.nightFeeds !== null ? `, ${formatPerDay.count(r.avg.nightFeeds)} of them at night` : ''}
            </p>
          )}
        </Section>
      )}
      {has((d) => d.sleepMin) && (
        <Section title="Sleep" kind="sleep" right="hours each day">
          <WeekBars
            days={r.days.map((d) => ({ date: d.date, running: d.running, parts: d.sleepMin !== null ? [d.nightSleepMin, Math.max(0, d.sleepMin - d.nightSleepMin)] : null }))}
            colours={SLEEP}
            format={(n) => (n / 60).toFixed(1)}
            spoken={(n) => `${formatSleepMinutes(n)} of sleep`}
            onOpenDay={onOpenDay}
          />
          <p className="text-sm text-stone-700 dark:text-stone-200">
            {[
              r.avg.naps !== null ? `${formatPerDay.count(r.avg.naps)} naps a day` : '',
              r.longestSleep ? `longest sleep ${formatSleepMinutes(r.longestSleep.min)}, from ${clockOf(r.longestSleep.startMs)} on ${formatDateWords(ymdOf(r.longestSleep.startMs))}` : '',
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </Section>
      )}
      {has((d) => d.diapers) && (
        <Section title="Diapers" kind="diaper" right="changes each day">
          <WeekBars
            days={r.days.map((d) => ({ date: d.date, running: d.running, parts: d.diapers !== null ? [d.diapers - d.dirty - d.mixed, d.dirty + d.mixed] : null }))}
            colours={DIAPERS}
            format={(n) => String(n)}
            spoken={(n) => `${n} diaper changes`}
            onOpenDay={onOpenDay}
          />
        </Section>
      )}
      {r.weight && (
        <Section title="Weight" kind="growth" right={`${formatDateWords(r.weight.date)}${r.weight.checkup ? ', at a checkup' : ''}`}>
          <p className="text-lg font-black font-mono tabular-nums leading-tight text-stone-900 dark:text-white">{UnitConverter.formatWeight(r.weight.kg, unitSystem)}</p>
          {r.weight.change && <p className="text-sm text-stone-700 dark:text-stone-200">{weightChangeWords(r.weight.change)}</p>}
        </Section>
      )}
      {r.medicines.length > 0 && (
        <Section title="Medicine" kind="medicine">
          <ul className="space-y-1 text-sm text-stone-700 dark:text-stone-200">
            {r.medicines.map((m) => (
              <li key={m.name}>
                {m.name}: {m.doses} {m.doses === 1 ? 'dose' : 'doses'}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {totals.length > 0 && (
        <Section title="Also this week">
          <p className="text-sm text-stone-700 dark:text-stone-200">{totals.join(' · ')}</p>
        </Section>
      )}
      <Notes notes={r.notes} withDate />
    </div>
  );
};

function ymdOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
