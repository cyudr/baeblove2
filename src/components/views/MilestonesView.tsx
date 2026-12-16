import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Check, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  AGE_BRACKETS,
  CDC_ACTIVITY_TIPS,
  CDC_MILESTONES,
  CDC_MILESTONE_PAGE_URLS,
  LEGACY_MILESTONES,
} from '../../data/milestonesData';
import { ACT_EARLY_POINTS, WELL_CHILD_VISITS } from '../../data/stageGuidance';
import { SG_BOOKLET_SOURCE, SG_DEV_ITEM_ID, SG_VISION_HEARING_QUESTIONS, sgWindowForMonths } from '../../data/sgChildHealthBooklet';
import { MilestoneRecordEditor } from './MilestoneRecordEditor';
import { SourceLinks } from './StageGuidanceCard';
import type { ChildProfile, MilestoneCategory, MilestoneItem } from '../../types';
import { getLocalTodayDateStr } from '../../utils/ageCalculator';
import { CardDetailPopupModal } from '../modals/CardDetailPopupModal';

interface MilestonesViewProps {
  bracketMonths: number;
  onSelectBracket: (months: number) => void;
  /** Bracket nearest the baby's age today, marked "Now"; null with no profile. */
  currentBracketMonths: number | null;
  onOpenCustomMilestoneModal: () => void;
}

const CATEGORY_CHIPS: Array<{ id: 'all' | MilestoneCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movement', label: 'Movement' },
  { id: 'language', label: 'Language' },
  { id: 'cognitive', label: 'Thinking' },
  { id: 'social', label: 'Social' },
];

const SHORT_CATEGORY: Record<MilestoneCategory, string> = {
  movement: 'Movement',
  language: 'Language',
  cognitive: 'Thinking',
  social: 'Social',
};

