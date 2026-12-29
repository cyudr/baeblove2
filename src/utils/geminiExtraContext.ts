import { APP_CONFIG } from '../appConfig';
import { careDayOf, careDayOfDateTime, careToday } from '../lib/dayTimes';
import type {
  BreastfeedingSession,
  ChildProfile,
  CompletedMilestone,
  HealthRecord,
  MealRecord,
  MilkStashItem,
  SleepRecord,
  ActivityRecord,
} from '../types';
import { milestoneTitle } from './milestoneTitle';
import { nextSgTouchpoint } from '../data/sgChildHealthBooklet';
import { getProfileAgeDays, getStageStops, stopIndexForAge } from './stageTimeline';
import { getSleepSpans, joinSleeps } from './sleepSummary';
import { activityKindOf, activityMinutes, activityTitle } from './activitySummary';
import { summariseMeals, hasReaction } from './mealSummary';

export interface GeminiExtraInput {
  activeProfile: ChildProfile | undefined;
  sleepRecords: SleepRecord[];
  /** Bath and activities (optional, so older callers still build). */
  activityRecords?: ActivityRecord[];
  mealRecords: MealRecord[];
  healthRecords: HealthRecord[];
  nursingSessions: BreastfeedingSession[];
  stashItems: MilkStashItem[];
  milestones: CompletedMilestone[];
}

/**
 * Context lines for Ask Gemini beyond growth and routine: sleep, meals, medicine, nursing,
 * milk stash, milestones and the current stage. Only logged data; sections with nothing
 * logged say so in one line.
 */
