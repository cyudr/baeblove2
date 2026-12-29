import { CDC_MILESTONES, LEGACY_MILESTONES } from '../data/milestonesData';
import { SG_DEV_ITEM_BY_ID, type SgDevArea } from '../data/sgChildHealthBooklet';
import type { CompletedMilestone, MilestoneCategory } from '../types';

/**
 * One list of skills from the two checklists the app holds: the CDC's (most children by that age)
 * and the Singapore Child Health Booklet's (90% of children by that age). A skill that is in both
 * is one entry here, and a tick saved under either id counts for it.
 */
export interface Skill {
  /** Id a new tick is saved under: the CDC id when there is one, else the booklet's `sg-…`. */
  id: string;
  /** Every saved id that counts as this skill. */
  ids: string[];
  title: string;
  /** What to look for, in the booklet's words. */
  detail?: string;
  category: MilestoneCategory;
  /** The checklist ages, for example "9 in 10 by 2.5 months · most by 4 months". */
  ageText: string;
  /** Earliest checklist age in months: orders the list. */
  fromMonths: number;
  /** Latest checklist age in months: past it, an unseen skill is worth a mention at a checkup. */
  byMonths: number;
}

/** Booklet item -> CDC ids that describe the same skill (the first one keeps new ticks). */
const SAME_SKILL: Record<string, string[]> = {
  'sg-regardsFace': ['m2_soc_3'],
  'sg-smiles': ['m2_soc_2'],
  'sg-vocalises': ['m2_lang_1'],
  'sg-respondsBell': ['m2_lang_2'],
  'sg-equalMovement': ['m2_mov_3'],
  'sg-liftsHead': ['m2_mov_1'],
  'sg-headSteady': ['m4_mov_1'],
  'sg-laughs': ['m6_soc_3'],
  'sg-reachesObject': ['m6_cog_2', 'm4_cog_1'],
  'sg-chestUp': ['m6_mov_3'],
  'sg-rollsOver': ['m6_mov_1'],
  'sg-reactsStranger': ['m9_soc_1'],
  'sg-looksFallen': ['m9_cog_1'],
  'sg-passesCube': ['m9_mov_4'],
  'sg-bangsCubes': ['m9_cog_2'],
  'sg-sitsAlone': ['m9_mov_1'],
  'sg-pullsToStand': ['m9_mov_2'],
  'sg-wavesByeBye': ['m12_lang_1'],
  'sg-papaMama': ['m12_lang_2'],
  'sg-pincer': ['m12_mov_1'],
  'sg-tower2': ['m15_cog_2'],
  'sg-imitatesHousework': ['m18_cog_1'],
  'sg-walksWell': ['m18_mov_1'],
  'sg-scribbles': ['m18_mov_3'],
  'sg-drinksFromCup': ['m18_mov_2'],
  'sg-threeWords': ['m18_lang_1'],
  'sg-usesSpoon': ['m24_mov_4'],
  'sg-pointsBody': ['m24_lang_2'],
  'sg-combines2': ['m24_lang_1'],
  'sg-kicksBall': ['m24_mov_2'],
  'sg-removesGarment': ['m30_mov_2'],
  'sg-jumpsUp': ['m30_mov_3'],
  'sg-namesPictures': ['m30_lang_3'],
  'sg-putsOnClothing': ['m36_mov_4'],
  'sg-copiesCircle': ['m36_cog_1'],
  'sg-tricycle': ['m36_mov_1'],
  'sg-stairsAlternating': ['m36_mov_2'],
};

/** A harder step of the same skill: once it is seen, the easier one is no longer asked for. */
const LATER_STEP: Record<string, string> = {
  'sg-followsMidline': 'sg-followsPastMidline',
  'sg-followsPastMidline': 'sg-follows180',
  'sg-liftsHead': 'sg-head45',
  'sg-head45': 'sg-head90',
  'sg-head90': 'sg-chestUp',
  'sg-fingerThumb': 'sg-pincer',
  'sg-balance1': 'sg-balance2',
  'sg-balance2': 'sg-balance5',
};

/** Everyday words where the booklet's short name is a clinic term. */
const PLAIN_TITLE: Record<string, string> = {
  'sg-followsMidline': 'Follows an object to the middle',
  'sg-followsPastMidline': 'Follows an object past the middle',
  'sg-follows180': 'Follows an object from side to side',
  'sg-regardsRaisin': 'Focuses on a small object',
  'sg-excitesToy': 'Gets excited at a toy',
  'sg-handsTogether': 'Brings hands together',
};

