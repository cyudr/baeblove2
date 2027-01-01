import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, List } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useFeedingStage } from '../../lib/feedingStage';
import { readTimer } from '../../lib/sleepTimerStore';
import { DayRhythm } from '../views/routine/RhythmViews';
import type { PlannedFeedSlot } from '../../utils/milkPlan';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';

/**
 * Overview "Day at a glance": the Rhythms Day timeline in the owner's plain layout (Jan 1 2027).
 * No legend, kind buttons or totals (Routine's Rhythms has them); earlier days, zoom and every kind stay.
 */
export const OverviewToday: React.FC<{ onNavigateTab: (tab: string) => void; plannedFeeds?: PlannedFeedSlot[] }> = ({
  onNavigateTab,
  plannedFeeds,
}) => {
  const { activeProfile, routineRecords, sleep, meals, health } = useApp();
  const profileRoutine = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  const showMeals = useFeedingStage().mealCards;
  // A sleep timer started elsewhere (another phone, another tab) shows without waiting for the next redraw.
  const [, setTick] = useState(0);
  useEffect(() => {
    const tick = () => setTick((n) => n + 1);
    const id = window.setInterval(tick, 15_000);
    window.addEventListener('storage', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('storage', tick);
    };
  }, []);

  if (activeProfile?.type === 'fetal') return null;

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
      <DayRhythm
        glance={{
          title: <h2 className="text-sm font-bold text-stone-900 dark:text-white min-[380px]:whitespace-nowrap">Day at a glance</h2>,
          right: (isToday) => (
            <button
              type="button"
              onClick={openRecords}
              aria-label="All records"
              className="-my-2.5 -mr-1.5 min-h-11 px-1.5 flex items-center gap-0.5 text-xs whitespace-nowrap text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              {isToday ? (
                <>
                  <span className="hidden min-[380px]:inline">All records</span>
                  <span className="min-[380px]:hidden">Records</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              ) : (
                <List className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          ),
        }}
        routine={profileRoutine}
        meals={meals.activeRecords}
        sleep={sleep.activeRecords}
        medicine={health.activeRecords}
        runningSleep={readTimer(activeProfile?.id)}
        showMeals={showMeals}
        plannedFeeds={plannedFeeds}
      />
    </section>
  );
};