export function buildGeminiExtraSections(input: GeminiExtraInput): string[] {
  const { activeProfile, sleepRecords, activityRecords = [], mealRecords, healthRecords, nursingSessions, stashItems, milestones } = input;
  const limits = APP_CONFIG.ai.contextLimits;
  const lines: string[] = [];

  // Stage and next checkup
  const ageDays = getProfileAgeDays(activeProfile);
  if (activeProfile && ageDays !== null) {
    lines.push('', '=== STAGE ===');
    const stops = getStageStops(activeProfile.type === 'fetal');
    const stop = stops[stopIndexForAge(stops, ageDays)];
    if (stop) lines.push(`Current stage: ${stop.label}`);
    if (activeProfile.type !== 'fetal') {
      const tp = nextSgTouchpoint(ageDays);
      if (tp) {
        const inDays = Math.round(tp.months * APP_CONFIG.calendar.daysPerMonth) - ageDays;
        lines.push(`Next Singapore developmental screening touchpoint: ${tp.label}, in about ${Math.max(0, inDays)} days`);
      }
    }
  }
  if (activeProfile?.type === 'fetal') return lines;

  // Sleep
  const spans = getSleepSpans(sleepRecords);
  lines.push('', `=== SLEEP (${spans.length} logged sleeps) ===`);
  if (spans.length === 0) {
    lines.push('No sleep logged.');
  } else {
    const byDay = new Map<string, { min: number; naps: number }>();
    for (const { span } of spans) {
      const day = careDayOf(span.start);
      const cur = byDay.get(day) ?? { min: 0, naps: 0 };
      cur.min += (span.end - span.start) / 60_000;
      byDay.set(day, cur);
    }
    for (const j of joinSleeps(spans)) {
      const cur = byDay.get(careDayOf(j.start));
      if (cur && j.parts[0].record.sleep_type !== 'night') cur.naps += 1;
    }
    lines.push('Sleep per start date (newest first):');
    for (const [day, v] of [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, limits.maxSleepDays)) {
      lines.push(`- ${day}: total=${Math.round(v.min)}min, naps=${v.naps}`);
    }
  }

  // Bath and activities (Routine Activity card)
  lines.push('', `=== BATH AND ACTIVITIES (${activityRecords.length} logged) ===`);
  if (activityRecords.length === 0) {
    lines.push('No bath or activity logged.');
  } else {
    const byDay = new Map<string, Map<string, number>>();
    for (const r of activityRecords) {
      const day = r.date ? careDayOfDateTime(r.date, r.time) : '';
      const label = activityKindOf(r) === 'bath' ? 'bath' : activityKindOf(r) === 'fussy' ? 'fussy or crying' : activityTitle(r);
      const cur = byDay.get(day) ?? new Map<string, number>();
      cur.set(label, (cur.get(label) ?? 0) + (activityMinutes(r) ?? 0));
      byDay.set(day, cur);
    }
    lines.push('Minutes per day and activity (newest first):');
    for (const [day, m] of [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, limits.maxSleepDays)) {
      lines.push(`- ${day}: ${[...m.entries()].map(([k, v]) => `${k}=${Math.round(v)}min`).join(', ')}`);
    }
  }

  // Meals
  const meals = summariseMeals(mealRecords, careToday());
  lines.push('', `=== SOLID FOOD (${meals.sorted.length} logged meals) ===`);
  if (meals.sorted.length === 0) {
    lines.push('No meals logged.');
  } else {
    lines.push(`Foods tried (first date): ${meals.tried.map((t) => `${t.food} (${t.firstDate ?? '?'})`).join(', ')}`);
    if (meals.allergensTried.length > 0) lines.push(`Common allergens tried: ${meals.allergensTried.join(', ')}`);
    for (const r of meals.reactions) lines.push(`- Reaction: ${r.food} on ${r.date ?? '?'}: ${r.reaction}`);
    lines.push('Recent meals (newest first):');
    for (const r of meals.sorted.slice(0, limits.maxMealRows)) {
      const parts = [`${r.date ?? ''} ${(r.time ?? '').slice(0, 5)}`.trim(), r.food ?? ''];
      if (r.amount) parts.push(`amount=${r.amount}`);
      if (r.first_time) parts.push('first time');
      if (hasReaction(r)) parts.push(`reaction=${r.reaction}`);
      lines.push(`- ${parts.join(' | ')}`);
    }
  }

  // Medicine
  const doses = healthRecords
    .filter((r) => (r.kind ?? 'medicine') === 'medicine' && (r.medicine ?? '').trim())
    .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  lines.push('', `=== MEDICINE DOSES (${doses.length} logged) ===`);
  if (doses.length === 0) {
    lines.push('No medicine doses logged.');
  } else {
    for (const r of doses.slice(0, limits.maxMedicineRows)) {
      const parts = [`${r.date ?? ''} ${(r.time ?? '').slice(0, 5)}`.trim(), r.medicine ?? ''];
      if (r.dose !== null && r.dose !== undefined) parts.push(`dose=${r.dose} ${r.dose_unit ?? ''}`.trim());
      if (r.interval_hours) parts.push(`parent-entered wait before next dose=${r.interval_hours}h`);
      lines.push(`- ${parts.join(' | ')}`);
    }
    lines.push('Never suggest a medicine dose or dosing interval; refer the parent to the label, doctor or pharmacist.');
  }

  // Nursing
  lines.push('', `=== NURSING: LATCH AND EXPRESSION (${nursingSessions.length} sessions) ===`);
  if (nursingSessions.length === 0) {
    lines.push('No nursing sessions logged.');
  } else {
    const sorted = [...nursingSessions].sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
    for (const s of sorted.slice(0, limits.maxNursingRows)) {
      const parts = [`${s.date} ${s.time}`, s.sessionType, `side=${s.side}`, `duration=${s.durationMin}min`];
      if (s.volumeMl !== undefined && s.volumeMl !== null) parts.push(`volume=${s.volumeMl}mL`);
      if (s.method) parts.push(`method=${s.method}`);
      lines.push(`- ${parts.join(' | ')}`);
    }
  }
  const stash = stashItems.filter((i) => i.status === 'available' || i.status === 'thawing');
  if (stash.length > 0) {
    const total = stash.reduce((sum, i) => sum + (i.remainingVolumeMl || 0), 0);
    lines.push(`Milk stash: ${stash.length} containers, ${Math.round(total)} mL in total.`);
  }

  // Milestones
  lines.push('', `=== MILESTONES TICKED (${milestones.length}) ===`);
  if (milestones.length === 0) {
    lines.push('No milestones ticked.');
  } else {
    const sorted = [...milestones].sort((a, b) => (b.dateAchieved ?? '').localeCompare(a.dateAchieved ?? ''));
    for (const m of sorted.slice(0, limits.maxMilestones)) {
      lines.push(`- ${m.dateAchieved}: ${milestoneTitle(m) || m.milestoneId}`);
    }
  }

  return lines;
}
