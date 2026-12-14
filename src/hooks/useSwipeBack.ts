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
      if (e.touches.length > 1) start = null;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!start || e.changedTouches.length === 0) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = Math.abs(touch.clientY - start.y);
      const elapsed = Date.now() - start.t;
      start = null;

      if (dx < MIN_DISTANCE_PX || dx < dy * MIN_HORIZONTAL_RATIO || elapsed > MAX_DURATION_MS) return;
      // Don't hijack a drag that was selecting text.
      if (window.getSelection()?.toString()) return;

      const overlay = findTopOverlay();
      if (overlay) {
        closeOverlay(overlay);
      } else {
        onBackRef.current();
      }
    };

    const handleTouchCancel = () => {
      start = null;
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
    };
  }, []);
}
