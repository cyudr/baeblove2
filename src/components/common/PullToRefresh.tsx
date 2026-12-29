import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { appScrollTop } from '../../utils/appScroll';

/**
 * Pull down at the very top of the page to reload the app (touch screens only).
 * Ignored while a pop-up is open or when the touch starts inside a scrolled area.
 */

const TRIGGER_PX = 80;
const MAX_PULL_PX = 120;
/** Finger travel is damped so the indicator moves slower than the finger. */
const DAMPING = 0.5;
/** Travel before the indicator shows, so the wobble of a tap does not draw over the page and lose the tap. */
const START_PX = 10;

function isPopupOpen(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).some(
    (el) => el.getClientRects().length > 0
  );
}

function startsInScrolledArea(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return false;
}

export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullRef = useRef(0);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;

    const setPullValue = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (
        e.touches.length !== 1 ||
        appScrollTop() > 0 ||
        isPopupOpen() ||
        startsInScrolledArea(e.target)
      ) {
        start = null;
        return;
      }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length > 1 || appScrollTop() > 0) {
        start = null;
        setPullValue(0);
        return;
      }
      const dy = e.touches[0].clientY - start.y;
      const dx = Math.abs(e.touches[0].clientX - start.x);
      if (dy <= 0 || dx > dy) {
        if (pullRef.current !== 0) setPullValue(0);
        if (dx > dy) start = null;
        return;
      }
      if (dy < START_PX && pullRef.current === 0) return;
      setPullValue(Math.min(MAX_PULL_PX, dy * DAMPING));
    };

    const handleTouchEnd = () => {
      if (!start) return;
      start = null;
      if (pullRef.current >= TRIGGER_PX) {
        setRefreshing(true);
        setPullValue(TRIGGER_PX * 0.6);
        window.location.reload();
        return;
      }
      setPullValue(0);
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  if (pull <= 0 && !refreshing) return null;

  const ready = refreshing || pull >= TRIGGER_PX;
  return (
    <div
      className="fixed left-1/2 top-2 z-[60] pointer-events-none"
      style={{ transform: `translate(-50%, ${pull}px)`, opacity: Math.min(1, pull / 30) }}
      aria-hidden="true"
    >
      <div
        className={`w-9 h-9 rounded-full shadow-lg border flex items-center justify-center bg-white dark:bg-stone-900 ${
          ready
            ? 'border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400'
            : 'border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400'
        }`}
      >
        <RefreshCw
          className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${(pull / TRIGGER_PX) * 270}deg)` }}
        />
      </div>
    </div>
  );
}
