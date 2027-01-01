import { useEffect, useState } from 'react';

/**
 * True while an element matching `selector` is on screen (pop-ups left out). Used by the buttons
 * that float over every tab, to step aside where the page itself already offers the same thing.
 */
export function useOnScreen(selector: string): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const vh = window.innerHeight;
      const visible = Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => {
        if (el.closest('.bae-overlay')) return false;
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.bottom > 0 && r.top < vh;
      });
      setOnScreen(visible);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    check();
    // Capture: the app scrolls inside its own area, and scroll events do not bubble up to the window.
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    // Tab switches and folds change the page without scrolling: check soon after any tap,
    // and every so often for anything else.
    const onTap = () => window.setTimeout(schedule, 120);
    document.addEventListener('click', onTap, true);
    const id = window.setInterval(check, 800);
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      document.removeEventListener('click', onTap, true);
      window.clearInterval(id);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [selector]);
  return onScreen;
}
