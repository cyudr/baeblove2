import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { feedMergeGapMin, getActiveDayTimes, nightRangeText, timeInWords } from '../../../lib/dayTimes';
import { explainFeedAmount, nextFeedTimeText, type NextFeedRecommendation, type RoutineInterpretation } from '../../../utils/careInterpreter';

/**
 * "How it works" sub tab of the Milk Intake Formula & Configuration pop-up: the daily target,
 * the next feed amount and time, today's planned feeds, tomorrow's forecast and changes made on
 * the bar, in plain words with the baby's own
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

/** An equation, set in a maths style: one line per step. */
const Eq: React.FC<{ lines: React.ReactNode[] }> = ({ lines }) => (
  <div className="rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 px-3 py-2 font-serif italic text-[0.8125rem] leading-relaxed text-stone-900 dark:text-stone-100 overflow-x-auto">
    {lines.map((l, k) => (
      <div key={k} className="break-words">
        {l}
      </div>
    ))}
  </div>
);

/** A worked example: the equation again with your baby's numbers in it. */
const Example: React.FC<{ title?: string; lines: React.ReactNode[] }> = ({ title = "With your baby's numbers", lines }) => (
  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 px-3 py-2 space-y-0.5">
    <div className="text-[0.625rem] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">{title}</div>
    {lines.map((l, k) => (
      <div key={k} className="font-mono text-[0.6875rem] tabular-nums text-stone-800 dark:text-stone-200 break-words">
        {l}
      </div>
    ))}
  </div>
);

const sub = (t: string) => <sub className="not-italic text-[0.625rem]">{t}</sub>;
const r1 = (n: number) => String(Math.round(n * 10) / 10);
const r3 = (n: number) => String(Math.round(n * 1000) / 1000);
/** " − 2.6" or " + 2.6": a term with its own sign. */
const term = (n: number, minus = false) => {
  const v = minus ? -n : n;
  return `${v < 0 ? '−' : '+'} ${r1(Math.abs(v))}`;
};

