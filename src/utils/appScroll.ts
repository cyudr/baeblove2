/**
 * The app's one scrolling area. The page itself does not scroll: the top bar stays in
 * place and everything under it scrolls inside the element with this id (see App.tsx),
 * so nothing can pass over or under the bar. Use these helpers instead of
 * `window.scrollTo` / `window.scrollY`, which no longer move or measure anything.
 */
export const APP_SCROLL_ID = 'bae-scroll';

export function getAppScroller(): HTMLElement | null {
  return typeof document === 'undefined' ? null : document.getElementById(APP_SCROLL_ID);
}

/** How far the app is scrolled down, in px (0 at the top). */
export function appScrollTop(): number {
  return getAppScroller()?.scrollTop ?? (typeof window === 'undefined' ? 0 : window.scrollY);
}

/** Scroll the app back to the top. Falls back to the window on screens without the app frame. */
export function scrollAppToTop(options: { behavior?: ScrollBehavior } = {}): void {
  const scroller = getAppScroller();
  if (scroller) scroller.scrollTo({ top: 0, behavior: options.behavior });
  else if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: options.behavior });
}
