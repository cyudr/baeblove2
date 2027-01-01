/**
 * Compact sub tab toggles (owner, Dec 2026: "the sub tab toggles take up too much viewing space").
 * One row, slim track and 2rem tabs, shared by every segmented sub tab switch (the sub tabs of a
 * main tab, the rhythm chart cards, Milk / Meal / Both) so they look and size the same everywhere.
 * A long row scrolls sideways instead of wrapping to a second row.
 */
export const SUB_TAB_TRACK =
  'flex gap-0.5 p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 overflow-x-auto scrollbar-none';

export const subTabButton = (active: boolean) =>
  `h-8 flex-1 min-w-fit px-1.5 rounded-[0.625rem] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
    active
      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
  }`;