export const FeedFormulaExplainer: React.FC<{
  insights: RoutineInterpretation;
  next: NextFeedRecommendation | null;
  /** Weight the daily range is worked out from (kg), for the worked example. */
  weightKg?: number | null;
  /** Where the target sits in the range (0–100). */
  targetPct?: number | null;
}> = ({ insights, next, weightKg = null, targetPct = null }) => {
  /** When the day's numbers start again: "midnight", or the time set in Settings. */
  const dayEnd = timeInWords(getActiveDayTimes().dayBreak);
  const f = APP_CONFIG.feeding;
  const amt = f.nextFeedAmount;
  const pred = f.nextFeedPrediction;
  const out = f.outputSignal;
  const benchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const mlText = (n: number | null | undefined) => (typeof n === 'number' ? `${n} mL` : '—');
  const N = insights.feedsPerDay;
  const cap = f.maxDailyMilkMl;
  const lim = (v: number) => Math.round(Math.min(cap, v));
  const lowRate = Math.min(insights.minRateMlPerKg, insights.maxRateMlPerKg);
  const highRate = Math.max(insights.minRateMlPerKg, insights.maxRateMlPerKg);
  const W = typeof weightKg === 'number' && weightKg > 0 ? weightKg : null;
  const p = typeof targetPct === 'number' ? targetPct / 100 : null;
  const steps = next?.amountInputs ? explainFeedAmount(next.amountInputs) : null;
  const ai = next?.amountInputs ?? null;

  return (
    <div className="space-y-4">
      <Section title="1. Daily target">
        <p>
          Your baby's weight × the mL per kg from Settings gives a daily range. The target sits inside it at the
          percentage you chose. If the formula puts the min, target or max over {cap} mL a day, that value
          is held at {cap} mL. From{' '}
          {f.ageBands.toddlerFromMonths} months, milk sits beside meals, so the target becomes{' '}
          {f.ageBands.toddlerDailyMinMl}–{f.ageBands.toddlerDailyMaxMl} mL unless you changed the mL per kg.
        </p>
        <Eq
          lines={[
            <>L(x) = min(C, x)</>,
            <>Min = L(W × r{sub('min')}), Max = L(W × r{sub('max')})</>,
            <>Target = L(W × [r{sub('min')} + p × (r{sub('max')} − r{sub('min')})])</>,
            <>Per feed range = max(Min ÷ N, min feed size) … min(Max ÷ N, max feed size)</>,
          ]}
        />
        <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          W = weight (kg), r{sub('min')} and r{sub('max')} = mL per kg per day, p = target percentage ÷ 100, C ={' '}
          {cap} mL daily cap, N = feeds a day.
        </p>
        {insights.dailyTargetSource === 'weight' && W !== null && p !== null && (
          <Example
            lines={[
              <>Min = L({r1(W)} × {lowRate}) = L({Math.round(W * lowRate)}) = {lim(W * lowRate)} mL</>,
              <>Max = L({r1(W)} × {highRate}) = L({Math.round(W * highRate)}) = {lim(W * highRate)} mL</>,
              <>
                Target = L({r1(W)} × [{lowRate} + {r1(p)} × ({highRate} − {lowRate})]) = L(
                {Math.round(W * (lowRate + p * (highRate - lowRate)))}) = {lim(W * (lowRate + p * (highRate - lowRate)))} mL
              </>,
              <>
                Per feed = {insights.targetMinMl ?? '—'} ÷ {N} … {insights.targetMaxMl ?? '—'} ÷ {N} ={' '}
                {insights.perFeedMinMl ?? '—'}–{insights.perFeedMaxMl ?? '—'} mL
              </>,
            ]}
          />
        )}
        <Row label="Daily range" value={insights.targetMinMl !== null && insights.targetMaxMl !== null ? `${insights.targetMinMl}–${insights.targetMaxMl} mL` : '—'} />
        <Row label="Daily target" value={mlText(insights.estimatedTargetMl)} />
        <Row label="Feeds a day (your setting, always used as set)" value={insights.feedsPerDay} />
        <Row
          label="Min and max feed size (your setting, an extra clamp)"
          value={
            insights.minFeedSettingMl === null && insights.maxFeedSettingMl === null
              ? 'Not set'
              : `${insights.minFeedSettingMl !== null ? `${insights.minFeedSettingMl} mL` : 'no min'} – ${insights.maxFeedSettingMl !== null ? `${insights.maxFeedSettingMl} mL` : 'no max'}`
          }
        />
        <Row label="Per-feed target (daily target ÷ feeds a day; today ÷ the day's feeds, at most your max feed size)" value={mlText(insights.targetFeedMl)} />
        <Row
          label="Per feed range (daily range ÷ feeds a day, inside your min and max feed size)"
          value={
            insights.perFeedMinMl !== null && insights.perFeedMaxMl !== null
              ? `${insights.perFeedMinMl}–${insights.perFeedMaxMl} mL`
              : '—'
          }
        />
      </Section>

      <Section title="2. Usual feed">
        <p>
          What your baby usually drinks in one feed, used to size the next feed. It is not the per-feed target:
          the per-feed target is the daily target ÷ feeds a day, so your feeds a day add up to the target. The
          usual feed is the middle value of bottle feeds over the last {f.ownFeedAmount.lookbackDays} days (at least{' '}
          {f.ownFeedAmount.minFeeds} feeds), kept inside the per feed range. Feeds with no millilitres
          logged (a breastfeed, or a feed with only how long it took) are left out. With too few feeds, the per feed target is used instead.
        </p>
        <Eq
          lines={[
            <>U = clamp(median(bottle feeds, last {f.ownFeedAmount.lookbackDays} days), Min ÷ N, Max ÷ N)</>,
          ]}
        />
        {insights.ownMedianFeedMl !== null && insights.recommendedFeedMl !== null && (
          <Example
            lines={[
              <>
                U = clamp({insights.ownMedianFeedMl}, {insights.perFeedMinMl ?? '—'}, {insights.perFeedMaxMl ?? '—'}) ={' '}
                {insights.recommendedFeedMl} mL
              </>,
            ]}
          />
        )}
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
            what is left of today's target, shared over the feeds that still fit before {dayEnd} (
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
        <Eq
          lines={[
            <>A{sub('0')} = ({amt.usualWeight} U + {amt.todayWeight} P{sub('day')} + {amt.rollingWeight} P{sub('24h')}) ÷ (sum of the weights used)</>,
            <>P{sub('day')} = (T − logged today) ÷ F{sub('left')}</>,
            <>P{sub('24h')} = T ÷ N + G{sub('24h')} ÷ (N × b)</>,
            <>A{sub('1')} = A{sub('0')} − {amt.yesterdayCarry} Y ÷ N + {amt.lastFeedWeight} (U − L)</>,
            <>A{sub('2')} = A{sub('1')} × (1 + d)</>,
            <>A = round{sub('5')}(clamp(A{sub('2')}, max({1 - amt.maxChangePct} U, Min ÷ N), min({1 + amt.maxChangePct} U, Max ÷ N)))</>,
          ]}
        />
        <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          T = daily target, F{sub('left')} = feeds that still fit before {dayEnd}, G{sub('24h')} = target × b − milk
          in the last 24 hours, b = share of feeds that were bottles, Y = yesterday's total − target, L = last feed,
          d = diaper boost (0 to {out.maxBoostPct}), round{sub('5')} = to the nearest 5 mL.
        </p>
        {ai && steps && (
          <Example
            lines={[
              <>
                A{sub('0')} = ({amt.usualWeight}×{r1(ai.usualMl)}
                {ai.dayPaceMl !== null ? ` + ${amt.todayWeight}×${r1(ai.dayPaceMl)}` : ''}
                {ai.rollingPaceMl !== null ? ` + ${amt.rollingWeight}×${r1(ai.rollingPaceMl)}` : ''}) ÷{' '}
                {r1(amt.usualWeight + (ai.dayPaceMl !== null ? amt.todayWeight : 0) + (ai.rollingPaceMl !== null ? amt.rollingWeight : 0))}{' '}
                = {r1(steps.blendMl)} mL
              </>,
              <>
                A{sub('1')} = {r1(steps.blendMl)} {term(steps.yesterdayMl, true)} {term(steps.lastFeedMl)} ={' '}
                {r1(steps.blendMl - steps.yesterdayMl + steps.lastFeedMl)} mL
              </>,
              <>
                A{sub('2')} = A{sub('1')} × (1 + {r3(ai.outputBoostPct ?? 0)}) = {r1(steps.boostedMl)} mL
              </>,
              <>
                A = round{sub('5')}(clamp({r1(steps.boostedMl)}, {r1(steps.lowMl)}, {r1(steps.highMl)})) = {steps.finalMl} mL
              </>,
            ]}
          />
        )}
        {ai && (
          <Example
            title="What if"
            lines={[
              <>
                Last feed 30 mL smaller: A{sub('1')} + {amt.lastFeedWeight} × 30 = +{r1(amt.lastFeedWeight * 30)} mL
              </>,
              <>
                Yesterday 200 mL under target: A{sub('1')} + {amt.yesterdayCarry} × 200 ÷ {N} = +{r1((amt.yesterdayCarry * 200) / N)} mL
              </>,
              <>
                Either way the feed stays between {r1(ai.usualMl * (1 - amt.maxChangePct))} and{' '}
                {r1(ai.usualMl * (1 + amt.maxChangePct))} mL ({pct(amt.maxChangePct)} of {r1(ai.usualMl)})
              </>,
            ]}
          />
        )}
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
          hours ÷ feeds a day is stretched or shortened to the same shape and counts most: it is blended in at{' '}
          {pct(1 - pred.rhythmWeightHighSamples)} once there are enough gaps ({pct(1 - pred.rhythmWeightLowSamples)}{' '}
          with only one or two).
        </p>
        <p>
          Breastfeeds:{' '}
          {insights.breastfeedsCountForNextFeed
            ? 'a breastfeed counts as a feed, so the next feed is timed from it when it is the latest.'
            : 'switched off in Settings here, so breastfeeds are left out of the time and amount of the next feed, unless no bottle was logged in the last 24 hours.'}
        </p>
        {pred.treatFeed.enabled && (
          <p>
            Treats: a feed smaller than {pct(pred.treatFeed.maxAmountRatio)} of the usual feed, given less than{' '}
            {pct(pred.treatFeed.maxGapRatio)} of 24 hours ÷ feeds a day from the feed before or after it, is a treat.
            Its milk counts towards the day and it does not use up one of the day's feeds. Its gaps are left out of
            the rhythm; the next feed is timed from the last full feed, then moved later by t below, so a bigger or
            later treat waits a little longer, but less than a full feed would ({pct(pred.treatFeed.nextFeedWeight)}{' '}
            weight).
          </p>
        )}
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
          All moves together stay between {pred.minAdjustmentMin} and +{pred.maxAdjustmentMin} minutes. At night
          ({nightRangeText()}, set in Settings) a feed is never brought
          forward to catch up (a stool counts half). In the first {pred.newbornDays} days no gap is longer than{' '}
          {pred.newbornMaxGapMin / 60} hours. Logs within {feedMergeGapMin()} minutes of the one before count as one feed.
        </p>
        <p>
          When both feeds are at night, the card shows a range instead of one time, because night gaps vary by hours.
          It runs from the time worked out here to the longer of your baby's gaps after feeds at about this hour in
          the last {pred.nightRange.lookbackDays} days ({Math.round(pred.nightRange.toQuantile * 100)} in 100 of them are
          shorter). The feed counts as due after the range ends. The bar and the alarm use the start of the range.
        </p>
        <Eq
          lines={[
            <>R = {pred.timeOfDayMedianWeight} m{sub('now')} + {r1(1 - pred.timeOfDayMedianWeight)} m{sub('all')}</>,
            <>k = clamp(1 + {pred.dayShapeStrength} × (m{sub('now')} ÷ m{sub('all')} − 1), 0.4, 2.5)</>,
            <>g = {pred.rhythmWeightHighSamples} R + {Math.round((1 - pred.rhythmWeightHighSamples) * 100) / 100} × (1440 ÷ N) × k</>,
            <>Δ = clamp(Δ{sub('pace')} + Δ{sub('last')} + Δ{sub('diapers')} + Δ{sub('stool')}, {pred.minAdjustmentMin}, +{pred.maxAdjustmentMin})</>,
            <>t = {pred.treatFeed.nextFeedWeight} × min(1, treat mL ÷ U) × (treat time − last full feed)</>,
            <>Next feed = last full feed + g + Δ + t</>,
          ]}
        />
        <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          m{sub('now')} = middle gap of feeds that started at this time of day, m{sub('all')} = middle gap of all
          recent feeds; each gap counts 0.5{' '}
          <sup>(age in days ÷ {pred.recencyHalfLifeDays})</sup>. Times in minutes. With too few gaps at this time
          of day, R = m{sub('all')} and k = 1.
        </p>
        {next && (
          <Example
            lines={[
              <>
                g = {r1(next.rhythmWeight)}×{next.rhythmIntervalMin} + {r1(1 - next.rhythmWeight)}×
                {next.cadenceIntervalMin}×{r1(next.dayShapeRatio)} ≈ {next.baselineIntervalMin} min ({next.baselineIntervalLabel})
              </>,
              <>
                Δ = {signed(next.gapAdjustmentMin)} min
              </>,
              <>
                Next = {next.lastFeedTime} + {next.baselineIntervalMin} {next.gapAdjustmentMin < 0 ? '−' : '+'}{' '}
                {Math.abs(next.gapAdjustmentMin)}
                {next.treatShiftMin > 0 ? ` + ${next.treatShiftMin} (treat)` : ''} min = {next.recommendedTime}
              </>,
            ]}
          />
        )}
        {next && (
          <div className="pt-1.5 border-t border-stone-200/70 dark:border-stone-700/60 space-y-1">
            <Row label="Your baby's rhythm" value={next.rhythmIntervalLabel} />
            <Row label="24 hours ÷ feeds a day" value={next.cadenceIntervalLabel} />
            <Row label="Blended gap" value={next.baselineIntervalLabel} />
            <Row label="Moves" value={`${signed(next.gapAdjustmentMin)} min`} />
            <Row label="Next feed" value={`${nextFeedTimeText(next)} (${next.intervalLabel} after ${next.lastFeedTime})`} />
          </div>
        )}
      </Section>

      <Section title="5. Planned feeds today (the bar)">
        <p>
          The faded slices after today's logged feeds are the plan for the rest of the day. The first one is
          always the next feed above, at its time and amount, so the bar and the Next feed card match. Once
          the day's first feed is logged, each feed after it waits the usual gap for its own time of day (d
          below, worked out like the next feed's: your baby's gaps around that hour blended with 24 hours ÷
          feeds a day in the same shape), as many as fit before {dayEnd}. So daytime feeds stay closer
          together and the long night stretch stays long. The day may end up with more or
          fewer feeds than your feeds a day ({N}). When those feeds at the per-feed maximum would still leave the day more than{' '}
          {pct(f.milkPlanEdits.maxUnderTargetPct)} short of the target, or no other feed fits after the next one while about a small feed is still
          to go, one more feed at a time is added and the feeds move closer together, up to{' '}
          {f.milkPlanEdits.fitMilk.lastFeedBeforeDayEndMin} minutes before {dayEnd}, never closer than{' '}
          {pct(f.milkPlanEdits.fitMilk.minGapRatio)} of the usual gaps (or of 24 hours ÷ feeds a day, when that is shorter). A single last feed may
          come closer to {dayEnd} than that, to keep this gap. Today's per-feed target on the card follows too:
          daily target ÷ (feeds logged + feeds planned).
        </p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            The other planned feeds share what is left of the daily target. None is planned below{' '}
            {pct(f.milkPlanEdits.minShareRatio)} of the usual feed: when little is left, fewer feeds are
            planned, so there is never a tiny leftover feed. When a little less than the smallest planned feed is
            left, that feed is still planned if the day ends at most {pct(f.milkPlanEdits.maxOverTargetPct)} over the
            target.
          </li>
          <li>
            Each feed is at most the top of the per feed range, and no suggested feed is planned below your
            min feed size when you set one.
          </li>
          <li>
            Before the day's first feed is logged, the day starts from your feeds a day ({N}), from the next
            feed on, at the same usual gaps (closer if they would not fit before {dayEnd}). That is a starting point, not a limit: more feeds are added while there are hours
            left before {dayEnd}, or while the feeds would be above the per-feed maximum, as long as none drops
            below the smallest planned feed. Once the first feed is logged, it adjusts as above.
          </li>
          <li>
            The shared feeds are rounded to {f.milkPlanEdits.shareStepMl} mL and the last one takes what is left,
            so sizes can differ slightly but still add up.
          </li>
          <li>When the target is already reached, the next feed still shows on its own.</li>
        </ul>
        <Eq
          lines={[
            <>R = T − logged today − your planned feeds − A</>,
            <>
              d{sub('hour')} = {pred.rhythmWeightHighSamples} m{sub('hour')} + {Math.round((1 - pred.rhythmWeightHighSamples) * 100) / 100} × (1440 ÷ N) × (1 +{' '}
              {pred.dayShapeStrength} × (m{sub('hour')} ÷ m{sub('all')} − 1)), m{sub('hour')} = gaps started within{' '}
              {pred.timeOfDayWindowHours} hours
            </>,
            <>k = feeds that fit before {dayEnd}, each d{sub('hour')} after the one before</>,
            <>
              while R − k × Max &gt; {f.milkPlanEdits.maxUnderTargetPct} T: k + 1, if the gaps stay ≥{' '}
              {f.milkPlanEdits.fitMilk.minGapRatio} × min(d, 1440 ÷ N)
            </>,
            <>fewer if R ÷ k &lt; {f.milkPlanEdits.minShareRatio} U</>,
            <>Each other feed = min(R ÷ k, Max ÷ N)</>,
          ]}
        />
      </Section>

      <Section title="6. Tomorrow's forecast">
        <p>
          Tomorrow uses the same amount calculation for a fresh day: the usual feed, the target shared over your
          feeds a day, the last 24 hours, and where today is heading. That amount × feeds a day is the total,
          never above {f.maxDailyMilkMl} mL. Tomorrow starts from your feeds a day ({N}). When there are hours left before {dayEnd}, or the total is
          at least one small feed short of the target, more feeds are added, up to the target. The first feed comes a usual
          gap after today's last planned feed, with the longer night gap when that is what your baby does, or it
          is the next feed itself when that falls after {dayEnd}. The rest follow at the usual gaps of step 5.
          With no feed planned today, the times lean {pct(f.milkForecast.newDayCadenceWeight)} toward an even 24
          hours ÷ feeds a day spacing, and the rest follows when your baby usually fed on recent days.
        </p>
        <Eq
          lines={[
            <>F = A with P{sub('day')} = T ÷ N, Y = (today's projected total − T), no last feed</>,
            <>Tomorrow = N × min(F, ⌊C ÷ N ÷ 5⌋ × 5), plus the extra feeds, up to T</>,
          ]}
        />
      </Section>

      <Section title="7. Changing a planned feed">
        <p>
          Tap a planned slice on the bar (today or tomorrow) to change its time and amount, or skip it. Your
          change is saved on all your family's devices and always wins over the suggestion.
        </p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            Every other planned time adjusts around the feeds you set, moved or added, also when yours is the
            first or the last of the day. The feeds before it are spread up to it in the shape of the usual gaps,
            squeezed to {pct(f.milkPlanEdits.aroundHand.minSqueeze)} of them at most, with one feed fewer when
            that fits better. The feeds after it follow at the usual gaps, and so does tomorrow's first feed
            after today's last one.
          </li>
          <li>
            The next feed keeps its time when there is room. When it would be too close to the feed you set, it
            comes forward, or gives way to yours.
          </li>
          <li>
            A moved feed replaces the feed with its number (the 5th feed of the day, say) wherever you move it.
            An added feed comes on top of the others.
          </li>
          <li>
            Once that feed is logged (logs within {feedMergeGapMin()} minutes count as one feed), what you
            logged counts and the change is used up. The plan then carries on from your logged feeds. An added
            feed stays while it is at least {pct(f.milkPlanEdits.keepAfterGapRatio)} of the usual gap after the
            last feed logged.
          </li>
          <li>Skipping a feed takes it out; the feeds after it keep their times.</li>
          <li>
            The other planned feeds share what is left of the target, as in step 5. If your planned feed is the
            next one, the Next feed card shows it as "your plan", with the gap from the last feed.
          </li>
          <li>"Back to suggested" undoes one change; "Undo all changes for the day" undoes them all.</li>
        </ul>
      </Section>
    </div>
  );
};
