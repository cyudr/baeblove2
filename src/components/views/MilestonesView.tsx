import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  AGE_BRACKETS,
  CDC_ACTIVITY_TIPS,
  CDC_MILESTONES,
  CDC_MILESTONE_PAGE_URLS,
} from '../../data/milestonesData';
import { ACT_EARLY_POINTS, WELL_CHILD_VISITS } from '../../data/stageGuidance';
import { SG_BOOKLET_SOURCE, SG_VISION_HEARING_QUESTIONS, sgWindowForMonths } from '../../data/sgChildHealthBooklet';
import { MilestoneRecordEditor } from './MilestoneRecordEditor';
import { SourceLinks } from './StageGuidanceCard';
import { FoldCard } from '../common/FoldCard';
import { SkillsCard } from './stages/SkillsCard';
import { SKILLS } from '../../lib/skills';
import { withDeleteConfirm } from '../../lib/deleteConfirm';

interface MilestonesViewProps {
  bracketMonths: number;
  onSelectBracket: (months: number) => void;
  /** Bracket nearest the baby's age today, marked "Now"; null with no profile. */
  currentBracketMonths: number | null;
  /** The baby's age today in months; null with no profile. */
  ageMonths: number | null;
  onOpenCustomMilestoneModal: () => void;
  /** Open the skills card on arrival (for example from "See all"); cards are folded otherwise. */
  checklistOpen?: boolean;
}

