import { APP_CONFIG } from '../appConfig';

/** Splits a saved caregiver name such as "Mum & Dad" into its parts. */
export const splitCaregivers = (name: string | null | undefined): string[] =>
  (name ?? '')
    .split(APP_CONFIG.ui.caregiverJoiner.trim())
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * Caregiver filter match: the exact name, or one of its parts, so the
 * "Mum" filter also shows entries logged by "Mum & Dad".
 */
export const matchesCaregiverFilter = (name: string | null | undefined, filter: string): boolean => {
  const target = filter.trim().toLowerCase();
  if (!target) return true;
  if ((name ?? '').trim().toLowerCase() === target) return true;
  return splitCaregivers(name).some((part) => part.toLowerCase() === target);
};
