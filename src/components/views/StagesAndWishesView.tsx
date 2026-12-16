import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Apple,
  Baby,
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  HeartHandshake,
  Milk,
  Moon,
  Sparkles,
  Stethoscope,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  BABY_MONTH_STAGES,
  getBabyStageRecommendations,
  getBabyWeekStage,
  getFetalWeekRecommendations,
  getFetalWeekStage,
} from '../../data/stagesExpectationsData';
import {
  AGE_BRACKETS,
  CATEGORY_METADATA,
  CDC_MILESTONES,
  CDC_MILESTONE_PAGE_URLS,
} from '../../data/milestonesData';
import { BABY_RECIPES, FETAL_MATERNAL_RECIPES } from '../../data/recipeData';
import { getLocalTodayDateStr } from '../../utils/ageCalculator';
import {
  formatSpanDays,
  nearestBracketMonths,
  stopMonths,
  stopTitle,
  type StageStop,
} from '../../utils/stageTimeline';
import type { ChildProfile } from '../../types';
import { CardDetailPopupModal, type PopupCardType } from '../modals/CardDetailPopupModal';
import { SourceLinks, StageGuidanceCard } from './StageGuidanceCard';

interface StagesAndWishesViewProps {
  stop: StageStop;
  nextStop: StageStop | null;
  /** Index of the selected stop relative to the current one: 0 = now, <0 past, >0 future. */
  relation: number;
  /** Profile age in days today (since birth, or since LMP for pregnancy); null with no profile. */
  ageDays: number | null;
  onOpenLoveNoteModal: (stageLabel: string) => void;
  onSeeAllMilestones: (bracketMonths: number) => void;
  /** Opens the measurement / doctor visit form (used by the checkup row). */
  onOpenLogModal?: () => void;
}

interface FocusRow {
  tag: string;
  title: string;
  desc: string;
  more?: string;
  popup?: PopupCardType;
}

const BABY_ICONS: LucideIcon[] = [Milk, Moon, Blocks, Stethoscope];
const FETAL_ICONS: LucideIcon[] = [Baby, Heart, Stethoscope, Apple, Sparkles, HeartHandshake];

const FOCUS_TONES = [
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  'bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200',
];

const SHORT_CATEGORY: Record<string, string> = {
  movement: 'Movement',
  language: 'Language',
  cognitive: 'Thinking',
  social: 'Social',
};

/** Month range a recipe's stage bracket covers, e.g. '6–8 Months' -> [6, 8], '9–12+ Months' -> [9, 99]. */
function recipeMonthRange(stageBracket: string): [number, number] | null {
  const m = stageBracket.match(/(\d+)\s*[–-]\s*(\d+)(\+)?/);
  if (!m) return null;
  return [Number(m[1]), m[3] ? 99 : Number(m[2])];
}

