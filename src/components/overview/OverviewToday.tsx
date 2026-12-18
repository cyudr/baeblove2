import React, { useMemo } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { readTimer } from '../../lib/sleepTimerStore';
import { DayRhythm } from '../views/routine/RhythmViews';
import { doesRecordMatchProfile, withNursingLatchFeeds } from '../../utils/careInterpreter';
import { getProfileAgeDays } from '../../utils/stageTimeline';

/**
 * Overview "Today" (data organisation plan step 7): one day timeline across milk feeds and
 * latches, meals, diapers and sleep. The "Latest" records list was removed at the owner's ask
 * (Dec 18 2026). Reads the same data as the tabs, so the numbers always match.
 */
export const OverviewToday: React.FC<{ onNavigateTab: (tab: string) => void }> = () => {
  const { activeProfile, routineRecords, activeBreastfeedingSessions, sleep, meals, health } = useApp();

  const profileRoutine = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  const timelineRoutine = useMemo(
    () => withNursingLatchFeeds(profileRoutine, activeBreastfeedingSessions),
    [profileRoutine, activeBreastfeedingSessions]
  );
  const mealAge = getProfileAgeDays(activeProfile);
  const showMeals = meals.activeRecords.length > 0 || mealAge === null || mealAge >= APP_CONFIG.meals.startAgeDays;

  if (activeProfile?.type === 'fetal') return null;

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 sm:p-5 flex flex-col gap-3 transition-colors">
      <h2 className="text-sm font-bold text-stone-900 dark:text-white">Day at a glance</h2>
      <DayRhythm
        routine={timelineRoutine}
        meals={meals.activeRecords}
        sleep={sleep.activeRecords}
        medicine={health.activeRecords}
        runningSleep={readTimer(activeProfile?.id)}
        showMeals={showMeals}
      />
    </section>
  );
};
