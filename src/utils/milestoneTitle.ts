import { CDC_MILESTONES, LEGACY_MILESTONES } from '../data/milestonesData';
import { SG_DEV_ITEM_BY_ID } from '../data/sgChildHealthBooklet';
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
  const sg = SG_DEV_ITEM_BY_ID.get(c.milestoneId);
  return sg ? `${sg.label} (Singapore checklist)` : undefined;
}
