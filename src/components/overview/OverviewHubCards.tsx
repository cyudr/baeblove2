import { whenText } from '../../data/stageGuidance';
import { careDayOf } from '../../lib/dayTimes';
import React, { useEffect, useMemo, useState } from 'react';
import { useFeedingStage } from '../../lib/feedingStage';
import { Baby, Moon, HeartPulse, Sparkles, BellRing, ChevronRight, Ruler, Utensils } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import { formatDateWords } from '../../utils/formatDate';
import { measuresDue } from '../../utils/measuresDue';
import type { DailyRoutineBucket } from '../../utils/careInterpreter';
import { readTimer } from '../../lib/sleepTimerStore';
import { formatSleepMinutes, getSleepSpans, noSleepSinceText, summariseSleep } from '../../utils/sleepSummary';
import { isStashUsableAt } from '../../utils/stashFreshness';
import { getProfileAgeDays, getStageStops, stopIndexForAge } from '../../utils/stageTimeline';
import { nextSgTouchpoint } from '../../data/sgChildHealthBooklet';
import { groupSkills } from '../../lib/skills';
import { findNextLiveAlarm } from '../../utils/alarmTrigger';
import { APP_CONFIG } from '../../appConfig';
import { summariseMeals } from '../../utils/mealSummary';
import { roundMl } from '../../utils/mlAmount';

/**
 * Overview hub: one small card per area, each opening its tab. Every number comes from logged
 * data; a card with nothing logged says so instead of showing a number.
 */

const DAYS_PER_MONTH = APP_CONFIG.calendar.daysPerMonth;

const smallCardClass =
  'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-3.5 sm:p-4 w-full text-left cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 transition-colors flex flex-col gap-1.5 min-w-0';

const HubCard: React.FC<{
  title: string;
  className?: string;
  icon: LucideIcon;
  iconClass: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, className = '', icon: Icon, iconClass, onClick, children }) => (
  <button type="button" onClick={onClick} className={`${smallCardClass} ${className}`}>
    <div className="flex items-center gap-1.5">
      <Icon className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} aria-hidden="true" />
      <h2 className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300 truncate">{title}</h2>
      <ChevronRight className="w-3.5 h-3.5 ml-auto text-stone-400 shrink-0" aria-hidden="true" />
    </div>
    {children}
  </button>
);

const Big: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-tight">{children}</div>
);
const Sub: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs text-stone-500 dark:text-stone-400">{children}</div>
);

