import React from 'react';
import { UnitConverter } from '../../data/growthStandards';
import { type DailyReport, type ReportInputs, clockOf, diaperWords, measureWords, sleepWords } from '../../lib/careReport';
import type { UnitSystem } from '../../types';
import { formatMl } from '../../utils/mlAmount';
import { formatSleepMinutes } from '../../utils/sleepSummary';
import { ReportDayTimeline } from './ReportDayTimeline';
import { Events, Notes, Section, Summary, Tile, TimedList } from './reportParts';

export const DailyReportBody: React.FC<{ report: DailyReport; inputs: ReportInputs; unitSystem: UnitSystem }> = ({ report: r, inputs, unitSystem }) => {
  const f = r.facts;
  const usually = (v: number | null, format: (n: number) => string) => v !== null && `usually ${format(v)}`;
  if (r.empty) {
    return (
      <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400">
        {f.running ? 'Nothing logged yet today.' : 'Nothing was logged on this day.'}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <Summary lines={r.summary} />
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Milk" value={f.milkMl !== null ? `${formatMl(f.milkMl)} mL` : f.feeds !== null ? `${f.feeds} ${f.feeds === 1 ? 'feed' : 'feeds'}` : 'Not logged'} lines={[usually(r.usual.milkMl, (n) => `${Math.round(n)} mL`)]} />
        <Tile label="Sleep" value={f.sleepMin !== null ? formatSleepMinutes(f.sleepMin) : 'Not logged'} lines={[usually(r.usual.sleepMin, formatSleepMinutes)]} />
        <Tile label="Diapers" value={f.diapers !== null ? String(f.diapers) : 'Not logged'} lines={[usually(r.usual.diapers, (n) => String(Math.round(n)))]} />
      </div>
      <Events events={r.events} />
      <ReportDayTimeline date={r.date} inputs={inputs} />

      {f.feeds !== null && (
        <Section title="Feeds" kind="milk" right={`${f.feeds} ${f.feeds === 1 ? 'feed' : 'feeds'}${f.nightFeeds ? `, ${f.nightFeeds} at night` : ''}`}>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {[
              r.range && `Target range ${r.range.minMl} to ${r.range.maxMl} mL`,
              f.longestGapMin !== null && `longest gap ${formatSleepMinutes(f.longestGapMin)}`,
              f.breastfeeds > 0 && `${formatSleepMinutes(f.breastfeedMin)} breastfeeding, not in mL`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <TimedList rows={r.feeds} />
        </Section>
      )}
      {r.meals.length > 0 && (
        <Section title="Meals" kind="meal">
          <TimedList rows={r.meals} />
        </Section>
      )}
      {f.sleepMin !== null && (
        <Section title="Sleep" kind="sleep" right={`${f.naps} ${f.naps === 1 ? 'nap' : 'naps'}`}>
          <p className="text-sm text-stone-700 dark:text-stone-200">{sleepWords(f)}</p>
          {f.longestSleep && (
            <p className="text-sm text-stone-700 dark:text-stone-200">
              Longest sleep {formatSleepMinutes(f.longestSleep.min)}, {clockOf(f.longestSleep.startMs)} to {clockOf(f.longestSleep.endMs)}
            </p>
          )}
        </Section>
      )}
      {f.diapers !== null && diaperWords(f) && (
        <Section title="Diapers" kind="diaper">
          <p className="text-sm text-stone-700 dark:text-stone-200">{diaperWords(f)}</p>
        </Section>
      )}
      {r.doses.length > 0 && (
        <Section title="Medicine" kind="medicine">
          <TimedList rows={r.doses} />
        </Section>
      )}
      {r.activities.length > 0 && (
        <Section title="Bath and activities" kind="activity">
          <TimedList rows={r.activities} />
        </Section>
      )}
      {f.pumpSessions > 0 && (
        <Section title="Pumping" kind="pump">
          <p className="text-sm text-stone-700 dark:text-stone-200">
            {f.pumpSessions} {f.pumpSessions === 1 ? 'session' : 'sessions'}
            {f.pumpedMl ? `, ${formatMl(f.pumpedMl)} mL` : ''}
          </p>
        </Section>
      )}
      {r.measures.length > 0 && (
        <Section title="Measured" kind="growth">
          <TimedList
            rows={r.measures.map((m) => ({
              time: m.time,
              text: measureWords(m, (kg) => UnitConverter.formatWeight(kg, unitSystem), (cm) => UnitConverter.formatLength(cm, unitSystem)),
            }))}
          />
        </Section>
      )}
      <Notes notes={r.notes} />
    </div>
  );
};
