import { useEffect, useRef } from 'react';

/**
 * Android-style "swipe right to go back" for touch screens.
 *
 * A quick horizontal swipe to the right:
 * 1. closes the topmost open pop-up (any `fixed inset-0` overlay), or
 * 2. if no pop-up is open, calls `onBack` (App steps back through tab history).
 *
 * Swipes that start inside horizontally scrollable areas, charts (svg/canvas),
 * sliders, the text field being typed in, or anything marked `data-no-swipe-back` are ignored so
 * chart pan/zoom, date scrollers and carousels keep working.
 */

const MIN_DISTANCE_PX = 70;
const MAX_DURATION_MS = 700;
/** Horizontal travel must be at least this many times the vertical travel. */
const MIN_HORIZONTAL_RATIO = 2;
const CLOSE_CHECK_DELAY_MS = 60;
/** Finger travel before the back arrow starts to show. */
const SHOW_AFTER_PX = 12;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Android-style back arrow (owner, Dec 19 2026): a round bubble with a back chevron slides in from
 * the left edge at the finger's height while swiping right, and turns solid once letting go would
 * go back. Plain DOM, so it costs no React renders while the finger moves.
 */
function createBackIndicator() {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.className = 'bae-back-arrow';
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
  document.body.appendChild(el);
  let y = 0;
  return {
    /** progress 0..1 toward the go-back distance. */
    update(progress: number, fingerY: number) {
      y = fingerY;
      const p = Math.min(1, Math.max(0, progress));
      const eased = 1 - (1 - p) * (1 - p);
      el.style.top = `${y}px`;
      // From hidden past the edge to a little in from it, then a small push past the line.
      el.style.transform = `translate(${-100 + eased * 135}%, -50%) scale(${p >= 1 ? 1.08 : 0.85 + 0.15 * eased})`;
      el.style.opacity = String(Math.min(1, p * 1.6));
      el.classList.toggle('bae-back-arrow--ready', p >= 1);
    },
    /** Slide back out; `went` = the back step happened, so it fades as it leaves. */
    release(went: boolean) {
      el.classList.add('bae-back-arrow--release');
      el.style.transform = went ? 'translate(60%, -50%) scale(1.08)' : 'translate(-100%, -50%) scale(0.85)';
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 260);
    },
  };
}

/** The new screen eases in from the left, like Android's back transition. */
function playBackTransition() {
  if (prefersReducedMotion()) return;
  const main = document.querySelector('main');
  if (!(main instanceof HTMLElement)) return;
  main.classList.remove('bae-back-in');
  // Restart the animation if two backs come quickly.
  void main.offsetWidth;
  main.classList.add('bae-back-in');
  window.setTimeout(() => main.classList.remove('bae-back-in'), 320);
}

function startsInIgnoredArea(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      '[data-no-swipe-back], svg:not(.lucide), canvas, input[type="range"], .recharts-wrapper'
    )
  ) {
    return true;
  }
  // A text field being typed in: let the finger move the cursor instead.
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active.contains(target) &&
    (active.matches('input, textarea, select') || active.isContentEditable)
  ) {
    return true;
  }
  // Any ancestor that scrolls horizontally (date strips, carousels, wide tables).
  let el: Element | null = target;
  while (el && el !== document.body) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const overflowX = window.getComputedStyle(el).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

function isVisible(el: HTMLElement): boolean {
  if (el.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none' && style.pointerEvents !== 'none';
}

/** The pop-up overlay on top: highest z-index, later in the DOM wins ties. */
function findTopOverlay(): HTMLElement | null {
  const overlays = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).filter(isVisible);
  let top: HTMLElement | null = null;
  let topZ = -Infinity;
  for (const el of overlays) {
    const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
    const zValue = Number.isNaN(z) ? 0 : z;
    if (zValue >= topZ) {
      top = el;
      topZ = zValue;
    }
  }
  return top;
}

/**
 * Pop-ups in this app close in different ways, so try the gentle options first and
 * stop as soon as the overlay is gone: Escape key, backdrop tap, a button labelled
 * "close", then the first X button (the header close button).
 */
function closeOverlay(overlay: HTMLElement) {
  const attempts: Array<() => void> = [
    () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    },
    () => {
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    },
    () => {
      const labelled = Array.from(overlay.querySelectorAll<HTMLElement>('button[aria-label], button[title]')).find(
        (b) => /close|dismiss|cancel/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('title') ?? ''}`)
      );
      labelled?.click();
    },
    () => {
      const xButton = overlay.querySelector('svg.lucide-x')?.closest('button');
      if (xButton instanceof HTMLElement) xButton.click();
    },
  ];

  const run = (index: number) => {
    if (index >= attempts.length || !overlay.isConnected || !isVisible(overlay)) return;
    attempts[index]();
    window.setTimeout(() => run(index + 1), CLOSE_CHECK_DELAY_MS);
  };
  run(0);
}

export function useSwipeBack(onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    let start: { x: number; y: number; t: number } | null = null;
    let arrow: ReturnType<typeof createBackIndicator> | null = null;
    const dropArrow = (went = false) => {
      arrow?.release(went);
      arrow = null;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || startsInIgnoredArea(e.target)) {
        start = null;
        return;
      }
      const touch = e.touches[0];
      start = { x: touch.clientX, y: touch.clientY, t: Date.now() };
    };

    const handleTouchMove = (e: TouchEvent) => {
      // A second finger means pinch-zoom, not a back swipe.
      if (e.touches.length > 1) {
        start = null;
        dropArrow();
        return;
      }
      if (!start || prefersReducedMotion()) return;
      const touch = e.touches[0];
      const dx = touch.clientX - start.x;
      const dy = Math.abs(touch.clientY - start.y);
      const sideways = dx > SHOW_AFTER_PX && dx >= dy * MIN_HORIZONTAL_RATIO;
      if (!arrow && !sideways) return;
      if (!arrow) arrow = createBackIndicator();
      // Shrinks back if the finger turns around or the swipe drifts vertical.
      arrow.update(sideways ? dx / MIN_DISTANCE_PX : 0, touch.clientY);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!start || e.changedTouches.length === 0) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = Math.abs(touch.clientY - start.y);
      const elapsed = Date.now() - start.t;
      start = null;

      if (
        dx < MIN_DISTANCE_PX ||
        dx < dy * MIN_HORIZONTAL_RATIO ||
        elapsed > MAX_DURATION_MS ||
        // Don't hijack a drag that was selecting text.
        window.getSelection()?.toString()
      ) {
        dropArrow();
        return;
      }
      dropArrow(true);

      const overlay = findTopOverlay();
      if (overlay) {
        closeOverlay(overlay);
      } else {
        onBackRef.current();
        playBackTransition();
      }
    };

    const handleTouchCancel = () => {
      start = null;
      dropArrow();
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchCancel);
      dropArrow();
    };
  }, []);
}
