import React, { useMemo } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { NURSING_GUIDANCE, type NursingGuidanceSource } from '../../../data/nursingGuidance';
import { clusterFeedingCount, comfortSummary, toLocalYmd, weaningStatus } from '../../../utils/nursingInsights';
import type { BreastfeedingScheduleSettings, BreastfeedingSession } from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';

const Source: React.FC<{ source: NursingGuidanceSource }> = ({ source }) => (
  <a
    href={source.url}
    target="_blank"
    rel="noopener noreferrer"
    className="underline underline-offset-2 text-stone-600 dark:text-stone-300"
  >
    Source: {source.label}
  </a>
);

const Note: React.FC<{ tone: 'info' | 'warn'; title: string; children: React.ReactNode }> = ({
  tone,
  title,
  children,
}) => (
  // Folded to one line so the notes never push the log buttons far down; tap to read.
  <details
    className={`group rounded-2xl border px-3 ${
      tone === 'warn'
        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40'
        : 'border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40'
    }`}
  >
    <summary className="min-h-11 flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <Info
        className={`w-4 h-4 shrink-0 ${
          tone === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-sky-700 dark:text-sky-300'
        }`}
      />
      <span className="flex-1 min-w-0 text-xs font-bold text-stone-900 dark:text-white">{title}</span>
      <ChevronDown className="w-4 h-4 shrink-0 text-stone-500 transition-transform group-open:rotate-180" />
    </summary>
    <div className="pb-2.5 pl-6 space-y-1 text-xs text-stone-700 dark:text-stone-200">{children}</div>
  </details>
);

/**
 * Notes that appear under the status card only when the log calls for them:
 * cluster feeding, repeated breast discomfort, and the weaning plan for today.
 */
export const NursingNotes: React.FC<{
  sessions: BreastfeedingSession[];
  schedule: BreastfeedingScheduleSettings;
  nowMs: number;
  onUpdateSchedule: (updates: Partial<BreastfeedingScheduleSettings>) => void;
}> = ({ sessions, schedule, nowMs, onUpdateSchedule }) => {
  const cluster = useMemo(() => clusterFeedingCount(sessions, nowMs), [sessions, nowMs]);
  const comfort = useMemo(() => comfortSummary(sessions), [sessions]);
  const weaning = schedule.weaning ?? null;
  const wean = weaning ? weaningStatus(weaning) : null;
  const sore = comfort !== null && comfort.engorged + comfort.clogged > 0;

  if (!cluster && !comfort?.flag && !(weaning && wean)) return null;

  const shiftWeaning = (days: number) => {
    if (!weaning) return;
    const [y, m, d] = weaning.startDate.split('-').map((n) => parseInt(n, 10));
    const next = toLocalYmd(new Date(y, (m || 1) - 1, (d || 1) + days));
    onUpdateSchedule({ weaning: { ...weaning, startDate: next } });
  };

  return (
    <div className="space-y-2">
      {weaning && wean && (
        <Note tone="info" title={wean.finished ? 'Weaning plan complete' : `Weaning: aim for ${wean.targetSessions} session${wean.targetSessions === 1 ? '' : 's'} today`}>
          {!wean.finished && wean.nextDropDate && (
            <p className="tabular-nums">
              Down from {weaning.fromSessions}. Next step on {formatDateWords(wean.nextDropDate)}, one fewer every{' '}
              {weaning.stepDays} days.
            </p>
          )}
          {!wean.finished && sore && (
            <div className="flex flex-wrap items-center gap-2">
              <span>Engorged or clogged was logged in the last {comfort?.days} days.</span>
              <button
                type="button"
                onClick={() => shiftWeaning(APP_CONFIG.breastfeeding.weaning.holdDays)}
                className="h-9 px-3 rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
              >
                Hold {APP_CONFIG.breastfeeding.weaning.holdDays} more days
              </button>
            </div>
          )}
          <p>
            {NURSING_GUIDANCE.weaning.text} <Source source={NURSING_GUIDANCE.weaning.source} />
          </p>
        </Note>
      )}

      {comfort?.flag && (
        <Note tone="warn" title="Discomfort logged several times">
          <p className="tabular-nums">
            Last {comfort.days} days: {[
              comfort.clogged > 0 ? `clogged ${comfort.clogged}` : null,
              comfort.engorged > 0 ? `engorged ${comfort.engorged}` : null,
              comfort.tender > 0 ? `tender ${comfort.tender}` : null,
            ]
              .filter(Boolean)
              .join(', ')}
            .
          </p>
          <p>
            {NURSING_GUIDANCE.comfort.text} <Source source={NURSING_GUIDANCE.comfort.source} />
          </p>
        </Note>
      )}

      {cluster && (
        <Note tone="info" title={`${cluster} latches in the last ${APP_CONFIG.breastfeeding.clusterFeeding.windowHours} hours`}>
          <p>
            {NURSING_GUIDANCE.clusterFeeding.text} <Source source={NURSING_GUIDANCE.clusterFeeding.source} />
          </p>
        </Note>
      )}
    </div>
  );
};
