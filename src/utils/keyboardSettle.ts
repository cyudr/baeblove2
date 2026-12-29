/**
 * Puts the screen back in place after the phone's keyboard closes.
 *
 * To keep a text field visible, iPhone browsers push the whole page up behind the keyboard. The
 * page itself does not scroll in this app (utils/appScroll.ts), so when the browser forgets to
 * push it back, nothing else does: buttons are then drawn in one place and take taps in another
 * until something scrolls. Once no field is being typed in, move the page back to the top.
 */
import { getAppScroller } from './appScroll';

/** After the keyboard's closing animation, and well after the tap that closed it. */
const SETTLE_MS = 350;

const NO_KEYBOARD_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

/** True when this element brings up the keyboard (or a picker) while focused. */
export function usesKeyboard(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NO_KEYBOARD_TYPES.has((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable === true;
}

let installed = false;

export function installKeyboardSettle(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  let timer = 0;
  const settle = () => {
    // Without the app's frame (sign-in screen) the page may scroll by itself: leave it.
    if (!getAppScroller() || usesKeyboard(document.activeElement)) return;
    const view = window.visualViewport;
    // Zoomed in by the person: the offset is where they are looking.
    if (view && view.scale > 1.01) return;
    if (window.scrollY > 0 || (view?.offsetTop ?? 0) > 0) window.scrollTo(0, 0);
  };
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(settle, SETTLE_MS);
  };
  document.addEventListener('focusout', schedule);
  // The keyboard can also be closed with its own button, or finish closing late.
  window.visualViewport?.addEventListener('resize', schedule);
}
