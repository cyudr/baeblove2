import React, { useCallback, useMemo } from 'react';
import { careDayStartMs, timeInWords } from '../../../../lib/dayTimes';
import type { HealthRecord, MealRecord, SleepRecord } from '../../../../types';
import { useApp } from '../../../../context/AppContext';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import { formatSleepMinutes, getSleepSpans } from '../../../../utils/sleepSummary';
import { type RhythmEditTarget } from '../../../charts/RhythmEdit';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import { DailyBars, useStripSetup } from './DailyBars';
import { type DayValue, TrendLayout, useRhythmDays, useRhythmEnd } from './rhythmRange';
import {
  avgOfLogged,
  firstDate,
  isMedicineDose,
  lastDays,
  oneDecimal,
  recordDay,
} from './rhythmShared';

// Moved out of RhythmViews.tsx with the code unchanged.

export const SleepTrend: React.FC<{ sleep: SleepRecord[] }> = ({ sleep }) => {
  const { dayTimes } = useApp();
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const spans = useMemo(() => getSleepSpans(sleep), [sleep]);
  const valueFor = useMemo(
    () =>
      (date: string): DayValue => {
        const start = careDayStartMs(date);
        const stop = careDayStartMs(date, 1);
        let nap = 0;
        let night = 0;
        const by: Array<string | null> = [];
        for (const { record, span } of spans) {
          const overlap = Math.min(span.end, stop) - Math.max(span.start, start);
          if (overlap <= 0) continue;
          by.push(record.name);
          if (record.sleep_type === 'night') night += overlap / 3_600_000;
          else nap += overlap / 3_600_000;
        }
        return { date, parts: [night, nap], by };
      },
    [spans, dayTimes.dayBreak]
  );
  const values = useMemo<DayValue[]>(() => lastDays(days, end).map(valueFor), [valueFor, days, end]);
  const firstLogged = useMemo(() => firstDate(sleep.map((r) => r.date)), [sleep]);
  const setup = useStripSetup(firstLogged, days);
  const stripValues = useMemo(() => setup?.keys.map(valueFor) ?? null, [setup?.keys, valueFor]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const avg = avgOfLogged(values);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => {
      const start = careDayStartMs(date);
      const stop = careDayStartMs(date, 1);
      return spans
        .filter(({ span }) => Math.min(span.end, stop) - Math.max(span.start, start) > 0)
        .map(({ record }) => ({ kind: 'sleep', record }));
    },
    [spans, dayTimes.dayBreak]
  );
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Sleep"
      summary={`Average ${avg !== null ? `${oneDecimal(avg)} h` : '—'}`}
      legend={[
        { label: 'Night', colour: DATA_KINDS.sleep.chart },
        { label: 'Nap', colour: DATA_KINDS.sleep.chart, opacity: 0.45 },
      ]}
      note={`Hours asleep per day, counted from ${timeInWords(dayTimes.dayBreak)}. A sleep over that time is split there.`}
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.sleep.chart, opacity: 1 },
            { fill: DATA_KINDS.sleep.chart, opacity: 0.45 },
          ]}
          format={(h) => `${oneDecimal(h)} h`}
          formatPart={(h) => formatSleepMinutes(h * 60)}
          partLabels={['Night', 'Nap']}
          ariaLabel={`Sleep hours per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which sleep to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No sleep logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

export const MealsTrend: React.FC<{ meals: MealRecord[] }> = ({ meals }) => {
  const { dayTimes } = useApp();
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const dates = useMemo(() => lastDays(days, end), [days, end]);
  const valueFor = useMemo(() => {
    const byDate = new Map<string, MealRecord[]>();
    for (const m of meals) {
      const day = recordDay(m);
      if (day) byDate.set(day, [...(byDate.get(day) ?? []), m]);
    }
    return (date: string): DayValue => {
      const day = byDate.get(date) ?? [];
      const first = day.filter((m) => m.first_time).length;
      return { date, parts: [day.length - first, first], by: day.map((m) => m.name) };
    };
  }, [meals, dayTimes.dayBreak]);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => meals.filter((m) => recordDay(m) === date).map((record) => ({ kind: 'meal', record })),
    [meals, dayTimes.dayBreak]
  );
  const values = useMemo<DayValue[]>(() => dates.map(valueFor), [valueFor, dates]);
  const firstLogged = useMemo(() => firstDate(meals.map(recordDay)), [meals]);
  const setup = useStripSetup(firstLogged, days);
  const stripValues = useMemo(() => setup?.keys.map(valueFor) ?? null, [setup?.keys, valueFor]);
  const newFoods = values.reduce((a, v) => a + v.parts[1], 0);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const avg = avgOfLogged(values);
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Meals"
      summary={`Average ${avg !== null ? oneDecimal(avg) : '—'} a day`}
      legend={[
        { label: 'Meal', colour: DATA_KINDS.meal.chart, opacity: 0.45 },
        { label: 'New food', colour: DATA_KINDS.meal.chart },
      ]}
      note={`Meals per day. ${newFoods} new ${newFoods === 1 ? 'food' : 'foods'} tried in these ${days} days.`}
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.meal.chart, opacity: 0.45 },
            { fill: DATA_KINDS.meal.chart, opacity: 1 },
          ]}
          format={oneDecimal}
          partLabels={['Meals', 'New foods']}
          ariaLabel={`Meals per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which meal to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No meals logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};