export const MilestonesView: React.FC<MilestonesViewProps> = ({
  bracketMonths,
  onSelectBracket,
  currentBracketMonths,
  onOpenCustomMilestoneModal,
}) => {
  const { activeProfile, activeCompletedMilestones, toggleMilestone, removeCompletedMilestone, unitSystem } = useApp();

  const [category, setCategory] = useState<'all' | MilestoneCategory>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [flagsOpen, setFlagsOpen] = useState(false);
  const [sgOpen, setSgOpen] = useState(false);
  const [guideItem, setGuideItem] = useState<MilestoneItem | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  /** Last database error from a tick, untick or delete on this page. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const chipRowRef = useRef<HTMLDivElement | null>(null);

  const bracket = AGE_BRACKETS.find((b) => b.months === bracketMonths) ?? AGE_BRACKETS[0];
  const completedById = new Map(activeCompletedMilestones.map((c) => [c.milestoneId, c]));
  const official = CDC_MILESTONES.filter((m) => m.ageMonthBracket === bracket.months);
  const doneCount = official.filter((m) => completedById.has(m.id)).length;
  // Ticks saved against items from the older CDC list stay visible (not counted in the total).
  const legacyTicked = LEGACY_MILESTONES.filter((m) => m.ageMonthBracket === bracket.months && completedById.has(m.id));
  const legacyIds = new Set(legacyTicked.map((m) => m.id));
  const visible = [...official, ...legacyTicked].filter((m) => category === 'all' || m.category === category);
  const activityTips = CDC_ACTIVITY_TIPS[bracket.months] ?? [];
  const pageUrl = CDC_MILESTONE_PAGE_URLS[bracket.months];
  const visit = WELL_CHILD_VISITS.find((v) => Math.abs(v.day / 30.4375 - bracket.months) < 0.5);
  const screenings = visit?.screenings.filter((s) => !s.toLowerCase().includes('depression')) ?? [];
  const customMilestones = activeCompletedMilestones.filter((c) => c.isCustom);
  const sgWindow = sgWindowForMonths(bracket.months);
  const sgAreas = Array.from(new Set(sgWindow.items.map((i) => i.area)));
  const sgLink = [{ label: `HPB: ${SG_BOOKLET_SOURCE.title}`, url: SG_BOOKLET_SOURCE.url }];

  // Keep the selected bracket chip in view.
  useEffect(() => {
    const row = chipRowRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-bracket="${bracket.months}"]`);
    if (row && chip) row.scrollTo({ left: Math.max(0, chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2), behavior: 'smooth' });
    setOpenId(null);
  }, [bracket.months]);

  const handleToggle = async (id: string) => {
    if (!activeProfile) return;
    if (!completedById.has(id)) confetti({ particleCount: 45, spread: 55, origin: { y: 0.7 } });
    setSaveError(null);
    const result = await toggleMilestone(id);
    if (result.error) setSaveError(result.error);
  };

  const handleDelete = async (id: string) => {
    setPendingDeleteId(null);
    setSaveError(null);
    const result = await removeCompletedMilestone(id);
    if (result.error) setSaveError(result.error);
  };

  const saveErrorLine = saveError ? (
    <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
      Not saved to the database: {saveError}
    </p>
  ) : null;

  const fallbackProfile: ChildProfile = {
    id: 'browse-baby',
    name: 'Baby',
    type: 'baby',
    gender: 'undisclosed',
    dateOfEvent: getLocalTodayDateStr(),
    avatarColor: '#10b981',
    avatarIcon: '👶',
  };

  return (
    <div className="space-y-3">
      {/* Age brackets */}
      <div
        ref={chipRowRef}
        className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-2 shadow-xs"
      >
        {AGE_BRACKETS.map((b) => {
          const items = CDC_MILESTONES.filter((m) => m.ageMonthBracket === b.months);
          const done = items.filter((m) => completedById.has(m.id)).length;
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

      {/* Checklist */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">{bracket.label} checklist</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">{bracket.summary}</p>
          </div>
          <span className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
            {doneCount}/{official.length}
          </span>
        </div>
        {saveErrorLine}

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              aria-pressed={category === c.id}
              className={`h-9 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                category === c.id
                  ? 'bg-stone-900 dark:bg-stone-100 border-stone-900 dark:border-stone-100 text-white dark:text-stone-900'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div>
          {visible.map((m, i) => {
            const record = completedById.get(m.id);
            const done = Boolean(record);
            const isOpen = openId === m.id;
            return (
              <div key={m.id} className={i > 0 ? 'border-t border-stone-100 dark:border-stone-800' : ''}>
                <div className="flex items-center gap-1 min-h-13">
                  <button
                    type="button"
                    onClick={() => void handleToggle(m.id)}
                    disabled={!activeProfile}
                    aria-pressed={done}
                    aria-label={`${done ? 'Untick' : 'Tick'} ${m.title}`}
                    className="w-11 h-11 shrink-0 flex items-center justify-center cursor-pointer disabled:cursor-default"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                        done ? 'bg-emerald-600 text-white' : 'border-2 border-stone-300 dark:border-stone-600 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : m.id)}
                    aria-expanded={isOpen}
                    className="flex-1 min-w-0 min-h-11 py-1.5 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <span className="flex-1 min-w-0">
                      <span
                        className={`block text-sm leading-snug ${
                          done ? 'text-stone-500 dark:text-stone-400' : 'text-stone-900 dark:text-white'
                        }`}
                      >
                        {m.title}
                      </span>
                      <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                        {SHORT_CATEGORY[m.category]}
                        {legacyIds.has(m.id) ? ' · from the older CDC list' : ''}
                        {record ? ` · ticked ${record.dateAchieved}` : ''}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>
                {isOpen && (
                  <div className="pl-12 pb-3 space-y-1.5 text-[0.8125rem] leading-relaxed text-stone-600 dark:text-stone-300">
                    <p>{m.description}</p>
                    {m.tips && (
                      <p className="text-stone-800 dark:text-stone-100">
                        <span className="font-semibold">How to encourage it: </span>
                        {m.tips}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setGuideItem(m)}
                      className="inline-flex items-center gap-1 min-h-9 text-xs font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                    >
                      Full guide <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {record && <MilestoneRecordEditor record={record} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenCustomMilestoneModal}
          disabled={!activeProfile}
          className="w-full h-11 rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/50 text-sm font-bold text-stone-700 dark:text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Add your own milestone
        </button>
        <p className="text-[0.6875rem] leading-relaxed text-stone-500 dark:text-stone-400">
          Each item is something most children (75% or more) can do by this age.
        </p>
        {pageUrl && <SourceLinks links={[{ label: `CDC: ${bracket.label} milestones`, url: pageUrl }]} />}
      </section>

      {/* CDC activities */}
      {activityTips.length > 0 && (
        <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-2">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Activities to try at {bracket.label}</h3>
          <ul className="space-y-1.5">
            {activityTips.map((tip) => (
              <li key={tip} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-2 shrink-0" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          {pageUrl && <SourceLinks links={[{ label: 'CDC: what you can do for your child', url: pageUrl }]} />}
        </section>
      )}

      {/* Singapore Child Health Booklet developmental checklist for the matching screening window */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 shadow-xs">
        <button
          type="button"
          onClick={() => setSgOpen((v) => !v)}
          aria-expanded={sgOpen}
          className="w-full min-h-14 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block text-sm font-bold text-stone-900 dark:text-white">Singapore developmental checklist</span>
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              Screening at {sgWindow.label} · {sgWindow.items.length} items, with the age 90% of children reach each
            </span>
          </span>
          <ChevronDown className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${sgOpen ? 'rotate-180' : ''}`} />
        </button>
        {sgOpen && (
          <div className="pb-4 space-y-3">
            {saveErrorLine}
            {sgAreas.map((area) => (
              <div key={area} className="space-y-1">
                <h4 className="text-[0.6875rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">{area}</h4>
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {sgWindow.items
                    .filter((i) => i.area === area)
                    .map((i) => {
                      const sgId = SG_DEV_ITEM_ID.get(i) ?? `sg-${i.label}`;
                      const record = completedById.get(sgId);
                      const isOpen = openId === sgId;
                      return (
                        <li key={i.label} className="py-1">
                          <div className="flex items-start gap-1">
                            <button
                              type="button"
                              onClick={() => void handleToggle(sgId)}
                              disabled={!activeProfile}
                              aria-pressed={Boolean(record)}
                              aria-label={`${record ? 'Untick' : 'Tick'} ${i.label}`}
                              className="w-11 h-11 -ml-2 shrink-0 flex items-center justify-center cursor-pointer disabled:cursor-default"
                            >
                              <span
                                className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                                  record ? 'bg-emerald-600 text-white' : 'border-2 border-stone-300 dark:border-stone-600 text-transparent'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[3]" />
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => record && setOpenId(isOpen ? null : sgId)}
                              aria-expanded={record ? isOpen : undefined}
                              className={`flex-1 min-w-0 min-h-11 py-1.5 flex items-start justify-between gap-3 text-left ${record ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <span className="min-w-0">
                                <span className={`block text-[0.8125rem] font-semibold ${record ? 'text-stone-500 dark:text-stone-400' : 'text-stone-900 dark:text-white'}`}>
                                  {i.label}
                                </span>
                                <span className="block text-xs leading-relaxed text-stone-600 dark:text-stone-300">{i.detail}</span>
                                {record && (
                                  <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                                    Ticked {record.dateAchieved.slice(0, 10)}
                                    {record.loggedBy ? ` by ${record.loggedBy}` : ''} · tap to change
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 text-right text-[0.6875rem] font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                {i.age90} mo
                              </span>
                            </button>
                          </div>
                          {record && isOpen && (
                            <div className="pl-9 pb-2">
                              <MilestoneRecordEditor record={record} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
            <p className="text-[0.6875rem] leading-relaxed text-stone-500 dark:text-stone-400">
              Tick a skill when your child does it; the date is saved and shows in the Journal. The number on the right is the age in months by which 90% of Singapore children reach that skill. If your child has not reached a skill by then, talk to your doctor.
            </p>
            <SourceLinks links={sgLink} />
          </div>
        )}
      </section>

      {/* Family milestones */}
      {customMilestones.length > 0 && (
        <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-1">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white pb-1">
            Family milestones ({customMilestones.length})
          </h3>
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
                  {pendingDeleteId === m.milestoneId ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete(m.milestoneId)}
                      className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[0.6875rem] font-bold shrink-0 cursor-pointer"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(m.milestoneId)}
                      aria-label={`Delete ${m.customTitle ?? 'milestone'}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="pb-3">
                    <MilestoneRecordEditor record={m} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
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

      <CardDetailPopupModal
        isOpen={guideItem !== null}
        onClose={() => setGuideItem(null)}
        type="milestone-detail"
        profile={activeProfile ?? fallbackProfile}
        unitSystem={unitSystem}
        data={{ milestoneItem: guideItem ?? undefined }}
      />
    </div>
  );
};
