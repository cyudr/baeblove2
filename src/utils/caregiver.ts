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
  if (filter === OTHER_CAREGIVERS_FILTER) return isOtherCaregiver(name);
  const target = filter.trim().toLowerCase();
  if (!target) return true;
  if ((name ?? '').trim().toLowerCase() === target) return true;
  return splitCaregivers(name).some((part) => part.toLowerCase() === target);
};

/** Filter value for "Others": everyone who is not one of the main caregivers. */
export const OTHER_CAREGIVERS_FILTER = '__others__';

/**
 * The caregivers the filter always shows on its first level, in order: the presets
 * (Mum, Dad) and the presets together (Mum & Dad). Everyone else sits under "Others".
 */
export const mainCaregiverNames = (): string[] => {
  const presets = APP_CONFIG.ui.caregiverPresets;
  return presets.length > 1 ? [...presets, presets.join(APP_CONFIG.ui.caregiverJoiner)] : [...presets];
};

/** True for a logged name that is not one of the main caregivers (blank names are not "others"). */
export const isOtherCaregiver = (name: string | null | undefined): boolean => {
  const n = (name ?? '').trim().toLowerCase();
  if (!n) return false;
  return !mainCaregiverNames().some((m) => m.toLowerCase() === n);
};

/** Splits the names a records card offers into the main caregivers (in preset order) and the others (A to Z). */
export const groupCaregivers = (names: string[]): { main: string[]; others: string[] } => {
  const lower = names.map((n) => n.trim().toLowerCase());
  const main = mainCaregiverNames().filter((m) => lower.includes(m.toLowerCase()));
  const others = names
    .map((n) => n.trim())
    .filter((n, i, all) => n && isOtherCaregiver(n) && all.indexOf(n) === i)
    .sort((a, b) => a.localeCompare(b));
  return { main, others };
};

/** Words for a filter value in sentences such as "Nothing logged by …". */
export const caregiverFilterLabel = (filter: string): string =>
  filter === OTHER_CAREGIVERS_FILTER ? 'other caregivers' : filter;