/** Medicine doses per day; the most given medicine is the solid part of each bar. */
export const MedicineTrend: React.FC<{ medicine: HealthRecord[] }> = ({ medicine }) => {
  const { dayTimes } = useApp();
  const [days, setDays, sharedRange] = useRhythmDays();
  const end = useRhythmEnd();
  const dates = useMemo(() => lastDays(days, end), [days, end]);
  const doses = useMemo(() => medicine.filter((h) => isMedicineDose(h) && h.date), [medicine]);
  const { values, perMedicine, topKey } = useMemo(() => {
    const inRange = doses.filter((h) => recordDay(h)! >= dates[0] && recordDay(h)! <= dates[dates.length - 1]);
    const counts = new Map<string, { name: string; count: number }>();
    for (const h of inRange) {
      const name = (h.medicine ?? '').trim();
      const key = name.toLowerCase();
      const c = counts.get(key) ?? { name, count: 0 };
      c.count += 1;
      counts.set(key, c);
    }
    const ranked = Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count);
    const topKey = ranked[0]?.[0] ?? null;
    const vals: DayValue[] = dates.map((date) => {
      const day = inRange.filter((h) => recordDay(h) === date);
      const top = day.filter((h) => (h.medicine ?? '').trim().toLowerCase() === topKey).length;
      return { date, parts: [top, day.length - top], by: day.map((h) => h.name) };
    });
    return { values: vals, perMedicine: ranked.map(([, v]) => v), topKey };
  }, [doses, dates, dayTimes.dayBreak]);
  const firstLogged = useMemo(() => firstDate(doses.map(recordDay)), [doses]);
  const editTargets = useCallback(
    (date: string): RhythmEditTarget[] => doses.filter((h) => recordDay(h) === date).map((record) => ({ kind: 'medicine', record })),
    [doses, dayTimes.dayBreak]
  );
  const setup = useStripSetup(firstLogged, days);
  // The strip splits every day by the medicine given most in the days in view.
  const stripValues = useMemo(() => {
    if (!setup) return null;
    const byDate = new Map<string, HealthRecord[]>();
    for (const h of doses) byDate.set(recordDay(h)!, [...(byDate.get(recordDay(h)!) ?? []), h]);
    return setup.keys.map((date): DayValue => {
      const day = byDate.get(date) ?? [];
      const top = day.filter((h) => (h.medicine ?? '').trim().toLowerCase() === topKey).length;
      return { date, parts: [top, day.length - top], by: day.map((h) => h.name) };
    });
  }, [setup?.keys, doses, topKey, dayTimes.dayBreak]);
  const any = values.some((v) => v.parts[0] + v.parts[1] > 0);
  const anyInStrip = Boolean(stripValues?.some((v) => v.parts[0] + v.parts[1] > 0));
  const total = perMedicine.reduce((a, m) => a + m.count, 0);
  return (
    <TrendLayout
      days={days}
      onDaysChange={setDays}
      sharedRange={sharedRange}
      endDate={end}
      title="Medicine"
      summary={`${total} ${total === 1 ? 'dose' : 'doses'}`}
      legend={
        perMedicine.length > 1
          ? [
              { label: perMedicine[0].name, colour: DATA_KINDS.medicine.chart },
              { label: 'Other medicines', colour: DATA_KINDS.medicine.chart, opacity: 0.45 },
            ]
          : [{ label: perMedicine[0]?.name || 'Dose', colour: DATA_KINDS.medicine.chart }]
      }
      note={
        perMedicine.length > 0
          ? `Doses per day: ${perMedicine.map((m) => `${m.name} ${m.count}`).join(', ')}.`
          : 'Doses per day.'
      }
    >
      {any || anyInStrip ? (
        <DailyBars
          values={stripValues ?? values}
          strip={setup?.strip}
          colours={[
            { fill: DATA_KINDS.medicine.chart, opacity: 1 },
            { fill: DATA_KINDS.medicine.chart, opacity: 0.45 },
          ]}
          format={oneDecimal}
          partLabels={perMedicine.length > 1 ? [perMedicine[0].name, 'Other medicines'] : [perMedicine[0]?.name || 'Doses', '']}
          ariaLabel={`Medicine doses per day, last ${days} days`}
          editTargets={editTargets}
          editPickTitle="Which dose to edit?"
        />
      ) : null}
      {!any && (
        <p className="text-xs text-stone-500 dark:text-stone-400">No medicine doses logged in the last {days} days.</p>
      )}
    </TrendLayout>
  );
};