export const StagesAndWishesView: React.FC<StagesAndWishesViewProps> = ({
  stop,
  nextStop,
  relation,
  ageDays,
  onOpenLoveNoteModal,
  onSeeAllMilestones,
  onOpenLogModal,
}) => {
  const {
    activeBabyMeasurements,
    meals,
    activeProfile,
    activeLoveNotes,
    deleteLoveNote,
    activeCompletedMilestones,
    toggleMilestone,
    unitSystem,
  } = useApp();

  const isFetal = stop.kind === 'fetal';
  /** Date of the latest logged doctor visit (yyyy-mm-dd), for the checkup row. */
  const lastVisitDate =
    activeBabyMeasurements
      .filter((m) => m.pediatricianVisit && m.date)
      .map((m) => m.date.slice(0, 10))
      .sort()
      .pop() ?? null;
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [popupType, setPopupType] = useState<PopupCardType | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  /** Last database error from a milestone tick or "Mark as tried" on this stage. */
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setOpenRow(null);
    setPendingDeleteId(null);
    setSaveError(null);
  }, [stop.key]);

  // ---- Stage content -------------------------------------------------------
  let leap = '';
  let wonder = '';
  let prompt = '';
  let growthNote = '';
  let focus: FocusRow[] = [];

  if (stop.kind === 'fetal') {
    const st = getFetalWeekStage(stop.num);
    const r = getFetalWeekRecommendations(stop.num);
    leap = `Size of a ${st.fruitComparison} · ${st.babyLength} · ${st.babyWeight}`;
    wonder = st.biologicalWonder;
    prompt = st.wishPrompt;
    growthNote = st.lovingGrowthNote;
    focus = [
      { tag: 'Baby this week', title: st.whatToExpect.forBaby[0] ?? '', desc: st.whatToExpect.forBaby.slice(1).join(' · ') },
      { tag: 'You this week', title: st.whatToExpect.forParent[0] ?? '', desc: st.whatToExpect.forParent.slice(1).join(' · '), more: `Try this: ${st.whatToExpect.careTip}` },
      { tag: r.pillar1.tag, title: r.pillar1.title, desc: r.pillar1.desc, popup: 'fetal-rec-screening' },
      { tag: r.pillar2.tag, title: r.pillar2.title, desc: r.pillar2.desc, popup: 'fetal-rec-nutrition' },
      { tag: r.pillar3.tag, title: r.pillar3.title, desc: r.pillar3.desc, popup: 'fetal-rec-comfort' },
      { tag: r.pillar4.tag, title: r.pillar4.title, desc: r.pillar4.desc, popup: 'fetal-rec-bonding' },
    ];
  } else if (stop.kind === 'week') {
    const st = getBabyWeekStage(stop.num);
    const r = getBabyStageRecommendations(stop.num, true);
    leap = st.developmentLeap;
    wonder = st.biologicalWonder;
    prompt = st.wishPrompt;
    growthNote = st.growthNote;
    focus = [
      { tag: r.pillar1.tag, title: r.pillar1.title, desc: r.pillar1.desc, more: st.whatToExpect.feedingNotes, popup: 'baby-rec-nutrition' },
      { tag: r.pillar2.tag, title: r.pillar2.title, desc: r.pillar2.desc, more: st.whatToExpect.sleepAndSoothe, popup: 'baby-rec-sleep' },
      { tag: r.pillar3.tag, title: r.pillar3.title, desc: r.pillar3.desc, more: `Try this: ${st.whatToExpect.interactionIdea}`, popup: 'baby-rec-play' },
      { tag: r.pillar4.tag, title: r.pillar4.title, desc: r.pillar4.desc, popup: 'baby-rec-safety' },
    ];
  } else {
    const st = BABY_MONTH_STAGES.find((m) => m.month === stop.num) ?? BABY_MONTH_STAGES[BABY_MONTH_STAGES.length - 1];
    const r = getBabyStageRecommendations(stop.num, false);
    leap = st.subtitle;
    wonder = st.biologicalWonder;
    prompt = st.wishPrompt;
    growthNote = st.parentPepTalk || st.lovingGrowthNote;
    focus = [
      { tag: r.pillar1.tag, title: r.pillar1.title, desc: r.pillar1.desc, more: st.whatToExpect.feedingAndTastes, popup: 'baby-rec-nutrition' },
      { tag: r.pillar2.tag, title: r.pillar2.title, desc: r.pillar2.desc, more: st.whatToExpect.sleepAndRhythms, popup: 'baby-rec-sleep' },
      { tag: r.pillar3.tag, title: r.pillar3.title, desc: r.pillar3.desc, more: `Try this: ${st.whatToExpect.sensoryPlayIdea}`, popup: 'baby-rec-play' },
      { tag: r.pillar4.tag, title: r.pillar4.title, desc: r.pillar4.desc, popup: 'baby-rec-safety' },
    ];
  }

  const title = stopTitle(stop);

  // ---- Hero badge + progress to the next stage ----------------------------
  let whenText: string;
  if (ageDays === null) whenText = '';
  else if (relation === 0) whenText = 'Now';
  else if (relation > 0) whenText = `In ${formatSpanDays(stop.startDay - ageDays)}`;
  else whenText = `${formatSpanDays(ageDays - stop.startDay)} ago`;

  let progressPct = 0;
  let nextLine = nextStop ? `Next: ${nextStop.label} · ${stopTitle(nextStop)}` : 'Last stage in the guide';
  if (ageDays !== null && relation === 0 && nextStop) {
    const span = Math.max(1, nextStop.startDay - stop.startDay);
    progressPct = Math.min(100, Math.max(0, Math.round(((ageDays - stop.startDay) / span) * 100)));
    nextLine = `Next: ${nextStop.label} · ${stopTitle(nextStop)} in ${formatSpanDays(nextStop.startDay - ageDays)}`;
  } else if (relation < 0) {
    progressPct = 100;
  }

  // ---- Milestones to watch (baby only) ------------------------------------
  const bracketMonths = isFetal ? null : nearestBracketMonths(stopMonths(stop));
  const bracket = bracketMonths !== null ? AGE_BRACKETS.find((b) => b.months === bracketMonths) : undefined;
  const bracketItems = bracketMonths !== null ? CDC_MILESTONES.filter((m) => m.ageMonthBracket === bracketMonths) : [];
  const doneIds = new Set(activeCompletedMilestones.map((c) => c.milestoneId));
  const doneCount = bracketItems.filter((m) => doneIds.has(m.id)).length;
  const watchItems = [
    ...bracketItems.filter((m) => !doneIds.has(m.id)),
    ...bracketItems.filter((m) => doneIds.has(m.id)),
  ].slice(0, 4);
  /** Hero lines: one CDC checklist item from each area for the nearest checklist age. */
  const heroMilestones = (['social', 'language', 'cognitive', 'movement'] as const)
    .map((cat) => bracketItems.find((m) => m.category === cat))
    .filter((m): m is (typeof bracketItems)[number] => Boolean(m));
  const milestonePageUrl = bracketMonths !== null ? CDC_MILESTONE_PAGE_URLS[bracketMonths] : undefined;
  /** Age (days) the sourced guidance is for: today's age on the current stage, else the stage's start. */
  const guidanceDay = relation === 0 && ageDays !== null ? ageDays : stop.startDay;

  const handleToggle = async (id: string) => {
    if (!activeProfile) return;
    if (!doneIds.has(id)) confetti({ particleCount: 45, spread: 55, origin: { y: 0.7 } });
    setSaveError(null);
    const result = await toggleMilestone(id);
    if (result.error) setSaveError(result.error);
  };

  // ---- Recipes ---------------------------------------------------------------
  const months = isFetal ? 0 : stopMonths(stop);
  const recipes = isFetal
    ? FETAL_MATERNAL_RECIPES
    : BABY_RECIPES.filter((r) => {
        const range = recipeMonthRange(r.stageBracket);
        if (!range) return false;
        return months >= range[0] - 0.6 && months <= range[1] + 0.6;
      });
  /** Recipe id -> date it was first logged as a meal ("Mark as tried"). */
  const recipeTriedOn = new Map<string, string>();
  for (const m of meals.activeRecords) {
    if (!m.recipe_id || !m.date) continue;
    const seen = recipeTriedOn.get(m.recipe_id);
    if (!seen || m.date < seen) recipeTriedOn.set(m.recipe_id, m.date);
  }
  const [markingRecipe, setMarkingRecipe] = useState<string | null>(null);
  /** Logs the recipe as a meal now; it can be edited in Routine, Meals. */
  const markRecipeTried = async (recipeId: string, title: string) => {
    setMarkingRecipe(recipeId);
    setSaveError(null);
    const at = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const key = title.trim().toLowerCase();
    const result = await meals.add({
      date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
      time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
      food: title,
      first_time: !meals.activeRecords.some((m) => (m.food ?? '').trim().toLowerCase() === key),
      recipe_id: recipeId,
    });
    if (result.error) setSaveError(result.error);
    setMarkingRecipe(null);
  };
  const showRecipes = isFetal || (months >= 5.4 && recipes.length > 0);

  // ---- Wishes written for this stage ----------------------------------------
  const stageWishes = activeLoveNotes.filter((n) => n.stageLabel === stop.label);

  const fallbackProfile: ChildProfile = {
    id: 'browse-baby',
    name: 'Baby',
    type: isFetal ? 'fetal' : 'baby',
    gender: 'undisclosed',
    dateOfEvent: getLocalTodayDateStr(),
    avatarColor: '#10b981',
    avatarIcon: '👶',
  };

  const fetalStage = isFetal ? getFetalWeekStage(stop.num) : null;

  return (
    <div className="space-y-3">
      {/* Hero */}
      <section className="rounded-3xl bg-amber-50 dark:bg-stone-950 border border-amber-200 dark:border-stone-800 text-stone-900 dark:text-stone-50 p-5 space-y-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-amber-800 dark:text-amber-300">{stop.label}</span>
          {whenText && (
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                relation === 0 ? 'bg-amber-400 text-stone-900' : 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200'
              }`}
            >
              {whenText}
            </span>
          )}
        </div>
        <h3 className="text-2xl font-black leading-tight tracking-tight">{title}</h3>
        {isFetal ? (
          <>
            <p className="text-sm text-stone-600 dark:text-stone-300">{leap}</p>
            <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">{wonder}</p>
          </>
        ) : (
          bracket &&
          heroMilestones.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-bold text-stone-600 dark:text-stone-300">By {bracket.label.toLowerCase()}, most babies (CDC checklist):</p>
              <ul className="space-y-0.5">
                {heroMilestones.map((m) => (
                  <li key={m.id} className="flex items-start gap-2 text-sm leading-relaxed text-stone-800 dark:text-stone-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-2 shrink-0" aria-hidden="true" />
                    <span>{m.title}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Every child develops at their own pace. The checklist is from the CDC; stage names and notes are
                BaeLove&apos;s own, not from a health source.
              </p>
            </div>
          )
        )}
        <button
          type="button"
          onClick={() => setPopupType(isFetal ? 'fetal-stage' : 'baby-stage')}
          className="inline-flex items-center gap-1 min-h-11 -my-1.5 text-xs font-bold text-amber-800 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200 cursor-pointer"
        >
          More about this stage <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <div className="space-y-1.5 pt-1">
          <div className="h-1.5 rounded-full bg-amber-200/70 dark:bg-stone-700 overflow-hidden">
            <div className="h-full bg-amber-400 rounded-full" style={{ width: `${progressPct}%` }} />
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-300">{nextLine}</p>
        </div>
      </section>

      {saveError && (
        <p role="alert" className="px-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
          Not saved to the database: {saveError}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        {/* This week: one card, each topic and checkup once (baby) */}
        {!isFetal && (
          <StageGuidanceCard
            variant="week"
            ageDays={guidanceDay}
            heading={relation === 0 ? 'This week' : `At ${stop.label}`}
            checkupLog={
              relation === 0 && onOpenLogModal ? { lastVisitDate: lastVisitDate, onLog: onOpenLogModal } : undefined
            }
          />
        )}

        {/* What helps right now (pregnancy) */}
        {isFetal && (
        <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 pt-3 pb-1 shadow-xs">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white pb-1">
            {relation === 0 ? 'What helps right now' : `What helps at ${stop.label}`}
          </h3>
          {focus.map((row, i) => {
            const isOpen = openRow === i;
            const hasMore = Boolean(row.desc || row.more || row.popup);
            return (
              <div key={`${row.tag}-${i}`} className={i > 0 ? 'border-t border-stone-100 dark:border-stone-800' : ''}>
                <button
                  type="button"
                  onClick={() => hasMore && setOpenRow(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="w-full min-h-14 py-2.5 flex items-center gap-3 text-left cursor-pointer"
                >
                  <span
                    className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${FOCUS_TONES[i % FOCUS_TONES.length]}`}
                    aria-hidden="true"
                  >
                    {React.createElement((isFetal ? FETAL_ICONS : BABY_ICONS)[i] ?? Sparkles, { className: 'w-4 h-4' })}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.6875rem] font-bold text-stone-500 dark:text-stone-400">{row.tag}</span>
                    <span className="block text-sm font-bold text-stone-900 dark:text-white leading-snug">{row.title}</span>
                  </span>
                  {hasMore && (
                    <ChevronDown
                      className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  )}
                </button>
                {isOpen && (
                  <div className="pl-12 pb-3 space-y-1.5 text-[0.8125rem] leading-relaxed text-stone-600 dark:text-stone-300">
                    {row.desc && <p>{row.desc}</p>}
                    {row.more && <p className="text-stone-800 dark:text-stone-100">{row.more}</p>}
                    {row.popup && (
                      <button
                        type="button"
                        onClick={() => setPopupType(row.popup!)}
                        className="inline-flex items-center gap-1 min-h-9 text-xs font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      >
                        Full guide <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
        )}

        <div className="space-y-3">
          {/* Milestones to watch */}
          {bracket && bracketItems.length > 0 && (
            <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Milestones to watch</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    CDC {bracket.label} checklist ·{' '}
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {doneCount} of {bracketItems.length}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSeeAllMilestones(bracket.months)}
                  className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer shrink-0"
                >
                  See all
                </button>
              </div>
              <div className="h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{ width: `${Math.round((doneCount / bracketItems.length) * 100)}%` }}
                />
              </div>
              <div>
                {watchItems.map((m) => {
                  const done = doneIds.has(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleToggle(m.id)}
                      disabled={!activeProfile}
                      aria-pressed={done}
                      className="w-full min-h-11 py-1 flex items-center gap-3 text-left cursor-pointer disabled:cursor-default"
                    >
                      <span
                        className={`w-6 h-6 shrink-0 rounded-lg flex items-center justify-center ${
                          done
                            ? 'bg-emerald-600 text-white'
                            : 'border-2 border-stone-300 dark:border-stone-600 text-transparent'
                        }`}
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                      </span>
                      <span
                        className={`flex-1 min-w-0 text-sm ${
                          done ? 'line-through text-stone-500 dark:text-stone-400' : 'text-stone-900 dark:text-white'
                        }`}
                      >
                        {m.title}
                      </span>
                      <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 shrink-0">
                        {SHORT_CATEGORY[m.category] ?? CATEGORY_METADATA[m.category]?.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {milestonePageUrl && (
                <SourceLinks links={[{ label: `CDC: ${bracket.label} milestones`, url: milestonePageUrl }]} />
              )}
            </section>
          )}

          {/* Recipes */}
          {showRecipes ? (
            <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-2.5">
              <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">
                {isFetal ? 'Nourishing recipes for you' : 'First foods for this age'}
              </h3>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none snap-x">
                {recipes.map((r) => {
                  const triedOn = isFetal ? undefined : recipeTriedOn.get(r.id);
                  return (
                    <div
                      key={r.id}
                      className="snap-start shrink-0 w-52 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex flex-col hover:border-amber-400"
                    >
                      <button
                        type="button"
                        onClick={() => setPopupType(isFetal ? 'fetal-rec-nutrition' : 'baby-rec-nutrition')}
                        className="min-h-20 p-3 pb-2 text-left flex flex-col gap-1.5 flex-1 cursor-pointer"
                      >
                        <span className="text-[0.8125rem] font-bold leading-snug text-stone-900 dark:text-white">{r.title}</span>
                        <span className="text-[0.6875rem] text-amber-900 dark:text-amber-300">
                          {r.stageBracket.replace(/\s*\(.*\)\s*$/, '')} · {r.prepTime}
                        </span>
                      </button>
                      {!isFetal && relation === 0 && !meals.isMissing && (
                        <div className="px-3 pb-3">
                          {triedOn ? (
                            <span className="min-h-9 flex items-center gap-1 text-[0.6875rem] font-semibold text-emerald-800 dark:text-emerald-300">
                              <Check className="w-3.5 h-3.5" />
                              Tried on {new Date(`${triedOn}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={markingRecipe === r.id}
                              onClick={() => void markRecipeTried(r.id, r.title)}
                              className="w-full min-h-9 px-2 rounded-xl text-[0.6875rem] font-bold text-emerald-800 dark:text-emerald-200 bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-800 cursor-pointer disabled:opacity-60"
                            >
                              {markingRecipe === r.id ? 'Saving…' : 'Mark as tried'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            !isFetal && (
              <p className="px-1 text-xs text-stone-500 dark:text-stone-400">
                Solid-food recipes appear from Week 24 (around 6 months).
              </p>
            )
          )}

          {/* Wish card */}
          <section className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-2.5">
            <p className="text-xs font-bold text-rose-700 dark:text-rose-300">A wish for {stop.label}</p>
            <p className="text-[1.0625rem] leading-snug font-bold text-stone-900 dark:text-white">{prompt}</p>
            {stageWishes.map((note) => (
              <div key={note.id} className="bg-white dark:bg-stone-900 rounded-2xl p-3 space-y-1">
                <p className="text-sm font-serif italic leading-relaxed text-stone-900 dark:text-stone-100 break-words">
                  &ldquo;{note.content}&rdquo;
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    {note.emoji ? `${note.emoji} ` : ''}
                    {note.author} · {note.date}
                  </span>
                  {pendingDeleteId === note.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          deleteLoveNote(note.id);
                          setPendingDeleteId(null);
                        }}
                        className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[0.6875rem] font-bold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(null)}
                        className="h-8 px-2 rounded-lg text-[0.6875rem] font-semibold text-stone-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(note.id)}
                      aria-label="Delete wish"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => onOpenLoveNoteModal(stop.label)}
              disabled={!activeProfile}
              className="w-full h-12 rounded-2xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-[0.9375rem] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Heart className="w-4 h-4 fill-white" />
              Write a wish
            </button>
            {growthNote && <p className="text-xs font-serif italic text-stone-600 dark:text-stone-400">{growthNote}</p>}
          </section>
        </div>
      </div>

      <CardDetailPopupModal
        isOpen={popupType !== null}
        onClose={() => setPopupType(null)}
        type={popupType}
        profile={activeProfile ?? fallbackProfile}
        unitSystem={unitSystem}
        data={{
          currentBabyWeeks: stop.kind === 'week' ? stop.num : Math.round(stop.startDay / 7),
          currentBabyMonth: stop.kind === 'month' ? stop.num : Math.round(stopMonths(stop)),
          gestationalWeeks: isFetal ? stop.num : undefined,
          fruitEmoji: fetalStage?.fruitEmoji,
          fruitName: fetalStage?.fruitComparison,
          fruitLength: fetalStage?.babyLength,
        }}
      />
    </div>
  );
};
