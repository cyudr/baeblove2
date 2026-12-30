import type React from 'react';

/** Where the last press inside a pop-up began, until its click has been handled. */
let press: { target: EventTarget; keyboardOnly: boolean } | null = null;

const isTyping = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(checkbox|radio|range|button|file|color)$/.test(el.type))) &&
  el.value !== '';

/**
 * A tap beside a pop-up closes it (owner, Dec 30 2026). Spread on the `bae-overlay` backdrop:
 * `<div className="fixed inset-0 bae-overlay ..." {...backdropClose(onClose)}>`.
 *
 * Two presses do not close it, so typed text is not lost by accident:
 * - one that began inside the pop-up and ended beside it (selecting text with a mouse);
 * - on a touch screen, a tap while a filled-in field has the keyboard open: it puts the keyboard
 *   away, and the next tap closes.
 */
export function backdropClose(close: () => void): Pick<React.DOMAttributes<HTMLElement>, 'onPointerDown' | 'onClick'> {
  return {
    onPointerDown: (e) => {
      const active = document.activeElement;
      const keyboardOnly =
        e.target === e.currentTarget && e.pointerType === 'touch' && isTyping(active) && e.currentTarget.contains(active);
      if (keyboardOnly) (active as HTMLElement).blur();
      press = { target: e.target, keyboardOnly };
    },
    onClick: (e) => {
      const began = press;
      press = null;
      if (e.target !== e.currentTarget) return;
      if (began && (began.keyboardOnly || began.target !== e.currentTarget)) return;
      close();
    },
  };
}
