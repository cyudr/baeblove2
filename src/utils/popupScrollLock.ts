/**
 * Keeps the page behind a pop-up still.
 *
 * CSS already sets `overflow: hidden` on <html> and <body> while a `.bae-overlay` is open, but
 * some phone browsers (iPhone Safari and installed web apps above all) still let a finger drag
 * move the page when the drag starts on the dimmed backdrop, or on a pop-up whose content does
 * not need to scroll. This stops those drags: while a pop-up is open, a one-finger drag or a
 * wheel turn only goes through when something inside the pop-up can scroll that way.
 */

const OVERLAY = '.bae-overlay';

function canScroll(el: HTMLElement, axis: 'x' | 'y', delta: number): boolean {
  const style = window.getComputedStyle(el);
  const overflow = axis === 'y' ? style.overflowY : style.overflowX;
  if (overflow !== 'auto' && overflow !== 'scroll') return false;
  const size = axis === 'y' ? el.clientHeight : el.clientWidth;
  const full = axis === 'y' ? el.scrollHeight : el.scrollWidth;
  if (full <= size + 1) return false;
  if (delta === 0) return true;
  const pos = axis === 'y' ? el.scrollTop : el.scrollLeft;
  // delta > 0 means the content should move towards its end.
  return delta > 0 ? pos + size < full - 1 : pos > 0;
}

/** True when an element between `target` and its pop-up can take this scroll. */
function popupCanTakeScroll(target: EventTarget | null, overlay: Element, axis: 'x' | 'y', delta: number): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && overlay.contains(el)) {
    if (canScroll(el, axis, delta)) return true;
    if (el === overlay) break;
    el = el.parentElement;
  }
  return false;
}

/** Sliders and text selection handles need their own drags. */
function isDragControl(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === 'range';
}

let installed = false;

export function installPopupScrollLock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  let startX = 0;
  let startY = 0;

  /** The top-most open pop-up, or null. */
  const openOverlay = (): Element | null => {
    const all = document.querySelectorAll(OVERLAY);
    return all.length > 0 ? all[all.length - 1] : null;
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      const overlay = openOverlay();
      if (!overlay || isDragControl(e.target)) return;
      const dx = startX - e.touches[0].clientX;
      const dy = startY - e.touches[0].clientY;
      const axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
      const inside = overlay.contains(e.target as Node);
      if (inside && popupCanTakeScroll(e.target, overlay, axis, axis === 'y' ? dy : dx)) return;
      e.preventDefault();
    },
    { passive: false }
  );

  document.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || !e.cancelable) return; // pinch zoom on trackpads
      const overlay = openOverlay();
      if (!overlay) return;
      const axis = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? 'y' : 'x';
      const inside = overlay.contains(e.target as Node);
      if (inside && popupCanTakeScroll(e.target, overlay, axis, axis === 'y' ? e.deltaY : e.deltaX)) return;
      e.preventDefault();
    },
    { passive: false }
  );
}