export const MilestonesView: React.FC<MilestonesViewProps> = ({
  bracketMonths,
  onSelectBracket,
  currentBracketMonths,
  ageMonths,
  onOpenCustomMilestoneModal,
  checklistOpen = false,
}) => {
  const { activeCompletedMilestones, removeCompletedMilestone } = useApp();

  const [openId, setOpenId] = useState<string | null>(null);
  const [flagsOpen, setFlagsOpen] = useState(false);
  /** Last database error from a delete on this page. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const chipRowRef = useRef<HTMLDivElement | null>(null);

  const bracket = AGE_BRACKETS.find((b) => b.months === bracketMonths) ?? AGE_BRACKETS[0];
  const tickedIds = new Set(activeCompletedMilestones.map((c) => c.milestoneId));
  /** CDC items that count as seen, also when the same skill was ticked on the Singapore list. */
  const seenIds = new Set(SKILLS.filter((k) => k.ids.some((id) => tickedIds.has(id))).flatMap((k) => k.ids));
  const activityTips = CDC_ACTIVITY_TIPS[bracket.months] ?? [];
  const pageUrl = CDC_MILESTONE_PAGE_URLS[bracket.months];
  const visit = WELL_CHILD_VISITS.find((v) => Math.abs(v.day / 30.4375 - bracket.months) < 0.5);
  const screenings = visit?.screenings.filter((s) => !s.toLowerCase().includes('depression')) ?? [];
  const customMilestones = activeCompletedMilestones.filter((c) => c.isCustom);
  const sgWindow = sgWindowForMonths(bracket.months);
  const sgLink = [{ label: `HPB: ${SG_BOOKLET_SOURCE.title}`, url: SG_BOOKLET_SOURCE.url }];

  // Keep the selected bracket chip in view.
  useEffect(() => {
    const row = chipRowRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-bracket="${bracket.months}"]`);
    if (row && chip) row.scrollTo({ left: Math.max(0, chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2), behavior: 'smooth' });
    setOpenId(null);
  }, [bracket.months]);

  const handleDelete = async (id: string) => {
    setSaveError(null);
    const result = await removeCompletedMilestone(id);
    if (result.error) setSaveError(result.error);
  };

  const saveErrorLine = saveError ? (
    <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
      Not saved to the database: {saveError}
    </p>
  ) : null;

  return (
    <div className="space-y-3">
      {saveErrorLine}
      <SkillsCard
        ageMonths={ageMonths ?? currentBracketMonths ?? bracket.months}
        isNow={ageMonths !== null}
        onAddOwn={onOpenCustomMilestoneModal}
        defaultOpen={checklistOpen}
      />

      {/* Family milestones */}
      {customMilestones.length > 0 && (
        <FoldCard
          title={`Family milestones (${customMilestones.length})`}
          summary={customMilestones.map((m) => m.customTitle).filter(Boolean).join(', ')}
        >
          <div>
          {customMilestones.map((m, i) => {
            const isOpen = openId === m.milestoneId;
            return (
              <div key={m.milestoneId} className={i > 0 ? 'border-t border-stone-100 dark:border-stone-800' : ''}>
                <div className="flex items-start justify-between gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : m.milestoneId)}
                    aria-expanded={isOpen}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="block text-sm font-semibold text-stone-900 dark:text-white break-words">{m.customTitle}</span>
                    <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      {m.dateAchieved.slice(0, 10)}
                      {m.loggedBy ? ` · ${m.loggedBy}` : ''} · tap to change
                    </span>
                    {m.notes && !isOpen && (
                      <span className="block text-xs text-stone-600 dark:text-stone-300 mt-0.5 break-words">{m.notes}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => withDeleteConfirm(m.customTitle ?? 'milestone', () => void handleDelete(m.milestoneId))}
                    aria-label={`Delete ${m.customTitle ?? 'milestone'}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {isOpen && (
                  <div className="pb-3">
                    <MilestoneRecordEditor record={m} />
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </FoldCard>
      )}

      {/* Age picker for the activities and pediatrician cards below */}
      <div
        ref={chipRowRef}
        className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-2 shadow-xs"
      >
        {AGE_BRACKETS.map((b) => {
          const items = CDC_MILESTONES.filter((m) => m.ageMonthBracket === b.months);
          const done = items.filter((m) => seenIds.has(m.id)).length;
          const isSel = b.months === bracket.months;
          const isNow = b.months === currentBracketMonths;
          return (
            <button
              key={b.months}
              type="button"
              data-bracket={b.months}
              onClick={() => onSelectBracket(b.months)}
              aria-pressed={isSel}
              className={`shrink-0 min-w-16 h-14 px-2.5 rounded-xl flex flex-col items-center justify-center gap-0.5 border transition-colors cursor-pointer ${
                isSel
                  ? 'bg-stone-900 dark:bg-stone-100 border-stone-900 dark:border-stone-100 text-white dark:text-stone-900'
                  : isNow
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
              }`}
            >
              <span className="text-sm font-bold">{b.months}m</span>
              <span className="text-[0.625rem] font-mono opacity-80">
                {done}/{items.length}
                {isNow ? ' · now' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* CDC activities */}
      {activityTips.length > 0 && (
        <FoldCard
          title={`Activities to try at ${bracket.label}`}
          summary={`${activityTips.length} ${activityTips.length === 1 ? 'idea' : 'ideas'} from the CDC`}
        >
          <ul className="space-y-1.5">
            {activityTips.map((tip) => (
              <li key={tip} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-2 shrink-0" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          {pageUrl && <SourceLinks links={[{ label: 'CDC: what you can do for your child', url: pageUrl }]} />}
        </FoldCard>
      )}

      {/* When to talk to your pediatrician (CDC Act Early + AAP screening) */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 shadow-xs">
        <button
          type="button"
          onClick={() => setFlagsOpen((v) => !v)}
          aria-expanded={flagsOpen}
          className="w-full min-h-14 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block text-sm font-bold text-stone-900 dark:text-white">When to talk to your pediatrician</span>
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              {screenings.length > 0
                ? `Recommended at the ${bracket.label} visit: ${screenings.join(' and ').toLowerCase()}`
                : 'If you are concerned, act early'}
            </span>
          </span>
          <ChevronDown className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${flagsOpen ? 'rotate-180' : ''}`} />
        </button>
        {flagsOpen && (
          <div className="pb-4 space-y-2">
            <ul className="space-y-1.5">
              {ACT_EARLY_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 mt-2 shrink-0" aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
              {sgWindow.concerns.map((c) => (
                <li key={c} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 mt-2 shrink-0" aria-hidden="true" />
                  <span>Singapore booklet: tell your doctor if your child {c.charAt(0).toLowerCase() + c.slice(1)}.</span>
                </li>
              ))}
              {bracket.months >= 15 &&
                SG_VISION_HEARING_QUESTIONS.map((q) => (
                  <li key={q} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600 mt-2 shrink-0" aria-hidden="true" />
                    <span>{q}</span>
                  </li>
                ))}
              {screenings.length > 0 && (
                <li className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 mt-2 shrink-0" aria-hidden="true" />
                  <span>
                    The AAP recommends {screenings.join(' and ').toLowerCase()} at the {bracket.label.toLowerCase()} checkup.
                  </span>
                </li>
              )}
            </ul>
            <SourceLinks
              ids={['cdc-screening', 'cdc-find-ei']}
              links={[...(pageUrl ? [{ label: `CDC: ${bracket.label} milestones`, url: pageUrl }] : []), ...sgLink]}
            />
          </div>
        )}
      </section>
    </div>
  );
};