function minutesAgo(date: string, time: string, now: number): number | null {
  const ms = new Date(`${date}T${(time || '00:00').slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? Math.max(0, (now - ms) / 60_000) : null;
}

function formatAgo(min: number): string {
  if (min < 1) return 'just now';
  return `${formatSleepMinutes(min)} ago`;
}

/** '' for today, 'Tomorrow', or a short date. */
function dayLabel(at: Date, now: number): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((new Date(at).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  if (diffDays <= 0) return '';
  if (diffDays === 1) return 'Tomorrow';
  return at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

interface OverviewHubCardsProps {
  bucket: DailyRoutineBucket;
  isTodayBucket: boolean;
  onNavigateTab: (tab: string) => void;
}

export const OverviewHubCards: React.FC<OverviewHubCardsProps> = ({ bucket, isTodayBucket, onNavigateTab }) => {
  const { activeProfile, sleep, meals, activeCompletedMilestones, activeBreastfeedingSessions, activeMilkStashItems, milkFreshnessConfig, activeAlarms, activeBabyMeasurements, growthRecords } = useApp();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 30_000);
    // A sleep timer that starts, stops or arrives from another phone shows at once.
    window.addEventListener('storage', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('storage', tick);
    };
  }, []);

  // Sleep
  const running = readTimer(activeProfile?.id);
  const sleepSpans = useMemo(() => getSleepSpans(sleep.activeRecords), [sleep.activeRecords]);
  const sleepSummary = summariseSleep(sleepSpans, running, now);

  // Nursing
  const lastLatch = activeBreastfeedingSessions.find((s) => s.sessionType === 'latch') ?? null;
  const lastPump = activeBreastfeedingSessions.find((s) => s.sessionType === 'expression') ?? null;
  const stashMl = activeMilkStashItems
    .filter((s) => isStashUsableAt(s, now, milkFreshnessConfig))
    .reduce((sum, s) => roundMl(sum + (s.remainingVolumeMl || 0)), 0);

  // This week
  const ageDays = getProfileAgeDays(activeProfile);
  const stops = useMemo(() => getStageStops(false), []);
  const stop = ageDays !== null ? stops[stopIndexForAge(stops, ageDays)] : null;
  const nextSkill = useMemo(
    () => (ageDays !== null ? groupSkills(ageDays / DAYS_PER_MONTH, activeCompletedMilestones).next[0] : undefined),
    [ageDays, activeCompletedMilestones]
  );

  // Meals card: follows the feeding stage (by age when not chosen: about 6 months, or once a meal is logged).
  const feeding = useFeedingStage();
  const todayStr = careDayOf(now);
  const mealSummary = useMemo(() => summariseMeals(meals.activeRecords, todayStr), [meals.activeRecords, todayStr]);
  const showMeals = activeProfile?.type !== 'fetal' && !meals.isMissing && feeding.mealCards;
  const touchpoint = ageDays !== null ? nextSgTouchpoint(ageDays) : null;
  const touchpointInDays =
    touchpoint && ageDays !== null ? Math.round(touchpoint.months * DAYS_PER_MONTH) - ageDays : null;

  // Length and head size: only when they have waited a while
  const due = useMemo(
    () =>
      activeProfile?.type === 'baby'
        ? measuresDue(
            [
              ...activeBabyMeasurements.map((m) => ({ date: m.date, lengthCm: m.lengthCm, headCm: m.headCircumferenceCm })),
              ...growthRecords
                .filter((g) => g.date && doesRecordMatchProfile(g, activeProfile))
                .map((g) => ({ date: g.date!, lengthCm: g.daily_length })),
              {
                date: activeProfile.dateOfEvent,
                lengthCm: activeProfile.birthLengthCm,
                headCm: activeProfile.birthHeadCircumferenceCm,
              },
            ],
            ageDays,
            todayStr
          )
        : null,
    [activeProfile, activeBabyMeasurements, growthRecords, ageDays, todayStr]
  );
  const cardCount = 5 + (showMeals ? 1 : 0) + (due ? 1 : 0);

  // Next reminder
  const nextAlarm = findNextLiveAlarm(activeAlarms);

  return (
    <div className={`grid grid-cols-2 gap-3 ${cardCount === 7 ? 'lg:grid-cols-7' : cardCount === 6 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
      <HubCard title="Diapers" icon={Baby} iconClass="text-sky-600 dark:text-sky-400" onClick={() => onNavigateTab('routine')}>
        {bucket.totalDiapers > 0 ? (
          <>
            <Big>
              {bucket.totalDiapers} {bucket.totalDiapers === 1 ? 'change' : 'changes'}
            </Big>
            <Sub>
              {bucket.wetDiapers + bucket.mixedDiapers} wet · {bucket.dirtyDiapers + bucket.mixedDiapers} dirty{' '}
              {isTodayBucket ? 'today' : 'that day'}
            </Sub>
          </>
        ) : (
          <Sub>No diapers logged {isTodayBucket ? 'today' : 'that day'}.</Sub>
        )}
      </HubCard>

      <HubCard title="Sleep" icon={Moon} iconClass="text-indigo-600 dark:text-indigo-400" onClick={() => onNavigateTab('routine')}>
        {running ? (
          <>
            <Big>Asleep</Big>
            <Sub>for {formatSleepMinutes((now - running.startMs) / 60_000)}</Sub>
          </>
        ) : sleep.isMissing ? (
          <Sub>Sleep log is not set up yet.</Sub>
        ) : sleepSpans.length === 0 ? (
          <Sub>No sleep logged yet.</Sub>
        ) : (
          <>
            <Big>{formatSleepMinutes(sleepSummary.today.totalMin)}</Big>
            <Sub>
              today
              {sleepSummary.noSleepSinceMs !== null
                ? ` · none logged since ${noSleepSinceText(sleepSummary.noSleepSinceMs)}`
                : sleepSummary.awakeMs !== null
                  ? ` · awake ${formatSleepMinutes(sleepSummary.awakeMs / 60_000)}`
                  : ''}
            </Sub>
          </>
        )}
      </HubCard>

      <HubCard title="Nursing" icon={HeartPulse} iconClass="text-rose-600 dark:text-rose-400" onClick={() => onNavigateTab('breastfeeding')}>
        {lastLatch || lastPump || stashMl > 0 ? (
          <>
            {lastLatch ? (
              <Sub>
                Latch{' '}
                <span className="font-bold text-stone-900 dark:text-white">
                  {(() => {
                    const m = minutesAgo(lastLatch.date, lastLatch.time, now);
                    return m !== null ? formatAgo(m) : lastLatch.time;
                  })()}
                </span>
              </Sub>
            ) : null}
            {lastPump ? (
              <Sub>
                Pump{' '}
                <span className="font-bold text-stone-900 dark:text-white">
                  {(() => {
                    const m = minutesAgo(lastPump.date, lastPump.time, now);
                    return m !== null ? formatAgo(m) : lastPump.time;
                  })()}
                </span>
                {lastPump.volumeMl ? ` · ${lastPump.volumeMl} mL` : ''}
              </Sub>
            ) : null}
            <Sub>
              Stash <span className="font-bold font-mono tabular-nums text-stone-900 dark:text-white">{stashMl} mL</span>
            </Sub>
          </>
        ) : (
          <Sub>No sessions logged yet.</Sub>
        )}
      </HubCard>

      {showMeals && (
        <HubCard title="Meals" icon={Utensils} iconClass="text-emerald-600 dark:text-emerald-400" onClick={() => onNavigateTab('routine')}>
          {mealSummary.sorted.length === 0 ? (
            <Sub>No meals logged yet.</Sub>
          ) : (
            <>
              <Big>
                {mealSummary.todayCount} {mealSummary.todayCount === 1 ? 'meal' : 'meals'}
              </Big>
              <Sub>
                today · {mealSummary.tried.length} {mealSummary.tried.length === 1 ? 'food' : 'foods'} tried
              </Sub>
            </>
          )}
        </HubCard>
      )}

      {due && (
        <HubCard title="Measures due" icon={Ruler} iconClass="text-violet-600 dark:text-violet-400" onClick={() => onNavigateTab('growth')}>
          <div className="text-sm font-bold leading-snug text-stone-900 dark:text-white">{due.label}</div>
          <Sub>
            {due.lastDate && due.weeksAgo !== null
              ? `Last measured ${formatDateWords(due.lastDate)}, ${due.weeksAgo} ${due.weeksAgo === 1 ? 'week' : 'weeks'} ago`
              : 'Not measured yet'}
          </Sub>
        </HubCard>
      )}

      <HubCard title="This week" icon={Sparkles} iconClass="text-amber-600 dark:text-amber-400" onClick={() => onNavigateTab('stages')}>
        {nextSkill ? (
          <>
            <Sub>Look for</Sub>
            <div className="text-sm font-bold leading-snug text-stone-900 dark:text-white line-clamp-2">{nextSkill.title}</div>
          </>
        ) : stop ? (
          <Big>{stop.label}</Big>
        ) : (
          <Sub>Add a birth date to see the stage.</Sub>
        )}
        {touchpoint && touchpointInDays !== null && (
          <Sub>
            {touchpoint.label}{' '}
            {whenText(touchpointInDays)}
          </Sub>
        )}
      </HubCard>

      <HubCard
        title="Next reminder"
        className={cardCount % 2 === 0 ? '' : 'col-span-2 lg:col-span-1'}
        icon={BellRing}
        iconClass="text-emerald-600 dark:text-emerald-400"
        onClick={() => onNavigateTab('reminders')}
      >
        {nextAlarm ? (
          <>
            <Big>
              {String(nextAlarm.at.getHours()).padStart(2, '0')}:{String(nextAlarm.at.getMinutes()).padStart(2, '0')}
            </Big>
            {dayLabel(nextAlarm.at, now) && <Sub>{dayLabel(nextAlarm.at, now)}</Sub>}
            <Sub>
              <span className="line-clamp-2">{nextAlarm.alarm.alarm_label || 'Reminder'}</span>
            </Sub>
          </>
        ) : (
          <Sub>No reminders switched on.</Sub>
        )}
      </HubCard>
    </div>
  );
};
