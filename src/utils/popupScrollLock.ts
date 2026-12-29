/**
 * Keeps the page behind a pop-up still.
 *
 * CSS already sets `overflow: hidden` on <html> and <body> while a `.bae-overlay` is open, but
 * some phone browsers (iPhone Safari and installed web apps above all) still let a finger drag
 * move the page when the drag starts on the dimmed backdrop, or on a pop-up whose content does
 * not need to scroll. This stops those drags: while a pop-up is open, a one-finger drag or a
 * wheel turn only goes through when something inside the pop-up can scroll that way.
 *
 * A tap is never perfectly still. iPhone browsers report even a 1 px wobble as a drag, and
 * stopping that drag also cancels the tap, so the button under the finger does nothing. Moves
 * under TAP_SLOP_PX are therefore left alone; the browser starts scrolling only after about 10 px.
 */

const OVERLAY = '.bae-overlay';
/** Finger travel that still counts as a tap. Below the ~10 px where a phone starts to scroll. */
export const TAP_SLOP_PX = 8;

/** True once the finger has moved far enough to be a drag rather than a tap. */
export function isDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > TAP_SLOP_PX;
}

function canScroll(el: Element, axis: 'x' | 'y', delta: number): boolean {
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
  // Element, not HTMLElement: a finger often lands on a button's icon, which is an SVG.
  let el = target instanceof Element ? target : null;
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
      if (!isDrag(dx, dy)) return;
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
