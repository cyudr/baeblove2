import { CDC_MILESTONES, LEGACY_MILESTONES } from '../data/milestonesData';
import { SKILLS } from '../lib/skills';
import type { CompletedMilestone } from '../types';

const CDC_TITLES = new Map([...CDC_MILESTONES, ...LEGACY_MILESTONES].map((m) => [m.id, m.title] as const));

/**
 * Display name of a ticked milestone: the family's own title, a CDC checklist item,
 * or a Singapore Child Health Booklet item (`sg-*` ids).
 */
export function milestoneTitle(c: Pick<CompletedMilestone, 'milestoneId' | 'customTitle'>): string | undefined {
  if (c.customTitle) return c.customTitle;
  const cdc = CDC_TITLES.get(c.milestoneId);
  if (cdc) return cdc;
  return SKILLS.find((s) => s.ids.includes(c.milestoneId))?.title;
}

/** The same by id alone, for a milestone that is no longer in the list. */
export const titleOfMilestone = (milestoneId: string): string | undefined => milestoneTitle({ milestoneId, customTitle: undefined });
