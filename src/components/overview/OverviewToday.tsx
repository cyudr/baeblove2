import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { readTimer } from '../../lib/sleepTimerStore';
import { DayRhythm } from '../views/routine/RhythmViews';
import {
  doesRecordMatchProfile,
  formatFeedingMethodLabel,
  getRoutineRecordDate,
  normalizeRoutineTimeHHMM,
  withNursingLatchFeeds,
} from '../../utils/careInterpreter';
import { formatSleepMinutes, sleepSpan } from '../../utils/sleepSummary';
import { getProfileAgeDays } from '../../utils/stageTimeline';
import { formatDayLabel, toYmd } from '../../utils/dayLabel';

interface LatestRow {
  key: string;
  kind: DataKind;
  date: string;
  time: string;
  title: string;
  value: string;
  /** Tab id (App's navigateToTab) that holds the record. */
  tab: string;
}

/**
 * Overview "Today" (data organisation plan step 7): one day timeline across milk feeds and
 * latches, meals, diapers and sleep, and the latest five records of any kind, each opening the
 * tab that holds it. Reads the same data as the tabs, so the numbers always match.
 */
export const OverviewToday: React.FC<{ onNavigateTab: (tab: string) => void }> = ({ onNavigateTab }) => {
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

  const latest = useMemo<LatestRow[]>(() => {
    const rows: LatestRow[] = [];
    for (const r of profileRoutine) {
      const date = getRoutineRecordDate(r);
      if (!date) continue;
      const ml = (r.emb_mL ?? 0) + (r.formula_mL ?? 0);
      const feed = ml > 0 || (r.feed_duration_min ?? 0) > 0;
      rows.push({
        key: `r${r.id}`,
        kind: feed ? 'milk' : 'diaper',
        date,
        time: normalizeRoutineTimeHHMM(r.time) || '',
        title: feed ? formatFeedingMethodLabel(r.feeding_method) || 'Feed' : 'Diaper',
        value: feed ? (ml > 0 ? `${ml} mL` : `${r.feed_duration_min} min`) : r.diaper ?? '',
        tab: 'routine',
      });
    }
    for (const s of activeBreastfeedingSessions) {
      const latch = s.sessionType === 'latch';
      rows.push({
        key: `n${s.id}`,
        kind: latch ? 'latch' : 'pump',
        date: s.date,
        time: (s.time || '').slice(0, 5),
        title: latch ? 'Latch' : s.method === 'hand' ? 'Hand expression' : 'Pump',
        value: !latch && s.volumeMl ? `${s.volumeMl} mL` : s.durationMin > 0 ? `${s.durationMin} min` : '',
        tab: 'breastfeeding',
      });
    }
    for (const s of sleep.activeRecords) {
      if (!s.date) continue;
      const span = sleepSpan(s);
      rows.push({
        key: `s${s.id}`,
        kind: 'sleep',
        date: s.date,
        time: (s.time ?? '').slice(0, 5),
        title: s.sleep_type === 'night' ? 'Night sleep' : 'Nap',
        value: span ? formatSleepMinutes((span.end - span.start) / 60_000) : '',
        tab: 'routine',
      });
    }
    for (const m of meals.activeRecords) {
      if (!m.date) continue;
      rows.push({
        key: `m${m.id}`,
        kind: 'meal',
        date: m.date,
        time: (m.time ?? '').slice(0, 5),
        title: m.food || 'Meal',
        value: m.amount ?? '',
        tab: 'routine',
      });
    }
    for (const h of health.activeRecords) {
      if (!h.date || (h.kind ?? 'medicine') !== 'medicine' || !(h.medicine ?? '').trim()) continue;
      rows.push({
        key: `h${h.id}`,
        kind: 'medicine',
        date: h.date,
        time: (h.time ?? '').slice(0, 5),
        title: h.medicine ?? 'Medicine',
        value: h.dose !== null && h.dose !== undefined ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : '',
        tab: 'routine',
      });
    }
    return rows
      .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`))
      .slice(0, APP_CONFIG.ui.foldedLogPreviewCount);
  }, [profileRoutine, activeBreastfeedingSessions, sleep.activeRecords, meals.activeRecords, health.activeRecords]);

  if (activeProfile?.type === 'fetal') return null;
  const today = toYmd(new Date());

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
      <div className="border-t border-stone-100 dark:border-stone-800 pt-2">
        <h3 className="text-xs font-bold text-stone-700 dark:text-stone-200 mb-1">Latest</h3>
        {latest.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">Nothing logged yet. Use the log buttons above.</p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {latest.map((r) => {
              const style = DATA_KINDS[r.kind];
              const Icon = style.icon;
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(r.tab)}
                    className="w-full min-h-11 py-1.5 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
                      <Icon className={`w-3.5 h-3.5 ${style.text}`} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-stone-900 dark:text-white truncate">{r.title}</span>
                      <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                        {r.date === today ? '' : `${formatDayLabel(r.date, today)} `}
                        <span className="font-mono tabular-nums">{r.time}</span>
                      </span>
                    </span>
                    <span className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white shrink-0">{r.value}</span>
                    <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
