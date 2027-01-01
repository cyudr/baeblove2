import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { careDayStartMs, careToday } from '../../lib/dayTimes';
import { DATA_KINDS } from '../../lib/dataKinds';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import { milkAmounts } from '../../utils/movingTotal';
import { getSleepSpans } from '../../utils/sleepSummary';
import { ReportsCard } from '../reports/ReportsCard';
import { DayBars, DayStrip } from './HubPictures';

/** Overview's Reports card: yesterday's feeds and sleep, and the milk of the last 7 full days, drawn small. */
export const OverviewReports: React.FC = () => {
  const { activeProfile, routineRecords, sleep } = useApp();
  const today = careToday();
  const milk = useMemo(
    () =>
      milkAmounts(activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : []).map((a) => ({
        ts: a.ts,
        ml: a.parts.reduce((x, y) => x + y, 0),
      })),
    [activeProfile, routineRecords]
  );
  const sleeps = useMemo(() => getSleepSpans(sleep.activeRecords).map((s) => s.span), [sleep.activeRecords]);
  const yesterday = careDayStartMs(today, -1);
  const todayStart = careDayStartMs(today);
  const week = Array.from({ length: 7 }, (_, i) => {
    const from = careDayStartMs(today, i - 7);
    const to = careDayStartMs(today, i - 6);
    return [milk.filter((m) => m.ts >= from && m.ts < to).reduce((sum, m) => sum + m.ml, 0)];
  });
  return (
    <ReportsCard
      className="shadow-xs"
      pictures={{
        daily: <DayStrip dayStartMs={yesterday} feeds={milk.filter((m) => m.ts >= yesterday && m.ts < todayStart).map((m) => m.ts)} sleeps={sleeps} />,
        weekly: <DayBars days={week} colours={[DATA_KINDS.milk.chart]} className="h-8" />,
      }}
    />
  );
};
