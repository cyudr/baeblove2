import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import type { NextFeedRecommendation, RoutineInterpretation } from '../../../utils/careInterpreter';

/**
 * "How it works" sub tab of the Milk Intake Formula & Configuration pop-up: the daily target,
 * the next feed amount and time, and tomorrow's forecast, in plain words with the baby's own
 * numbers. Every weight and limit is read from APP_CONFIG.feeding so the text follows the code.
 */
const pct = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="rounded-2xl border border-stone-200/80 dark:border-stone-700/70 bg-stone-50/60 dark:bg-stone-800/40 p-4 space-y-2 text-xs text-stone-700 dark:text-stone-300">
    <div className="font-bold text-stone-900 dark:text-white">{title}</div>
    {children}
  </div>
);

const Row: React.FC<{ label: React.ReactNode; value?: React.ReactNode }> = ({ label, value }) => (
  <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
    <span>{label}</span>
    {value !== undefined && value !== null && (
      <span className="font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">{value}</span>
    )}
  </div>
);

export const FeedFormulaExplainer: React.FC<{
  insights: RoutineInterpretation;
  next: NextFeedRecommendation | null;
}> = ({ insights, next }) => {
  const f = APP_CONFIG.feeding;
  const amt = f.nextFeedAmount;
  const pred = f.nextFeedPrediction;
  const out = f.outputSignal;
  const benchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const mlText = (n: number | null | undefined) => (typeof n === 'number' ? `${n} mL` : '—');

  return (
    <div className="space-y-4">
      <Section title="1. Daily target">
        <p>
          Your baby's weight × the mL per kg from Settings gives a daily range. The target sits inside it at the
          percentage you chose. The range never goes above {f.maxDailyMilkMl} mL a day: when the weight would pass it,
          the whole range is scaled down together, so the minimum stays below the target and the maximum. From{' '}
          {f.ageBands.toddlerFromMonths} months, milk sits beside meals, so the target becomes{' '}
          {f.ageBands.toddlerDailyMinMl}–{f.ageBands.toddlerDailyMaxMl} mL unless you changed the mL per kg.
        </p>
        <Row label="Daily range" value={insights.targetMinMl !== null && insights.targetMaxMl !== null ? `${insights.targetMinMl}–${insights.targetMaxMl} mL` : '—'} />
        <Row label="Daily target" value={mlText(insights.estimatedTargetMl)} />
        <Row label="Feeds a day (your setting, always used as set)" value={insights.feedsPerDay} />
        <Row
          label="Per feed range (daily range ÷ feeds a day)"
          value={
            insights.perFeedMinMl !== null && insights.perFeedMaxMl !== null
              ? `${insights.perFeedMinMl}–${insights.perFeedMaxMl} mL`
              : '—'
          }
        />
      </Section>

      <Section title="2. Usual feed">
        <p>
          The middle value of bottle feeds over the last {f.ownFeedAmount.lookbackDays} days (at least{' '}
          {f.ownFeedAmount.minFeeds} feeds), kept inside the per feed range. Feeds with a breastfeed are left
          out, since they have no millilitres. With too few feeds, the per feed target is used instead.
        </p>
        <Row
          label={insights.recommendedFeedSource === 'own' ? 'Usual feed (your baby)' : 'Usual feed (target share)'}
          value={mlText(insights.recommendedFeedMl)}
        />
      </Section>

      <Section title="3. Next feed amount">
        <p>The next feed amount mixes three views of how much fits:</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            the usual feed ({pct(amt.usualWeight)});
          </li>
          <li>
            what is left of today's target, shared over the feeds that still fit before midnight (
            {pct(amt.todayWeight)});
          </li>
          <li>
            the per feed target plus or minus how far the last 24 hours ran behind or ahead (
            {pct(amt.rollingWeight)}).
          </li>
        </ul>
        <p>Then it is adjusted:</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            {pct(amt.yesterdayCarry)} of yesterday's amount over or under target, shared over a day's feeds, is
            taken off or added;
          </li>
          <li>
            {pct(amt.lastFeedWeight)} of the difference between the usual feed and the last feed is added (a small
            last feed makes the next one a little bigger);
          </li>
          <li>
            fewer than {benchmark} wet diapers in the last 24 hours adds up to {pct(out.maxBoostPct)}.
          </li>
        </ul>
        <p>
          The result stays within {pct(amt.maxChangePct)} of the usual feed and inside the per feed range, and is
          rounded to 5 mL. A short or long day is caught up mainly by moving the time, not by one big or tiny
          bottle.
        </p>
        {next && (
          <div className="pt-1.5 border-t border-stone-200/70 dark:border-stone-700/60 space-y-1">
            <Row label="Usual feed" value={mlText(next.baseFeedMl)} />
            {next.rolling24Ml !== null && <Row label="Last 24 hours" value={mlText(next.rolling24Ml)} />}
            {next.yesterdayDiffMl !== null && (
              <Row label="Yesterday against target" value={`${signed(next.yesterdayDiffMl)} mL`} />
            )}
            <Row label="Last feed" value={mlText(next.lastFeedMl)} />
            <Row label="Feeds that still fit today" value={next.feedsLeftToday} />
            {next.output.note && <Row label="Diapers" value={next.output.note} />}
            <Row label="Next feed amount" value={mlText(next.recommendedMl)} />
          </div>
        )}
      </Section>

      <Section title="4. Next feed time">
        <p>
          Your baby's own rhythm is learned from the gaps between feeds over the last {pred.recentWindowDays}{' '}
          days, with recent days counting more (a gap {pred.recencyHalfLifeDays} days old counts half). Gaps that
          started at this time of day ({pred.timeOfDayWindowHours} hours either side) count most, so a long stretch
          after the late night feed stays long and daytime gaps stay short. Your feeds a day sets the average: 24
          hours ÷ feeds a day is stretched or shortened to the same shape, then blended in (
          {pct(1 - pred.rhythmWeightHighSamples)} once there are enough gaps).
        </p>
        <p>Then it moves:</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>earlier (up to 45 minutes) when the last 24 hours ran behind target, later (up to 25) when ahead;</li>
          <li>earlier (up to 30 minutes) after a small last feed, later (up to 25) after a big one;</li>
          <li>
            up to {out.maxEarlierMin} minutes earlier when fewer than {benchmark} wet diapers were logged in 24
            hours;
          </li>
          <li>
            after a stool logged on its own after the feed ended (a stool during the feed does not count),{' '}
            {out.stoolPull.perLoadMin} minutes earlier per diaper load
            (up to {out.stoolPull.maxPullMin}), fading to nothing over {out.stoolPull.fadeHours} hours.
          </li>
        </ul>
        <p>
          All moves together stay between {pred.minAdjustmentMin} and +{pred.maxAdjustmentMin} minutes. Between{' '}
          {pred.nightStartHour}:00 and {String(pred.nightEndHour).padStart(2, '0')}:00 a feed is never brought
          forward to catch up (a stool counts half). In the first {pred.newbornDays} days no gap is longer than{' '}
          {pred.newbornMaxGapMin / 60} hours. Logs within 30 minutes of each other count as one feed.
        </p>
        {next && (
          <div className="pt-1.5 border-t border-stone-200/70 dark:border-stone-700/60 space-y-1">
            <Row label="Your baby's rhythm" value={next.rhythmIntervalLabel} />
            <Row label="24 hours ÷ feeds a day" value={next.cadenceIntervalLabel} />
            <Row label="Blended gap" value={next.baselineIntervalLabel} />
            <Row label="Moves" value={`${signed(next.gapAdjustmentMin)} min`} />
            <Row label="Next feed" value={`${next.recommendedTime} (${next.intervalLabel} after ${next.lastFeedTime})`} />
          </div>
        )}
      </Section>

      <Section title="5. Tomorrow's forecast">
        <p>
          Tomorrow uses the same amount calculation for a fresh day: the usual feed, the target shared over your
          feeds a day, the last 24 hours, and where today is heading. That amount × feeds a day is the total,
          never above {f.maxDailyMilkMl} mL. Times are when your baby usually fed on recent days.
        </p>
      </Section>
    </div>
  );
};
