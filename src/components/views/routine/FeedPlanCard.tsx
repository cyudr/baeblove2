import React, { useState } from 'react';
import { APP_CONFIG, type MilkFormulaConfig } from '../../../appConfig';
import { useAnsweredChecks } from '../../../lib/answeredChecks';
import {
  checkFeedPlan,
  isFeedPlanKept,
  usualFeedsPerDay,
  type FeedPlanOption,
  type KeptFeedLimits,
} from '../../../utils/feedPlanCheck';

const cfg = APP_CONFIG.feeding.planCheck;
const BUTTON = 'min-h-10 shrink-0 rounded-xl px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50';
const PLAIN = `${BUTTON} border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-emerald-800 dark:text-emerald-300`;

/**
 * Feed plan: shown when feeds a day × the largest feed cannot reach the recommended amount. Says why
 * and offers the ways out; nothing changes without a tap, and the change can be undone.
 */
export const FeedPlanCard: React.FC<{
  profileId: string;
  weightKg: number | null;
  targetMl: number | null;
  /** The saved settings, not what is being typed in the Formula pop-up. */
  config: MilkFormulaConfig;
  /** Feeds logged on each of the last full days. */
  dayFeedCounts: number[];
  onSave: (config: MilkFormulaConfig) => Promise<{ error?: string | null }>;
}> = ({ profileId, weightKg, targetMl, config, dayFeedCounts, onSave }) => {
  const [kept, addKept] = useAnsweredChecks<KeptFeedLimits>('answered_feed_limits');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [before, setBefore] = useState<{ profileId: string; config: MilkFormulaConfig } | null>(null);
  const check = checkFeedPlan(config, targetMl, usualFeedsPerDay(dayFeedCounts));

  const save = async (next: MilkFormulaConfig, undoTo: MilkFormulaConfig | null) => {
    setSaving(true);
    setError(null);
    try {
      const res = await onSave(next);
      if (res.error) setError(res.error);
      else setBefore(undoTo ? { profileId, config: undoTo } : null);
    } finally {
      setSaving(false);
    }
  };
  const use = (o: FeedPlanOption) =>
    void save(o.kind === 'feeds' ? { ...config, feedsPerDay: o.feedsPerDay } : { ...config, maxFeedMl: o.ml }, config);

  const card = 'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 transition-colors';
  if (!check || isFeedPlanKept(kept, profileId, weightKg, check)) {
    if (before?.profileId !== profileId) return null;
    return (
      <div className={`${card} flex items-center justify-between gap-3`} role="status">
        <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
          Feed plan saved: {config.feedsPerDay} feeds a day{config.maxFeedMl ? `, up to ${config.maxFeedMl} mL each` : ''}.
        </p>
        <button type="button" className={PLAIN} disabled={saving} onClick={() => void save(before.config, null)}>
          Undo
        </button>
      </div>
    );
  }

  const row = 'flex items-center justify-between gap-3 border-t border-stone-100 dark:border-stone-800 py-2.5';
  const title = 'text-sm font-bold text-stone-900 dark:text-white tabular-nums';
  const sub = 'text-xs text-stone-500 dark:text-stone-400';
  return (
    <section className={card} aria-label="Feed plan">
      <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Feed plan</h3>
      <p className="mt-1.5 text-sm font-semibold text-stone-900 dark:text-white tabular-nums">
        {check.feedsPerDay} feeds of {check.maxFeedMl} mL is {check.mostMl} mL. The recommended amount is now {check.targetMl} mL.
      </p>
      <p className={`${sub} mt-1 mb-2.5`}>
        These are the feeds a day and the largest feed you set in Formula.
        {check.loggedFeeds !== null && ` You logged about ${check.loggedFeeds} feeds a day this past week.`}
      </p>
      {check.options.map((o, i) => (
        <div key={o.kind} className={row}>
          <div className="min-w-0">
            <div className={title}>
              {o.kind === 'feeds' ? `${o.feedsPerDay} feeds of about ${o.ml} mL` : `${o.feedsPerDay} feeds, up to ${o.ml} mL`}
            </div>
            <div className={sub}>
              {o.kind === 'size'
                ? 'Raises your largest feed'
                : o.feedsPerDay === check.loggedFeeds
                  ? 'What you already do'
                  : 'Keeps your largest feed'}
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => use(o)}
            className={i === 0 ? `${BUTTON} bg-emerald-700 text-white hover:bg-emerald-800` : PLAIN}
          >
            Use this
          </button>
        </div>
      ))}
      <div className={row}>
        <div className="min-w-0">
          <div className={title}>Keep my limits</div>
          <div className={sub}>Asks again when the weight changes by {cfg.askAgainKg} kg</div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setBefore(null);
            addKept([{ profileId, weightKg: weightKg ?? 0, feeds: check.feedsPerDay, maxFeedMl: check.maxFeedMl }]);
          }}
          className={PLAIN}
        >
          Keep
        </button>
      </div>
      {error && <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">{error}</p>}
      {check.targetMl > cfg.askDoctorAboveMl && (
        <p className={`${sub} border-t border-stone-100 dark:border-stone-800 pt-2.5`}>
          Ask your doctor before giving more than about {cfg.askDoctorAboveMl} mL of formula a day, the usual most in the{' '}
          <a href={cfg.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
            American Academy of Pediatrics guide
          </a>
          . Follow your baby&apos;s hunger and fullness signs.
        </p>
      )}
    </section>
  );
};
