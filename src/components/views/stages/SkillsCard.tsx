import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { CDC_MILESTONE_PAGE_URLS } from '../../../data/milestonesData';
import { SG_BOOKLET_SOURCE } from '../../../data/sgChildHealthBooklet';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';
import { photoKey, removePhoto, useProfilePhotos } from '../../../lib/photoClient';
import { groupSkills, type SeenSkill, type Skill } from '../../../lib/skills';
import type { MilestoneCategory } from '../../../types';
import { celebrate } from '../../../utils/celebrate';
import { nearestBracketMonths } from '../../../utils/stageTimeline';
import { EntryPhoto } from '../../common/EntryPhoto';
import { FoldCard } from '../../common/FoldCard';
import { MilestoneRecordEditor } from '../MilestoneRecordEditor';
import { SourceLinks } from '../StageGuidanceCard';
import { PlayIdeaCard } from './PlayIdeaCard';

interface SkillsCardProps {
  /** Age the list is for: the child's age, or the start of the stage picked on the timeline. */
  ageMonths: number;
  /** False when another stage than today's is shown: nothing is called late then. */
  isNow: boolean;
  /** Short list for the stage page: the next few skills and a way to the full list. */
  onSeeAll?: () => void;
  onAddOwn?: () => void;
  defaultOpen?: boolean;
}

const CATEGORY_LABEL: Record<MilestoneCategory, string> = {
  movement: 'Movement',
  language: 'Language',
  cognitive: 'Thinking',
  social: 'Social',
};
const CATEGORY_CHIPS: Array<'all' | MilestoneCategory> = ['all', 'movement', 'language', 'cognitive', 'social'];

const NEXT_SHOWN = 5;
/** How many more each tap on Show more adds. */
const NEXT_STEP = 10;
const LATE_SHOWN = 3;

const moreButton =
  'w-full min-h-11 text-xs font-bold text-emerald-700 dark:text-emerald-400 text-left cursor-pointer';
const headingClass = 'text-[0.6875rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400';

/**
 * Skills to look for, from the CDC and Singapore checklists in one list. Unseen skills come first;
 * + saves a skill with today's date, and tapping a seen one changes its date, note or photo.
 */