const AREA_CATEGORY: Record<SgDevArea, MilestoneCategory> = {
  'Personal social': 'social',
  'Fine motor-adaptive': 'movement',
  Language: 'language',
  'Gross motor': 'movement',
};

const monthsText = (age: string) => `${age} ${age === '1' ? 'month' : 'months'}`;

function buildSkills(): Skill[] {
  const cdcById = new Map(CDC_MILESTONES.map((m) => [m.id, m]));
  const used = new Set<string>();
  const skills: Skill[] = [];
  SG_DEV_ITEM_BY_ID.forEach((item, sgId) => {
    const same = SAME_SKILL[sgId] ?? [];
    const cdc = cdcById.get(same[0] ?? '');
    if (cdc) used.add(cdc.id);
    // Some items print one age per step ("23 / 29 / 35.5") or a range ("43-44").
    const ages = (item.age90.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    if (cdc) ages.push(cdc.ageMonthBracket);
    skills.push({
      id: cdc?.id ?? sgId,
      ids: [sgId, ...same],
      title: cdc?.title ?? PLAIN_TITLE[sgId] ?? item.label,
      detail: item.detail,
      category: cdc?.category ?? AREA_CATEGORY[item.area],
      ageText: `9 in 10 by ${monthsText(item.age90)}${cdc ? ` · most by ${cdc.ageMonthBracket} months` : ''}`,
      fromMonths: Math.min(...ages),
      byMonths: Math.max(...ages),
    });
  });
  CDC_MILESTONES.filter((m) => !used.has(m.id)).forEach((m) => {
    skills.push({
      id: m.id,
      ids: [m.id],
      title: m.title,
      category: m.category,
      ageText: `most by ${m.ageMonthBracket} months`,
      fromMonths: m.ageMonthBracket,
      byMonths: m.ageMonthBracket,
    });
  });
  return skills.sort((a, b) => a.fromMonths - b.fromMonths || a.byMonths - b.byMonths);
}

/** Every skill, youngest age first. */
export const SKILLS: Skill[] = buildSkills();

/** Items of the older CDC list that no longer match a skill; only shown when they were ticked. */
const OLD_ITEMS: Skill[] = LEGACY_MILESTONES.filter((m) => !SKILLS.some((s) => s.ids.includes(m.id))).map((m) => ({
  id: m.id,
  ids: [m.id],
  title: m.title,
  category: m.category,
  ageText: 'from the older CDC list',
  fromMonths: m.ageMonthBracket,
  byMonths: m.ageMonthBracket,
}));

export interface SeenSkill {
  skill: Skill;
  /** The saved ticks: one, or two when both lists were ticked before they became one. */
  records: CompletedMilestone[];
}

export interface SkillGroups {
  /** Not seen yet and still within its age, nearest age first. */
  next: Skill[];
  /** Not ticked although the checklist age has passed, most recent age first. */
  late: Skill[];
  /** Seen, latest date first. */
  seen: SeenSkill[];
}

/** Splits the skills for a child of `ageMonths`. `ticks` are that child's saved milestones. */
export function groupSkills(ageMonths: number, ticks: CompletedMilestone[]): SkillGroups {
  const byId = new Map(ticks.map((t) => [t.milestoneId, t]));
  const ticked = (s: Skill) => s.ids.some((id) => byId.has(id));
  const passed = (sgId: string): boolean => {
    const later = LATER_STEP[sgId];
    if (!later) return false;
    return SKILLS.some((s) => s.ids.includes(later) && ticked(s)) || passed(later);
  };
  const seen = [...SKILLS, ...OLD_ITEMS].filter(ticked).map((skill) => ({
    skill,
    records: skill.ids.map((id) => byId.get(id)).filter((r): r is CompletedMilestone => Boolean(r)),
  }));
  seen.sort((a, b) => b.records[0].dateAchieved.localeCompare(a.records[0].dateAchieved));
  const unseen = SKILLS.filter((s) => !ticked(s) && !passed(s.ids[0]));
  return {
    next: unseen.filter((s) => s.byMonths >= ageMonths),
    late: unseen.filter((s) => s.byMonths < ageMonths).reverse(),
    seen,
  };
}
