import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { careToday, toDayMinute } from '../../lib/dayTimes';
import { readTimer } from '../../lib/sleepTimerStore';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import { buildDayData, toSleepSpanRows } from '../views/routine/rhythm/dayRhythmData';

/**
 * What was logged today, for the day line on the Overview's green card.
 * Built by the same code as the Rhythms Day timeline, so they always agree.
 */
export function useTodayMarks() {
  const { activeProfile, routineRecords, sleep, meals, dayTimes } = useApp();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('storage', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('storage', tick);
    };
  }, []);

  const profileRoutine = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  const date = careToday(dayTimes);
  const running = readTimer(activeProfile?.id);
  const data = useMemo(
    () =>
      buildDayData(date, {
        routine: profileRoutine,
        meals: meals.activeRecords,
        medicine: [],
        sleepSpans: toSleepSpanRows(sleep.activeRecords, running),
        activities: [],
        runningBath: null,
        runningActivity: null,
        runningFussy: null,
      }),
    // `now` grows a running sleep; the timer object is read anew each time, so its start stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, profileRoutine, meals.activeRecords, sleep.activeRecords, running?.startMs, now, dayTimes]
  );
  const at = new Date(now);
  return { date, data, nowMin: toDayMinute(at.getHours() * 60 + at.getMinutes()) };
}
