/** Styles shared by the sleep card, its place chips and its "Moved" panel. */

export const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-indigo-500';

export function chipClass(active: boolean) {
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-indigo-700 border-indigo-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}
