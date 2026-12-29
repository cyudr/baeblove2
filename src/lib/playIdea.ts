import { PLAY_IDEAS, type PlayIdea } from '../data/playIdeas';
import type { Skill, SkillGroups } from './skills';

/** How many of the nearest skills the idea of the day is taken from, one per day in turn. */
const FROM_NEXT = 3;

/** One play idea for `dayNumber`, for a skill not seen yet (the nearest ones first, else a late one). */
export function playIdeaFor(groups: Pick<SkillGroups, 'next' | 'late'>, dayNumber: number): { skill: Skill; idea: PlayIdea } | null {
  const withIdea = (list: Skill[]) => list.filter((s) => PLAY_IDEAS[s.id]);
  const next = withIdea(groups.next);
  const pool = (next.length > 0 ? next : withIdea(groups.late)).slice(0, FROM_NEXT);
  if (pool.length === 0) return null;
  const skill = pool[((dayNumber % pool.length) + pool.length) % pool.length];
  return { skill, idea: PLAY_IDEAS[skill.id] };
}
