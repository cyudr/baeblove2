import { useMemo } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import type { ReportInputs } from '../../lib/careReport';
import { readTimer } from '../../lib/sleepTimerStore';
import {
  buildDailyWeightResolver,
  doesNoteMatchProfile,
  doesRecordMatchProfile,
  getAgeDaysOnDate,
  isMilkTargetEligibleOnDate,
  withNursingLatchFeeds,
} from '../../utils/careInterpreter';
import { shiftYmd, toYmd } from '../../utils/dayLabel';
import { milestoneTitle } from '../../utils/milestoneTitle';
import { computeDailyMilkRange } from '../../utils/milkTargets';

/** The active child's records around a period, ready for the reports. */
export function useReportInputs(from: string, to: string, nowMs: number): ReportInputs {
  const {
    activeProfile,
    routineRecords,
    activeBreastfeedingSessions,
    growthRecords,
    activeBabyMeasurements,
    activeCompletedMilestones,
    noteRecords,
    sleep,
    meals,
    health,
    activities,
    immunisations,
    activeMilkFormulaConfig,
    activeGrowthFormulaConfig,
    dayTimes,
    timeZone,
  } = useApp();

  return useMemo(() => {
    // Two days wider: a feed can belong to the one before it, and a sleep can start the day before.
    const first = shiftYmd(from, -2);
    const last = shiftYmd(to, 2);
    const near = <T extends { date?: string | null }>(rows: T[]) => rows.filter((r) => !r.date || (r.date >= first && r.date <= last));
    const mine = <T extends { profile_id: string | null; name: string | null }>(rows: T[]) =>
      activeProfile ? rows.filter((r) => doesRecordMatchProfile(r, activeProfile)) : [];
    const birthDate = activeProfile?.dateOfEvent?.slice(0, 10) ?? null;
    const growth = mine(growthRecords);
    const weightOn = buildDailyWeightResolver(growth, activeBabyMeasurements, activeProfile, activeGrowthFormulaConfig);
    return {
      routine: withNursingLatchFeeds(mine(near(routineRecords)), near(activeBreastfeedingSessions)),
      sleeps: near(sleep.activeRecords),
      runningSleep: readTimer(activeProfile?.id),
      meals: near(meals.activeRecords),
      health: near(health.activeRecords),
      activities: near(activities.activeRecords),
      sessions: near(activeBreastfeedingSessions),
      growth,
      checkups: activeBabyMeasurements,
      vaccines: immunisations.activeRecords,
      milestones: activeCompletedMilestones.map((m) => ({ date: m.dateAchieved.slice(0, 10), title: milestoneTitle(m) ?? 'Milestone' })),
      notes: noteRecords
        .filter((n) => doesNoteMatchProfile(n, activeProfile))
        .map((n) => ({ date: toYmd(new Date(n.created_at)), text: n.notes ?? '', by: n.name ?? '' })),
      birthDate,
      milkRange: (day) => {
        const weight = weightOn(day);
        if (!weight || !isMilkTargetEligibleOnDate(day, birthDate)) return null;
        return computeDailyMilkRange({
          weightKg: weight.weightKg,
          ageDays: getAgeDaysOnDate(day, birthDate),
          minRateMlPerKg: activeMilkFormulaConfig.minMlPerKg,
          maxRateMlPerKg: activeMilkFormulaConfig.maxMlPerKg,
          targetPct: activeMilkFormulaConfig.targetRangePct,
        });
      },
      nowMs,
    };
    // dayTimes and timeZone change what a day is.
  }, [
    from, to, nowMs, activeProfile, routineRecords, activeBreastfeedingSessions, growthRecords, activeBabyMeasurements,
    activeCompletedMilestones, noteRecords, sleep.activeRecords, meals.activeRecords, health.activeRecords,
    activities.activeRecords, immunisations.activeRecords, activeMilkFormulaConfig, activeGrowthFormulaConfig, dayTimes, timeZone,
  ]);
}

/** Days read before the first day of a report, for what is usual and the week before. */
export const REPORT_LEAD_DAYS = Math.max(APP_CONFIG.reports.usualDays, 7);