export const SkillsCard: React.FC<SkillsCardProps> = ({ ageMonths, isNow, onSeeAll, onAddOwn, defaultOpen }) => {
  const { activeProfile, activeCompletedMilestones, toggleMilestone, removeCompletedMilestone } = useApp();
  const photos = useProfilePhotos(activeProfile?.id);
  const [category, setCategory] = useState<'all' | MilestoneCategory>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [nextCount, setNextCount] = useState(NEXT_SHOWN);
  const [showAllLate, setShowAllLate] = useState(false);
  const [showSeen, setShowSeen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Skills ticked while this card is on screen, latest first: kept on top so the date is one tap away. */
  const [justSeen, setJustSeen] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const groups = useMemo(() => groupSkills(ageMonths, activeCompletedMilestones), [ageMonths, activeCompletedMilestones]);
  const inCategory = (s: Skill) => category === 'all' || s.category === category;
  const next = groups.next.filter(inCategory);
  const late = groups.late.filter(inCategory);
  const seen = groups.seen.filter((s) => inCategory(s.skill));
  const fresh = justSeen.map((id) => groups.seen.find((s) => s.skill.id === id)).filter((s): s is SeenSkill => Boolean(s));
  const older = seen.filter((s) => !justSeen.includes(s.skill.id));
  const full = !onSeeAll;
  const nextShown = next.slice(0, full ? nextCount : NEXT_SHOWN);
  const lateShown = full && showAllLate ? late : late.slice(0, LATE_SHOWN);
  const name = activeProfile?.name || 'your child';
  const bracket = nearestBracketMonths(ageMonths);

  const save = async (skill: Skill) => {
    if (!activeProfile || busyId) return;
    setBusyId(skill.id);
    setSaveError(null);
    const result = await toggleMilestone(skill.id);
    setBusyId(null);
    if (result.error) {
      setSaveError(result.error);
      return;
    }
    celebrate({ particleCount: 45, spread: 55, origin: { y: 0.7 } });
    setJustSeen((prev) => [skill.id, ...prev.filter((id) => id !== skill.id)]);
  };

  const remove = ({ skill, records }: SeenSkill) =>
    withDeleteConfirm(`"${skill.title}" as seen`, () => {
      void (async () => {
        setSaveError(null);
        for (const r of records) {
          const result = await removeCompletedMilestone(r.milestoneId);
          if (result.error) {
            setSaveError(result.error);
            return;
          }
          const key = `m-${r.milestoneId}`;
          if (activeProfile && photos.urls[photoKey(key)]) void removePhoto(activeProfile.id, key);
        }
        setOpenId(null);
      })();
    });

  const unseenRow = (skill: Skill) => (
    <li key={skill.id} className="flex items-start gap-1 py-1">
      <div className="flex-1 min-w-0 py-1.5">
        <span className="block text-sm leading-snug font-semibold text-stone-900 dark:text-white">{skill.title}</span>
        {skill.detail && (
          <span className="block text-xs leading-relaxed text-stone-600 dark:text-stone-300">{skill.detail}</span>
        )}
        <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
          {CATEGORY_LABEL[skill.category]} · {skill.ageText}
        </span>
      </div>
      <button
        type="button"
        onClick={() => void save(skill)}
        disabled={!activeProfile || busyId !== null}
        aria-label={`Seen: ${skill.title}`}
        className="w-11 h-11 shrink-0 flex items-center justify-center cursor-pointer disabled:opacity-50"
      >
        <span className="w-8 h-8 rounded-full flex items-center justify-center bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
          <Plus className="w-4 h-4 stroke-[2.5]" />
        </span>
      </button>
    </li>
  );

  const seenRow = (item: SeenSkill) => {
    const { skill, records } = item;
    const record = records[0];
    const isOpen = openId === skill.id;
    return (
      <li key={skill.id} className="py-1">
        <button
          type="button"
          onClick={() => setOpenId(isOpen ? null : skill.id)}
          aria-expanded={isOpen}
          className="w-full min-h-11 py-1.5 flex items-center gap-3 text-left cursor-pointer"
        >
          <span className="w-6 h-6 shrink-0 rounded-full bg-emerald-600 text-white flex items-center justify-center">
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm leading-snug text-stone-900 dark:text-white">{skill.title}</span>
            <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Seen {record.dateAchieved.slice(0, 10)}
              {record.loggedBy ? ` · ${record.loggedBy}` : ''} · tap to change
            </span>
            {record.notes && !isOpen && (
              <span className="block text-xs text-stone-600 dark:text-stone-300 break-words">{record.notes}</span>
            )}
          </span>
          <ChevronDown className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="pb-2 space-y-2">
            <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
              {skill.detail ? `${skill.detail} ` : ''}
              <span className="text-stone-500 dark:text-stone-400">({skill.ageText})</span>
            </p>
            <MilestoneRecordEditor record={record} />
            {activeProfile && (
              <EntryPhoto profileId={activeProfile.id} entryKey={`m-${record.milestoneId}`} label={skill.title} />
            )}
            <button
              type="button"
              onClick={() => remove(item)}
              className="min-h-9 text-xs font-semibold text-rose-700 dark:text-rose-400 cursor-pointer"
            >
              Not seen yet: remove
            </button>
          </div>
        )}
      </li>
    );
  };

  const list = 'divide-y divide-stone-100 dark:divide-stone-800';
  const summary = groups.next[0]
    ? `Next: ${groups.next[0].title}`
    : groups.late.length > 0
      ? `${groups.late.length} not ticked yet`
      : 'Every skill on the list is seen';

  return (
    <FoldCard
      title="Skills to look for"
      summary={summary}
      defaultOpen={defaultOpen}
      action={
        onSeeAll ? (
          <button
            type="button"
            onClick={onSeeAll}
            className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            See all
          </button>
        ) : (
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
            <span className="font-mono font-bold">{groups.seen.length}</span> seen
          </span>
        )
      }
    >
      {full && (
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`h-9 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                category === c
                  ? 'bg-stone-900 dark:bg-stone-100 border-stone-900 dark:border-stone-100 text-white dark:text-stone-900'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
              }`}
            >
              {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      {saveError && (
        <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
          Not saved to the database: {saveError}
        </p>
      )}

      {fresh.length > 0 && <ul className={list}>{fresh.map(seenRow)}</ul>}

      {nextShown.length > 0 ? (
        <ul className={list}>{nextShown.map(unseenRow)}</ul>
      ) : (
        <p className="text-sm text-stone-600 dark:text-stone-300">No more skills on the list from this age.</p>
      )}
      {full && next.length > nextCount && (
        <button type="button" onClick={() => setNextCount((n) => n + NEXT_STEP)} className={moreButton}>
          Show more
        </button>
      )}

      {isNow && lateShown.length > 0 && (
        <div className="space-y-1 pt-1">
          <h4 className={headingClass}>Not ticked, usual age has passed</h4>
          <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
            Tap + if you have seen it. If {name} does not do it yet, it is worth mentioning at the next checkup.
          </p>
          <ul className={list}>{lateShown.map(unseenRow)}</ul>
          {late.length > LATE_SHOWN &&
            (full ? (
              <button type="button" onClick={() => setShowAllLate((v) => !v)} className={moreButton}>
                {showAllLate ? 'Show fewer' : `Show all ${late.length}`}
              </button>
            ) : (
              <p className="text-xs text-stone-500 dark:text-stone-400">{late.length - LATE_SHOWN} more under See all.</p>
            ))}
        </div>
      )}

      {isNow && !full && <PlayIdeaCard groups={groups} />}

      {full && older.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowSeen((v) => !v)}
            aria-expanded={showSeen}
            className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className={headingClass}>Seen ({older.length})</span>
            <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${showSeen ? 'rotate-180' : ''}`} />
          </button>
          {showSeen && <ul className={list}>{older.map(seenRow)}</ul>}
        </div>
      )}

      {onAddOwn && (
        <button
          type="button"
          onClick={onAddOwn}
          disabled={!activeProfile}
          className="w-full h-11 rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/50 text-sm font-bold text-stone-700 dark:text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Add your own milestone
        </button>
      )}
      <p className="text-[0.6875rem] leading-relaxed text-stone-500 dark:text-stone-400">
        "9 in 10" is the age by which 90% of Singapore children do it (Child Health Booklet). "Most" is 75% or more (CDC).
      </p>
      <SourceLinks
        links={[
          { label: `HPB: ${SG_BOOKLET_SOURCE.title}`, url: SG_BOOKLET_SOURCE.url },
          ...(CDC_MILESTONE_PAGE_URLS[bracket]
            ? [{ label: `CDC: ${bracket} month milestones`, url: CDC_MILESTONE_PAGE_URLS[bracket] }]
            : []),
        ]}
      />
    </FoldCard>
  );
};
