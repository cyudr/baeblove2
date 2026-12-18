import { APP_CONFIG } from '../appConfig';

/** Splits a saved caregiver name such as "Mum & Dad" into its parts. */
export const splitCaregivers = (name: string | null | undefined): string[] =>
  (name ?? '')
    .split(APP_CONFIG.ui.caregiverJoiner.trim())
    .map((part) => part.trim())
    .filter(Boolean);

/** One caregiver filter value: a name, or OTHER_CAREGIVERS_FILTER for everyone under "Others". */
const matchesOne = (name: string | null | undefined, filter: string): boolean => {
  if (filter === OTHER_CAREGIVERS_FILTER) return isOtherCaregiver(name);
  const target = filter.trim().toLowerCase();
  if (!target) return true;
  if ((name ?? '').trim().toLowerCase() === target) return true;
  return splitCaregivers(name).some((part) => part.toLowerCase() === target);
};

/**
 * Caregiver filter match. The filter holds the caregivers picked (several allowed); an empty
 * filter shows everyone. A name matches when it is one of the picks or has one as a part, so the
 * "Mum" pick also shows entries logged by "Mum & Dad".
 */
export const matchesCaregiverFilter = (name: string | null | undefined, filter: readonly string[]): boolean =>
  filter.length === 0 || filter.some((f) => matchesOne(name, f));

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

/** Words for one filter value. */
const pickLabel = (value: string): string => (value === OTHER_CAREGIVERS_FILTER ? 'other caregivers' : value);

/** Words for the picked caregivers in sentences such as "Nothing logged by …": "Mum", "Mum or Dad". */
export const caregiverFilterLabel = (filter: readonly string[]): string => {
  const words = filter.map(pickLabel);
  if (words.length <= 1) return words[0] ?? 'everyone';
  return `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`;
};

/**
 * Turns one caregiver on or off in a multi-pick filter. Picking "Others" replaces single other
 * people (it already covers them); picking one other person drops "Others"; picking every other
 * person one by one becomes "Others".
 */
export const toggleCaregiverPick = (filter: readonly string[], value: string, others: readonly string[]): string[] => {
  if (filter.includes(value)) return filter.filter((v) => v !== value);
  // Turning one person off while "Others" is on: keep the rest of the others picked.
  if (others.includes(value) && filter.includes(OTHER_CAREGIVERS_FILTER)) {
    return [...filter.filter((v) => v !== OTHER_CAREGIVERS_FILTER), ...others.filter((o) => o !== value)];
  }
  if (value === OTHER_CAREGIVERS_FILTER) return [...filter.filter((v) => !others.includes(v)), value];
  const next = [...filter.filter((v) => v !== OTHER_CAREGIVERS_FILTER), value];
  if (others.length > 1 && others.every((o) => next.includes(o))) {
    return [...next.filter((v) => !others.includes(v)), OTHER_CAREGIVERS_FILTER];
  }
  return next;
};

/**
 * "Logged by ..." line for chart tips. One caregiver: "Logged by Mum". Several records by more
 * than one caregiver: "Logged by Mum (3), Dad (1)", most first. Null when nobody was saved.
 */
export const loggedByText = (names: ReadonlyArray<string | null | undefined>): string | null => {
  const counts = new Map<string, number>();
  for (const raw of names) {
    const name = (raw ?? '').trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 1) return `Logged by ${ranked[0][0]}`;
  return `Logged by ${ranked.map(([n, c]) => `${n} (${c})`).join(', ')}`;
};
