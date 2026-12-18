import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';

/**
 * Rhythms trend charts as one continuous strip of days (owner, Dec 18 2026).
 *
 * Every day sits side by side in a sideways scroller, `colW` px each, so the 7D / 14D / 30D pills
 * set how many days fit in view. The day at the right edge of the view is the Rhythms card's
 * chosen day (`end`): scrolling moves it (`setEnd`), and choosing a day elsewhere (date selector,
 * Today) brings it to the right edge. Jumps further than `smoothJumpMax` columns move at once.
 *
 * Spread `handlers` on the scroller and put `ref` on it; its children are not read, only its
 * width and scroll position, so any layout of `keys.length * colW` px works.
 */
export function useTrendStrip({
  keys,
  colW,
  end,
  setEnd,
  smoothJumpMax,
  enabled = true,
  ref: outerRef,
}: {
  /** Column keys (YYYY-MM-DD), oldest first. */
  keys: string[];
  colW: number;
  end: string;
  setEnd: (key: string) => void;
  smoothJumpMax: number;
  enabled?: boolean;
  /** The scroller, when the chart already holds a ref to it. */
  ref?: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const ownRef = useRef<HTMLDivElement | null>(null);
  const ref = outerRef ?? ownRef;
  const live = useRef({ keys, colW, end, setEnd, smoothJumpMax });
  live.current = { keys, colW, end, setEnd, smoothJumpMax };
  // Day at the right edge as the strip last showed it, and the day a glide is heading to.
  const shownEnd = useRef(end);
  const target = useRef<string | null>(null);
  // A drag with the mouse is not a tap.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  const indexOf = (key: string) => {
    const k = live.current.keys;
    if (k.length === 0) return -1;
    const i = k.indexOf(key);
    if (i >= 0) return i;
    return key > k[k.length - 1] ? k.length - 1 : 0;
  };
  const rightEdgeIndex = (strip: HTMLDivElement) => {
    const { keys: k, colW: w } = live.current;
    const i = Math.round((strip.scrollLeft + strip.clientWidth) / Math.max(1, w)) - 1;
    return Math.min(k.length - 1, Math.max(0, i));
  };
  const align = (key: string, smooth: boolean) => {
    const strip = ref.current;
    const idx = indexOf(key);
    if (!strip || idx < 0 || strip.clientWidth === 0) return;
    const left = Math.max(0, (idx + 1) * live.current.colW - strip.clientWidth);
    const far = Math.abs(idx - indexOf(shownEnd.current)) > live.current.smoothJumpMax;
    if (smooth && !far && typeof strip.scrollTo === 'function') {
      target.current = live.current.keys[idx];
      strip.scrollTo({ left, behavior: 'smooth' });
    } else {
      target.current = null;
      strip.scrollLeft = left;
      shownEnd.current = live.current.keys[idx];
    }
  };

  // The chosen day changed elsewhere: bring it to the right edge.
  useLayoutEffect(() => {
    if (enabled && end !== shownEnd.current) align(end, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end, enabled]);
  // Keep the same day at the right edge when older days are added or the columns change width.
  useLayoutEffect(() => {
    if (enabled) align(shownEnd.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys[0], keys.length, colW, enabled]);
  // A strip drawn while hidden has no width yet: line it up once it shows or resizes.
  useEffect(() => {
    const strip = ref.current;
    if (!enabled || !strip || typeof ResizeObserver === 'undefined') return;
    let width = strip.clientWidth;
    const ro = new ResizeObserver(() => {
      if (strip.clientWidth !== width) {
        width = strip.clientWidth;
        if (width > 0) align(shownEnd.current, false);
      }
    });
    ro.observe(strip);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const frame = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    []
  );
  const onScroll = () => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const strip = ref.current;
      if (!strip || strip.clientWidth === 0) return;
      const key = live.current.keys[rightEdgeIndex(strip)];
      if (!key) return;
      shownEnd.current = key;
      if (target.current) {
        if (key === target.current) target.current = null;
        return;
      }
      if (key !== live.current.end) live.current.setEnd(key);
    });
  };
  const stopGlide = () => {
    target.current = null;
  };
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    target.current = null;
    dragged.current = false;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !ref.current) return;
    drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const strip = ref.current;
    if (!d || !strip) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    if (!d.moved) strip.setPointerCapture(e.pointerId);
    d.moved = true;
    dragged.current = true;
    strip.scrollLeft = d.left - dx;
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return {
    ref,
    /** True right after a mouse drag, so the click that ends it can be ignored. */
    dragged,
    handlers: enabled
      ? { onScroll, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onWheel: stopGlide, onTouchStart: stopGlide }
      : {},
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Every day from `first` to `last` (YYYY-MM-DD), at most `max` days (the latest kept). */
export function stripDays(first: string, last: string, max: number): string[] {
  const out: string[] = [];
  const d = new Date(`${last}T12:00`);
  const stop = first > last ? last : first;
  while (out.length < max) {
    const key = ymd(d);
    if (key < stop) break;
    out.push(key);
    d.setDate(d.getDate() - 1);
  }
  return out.reverse();
}

/**
 * Width of `ref`'s element, followed with a ResizeObserver that moves to a new element when the
 * chart swaps it (for example Daily to Weekly and back). 0 until measured.
 */
export function useLiveWidth(ref: React.MutableRefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  const observed = useRef<{ el: HTMLElement; ro: ResizeObserver | null } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (observed.current?.el === el) return;
    observed.current?.ro?.disconnect();
    observed.current = null;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth((prev) => (Math.abs(prev - w) >= 1 ? w : prev));
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    observed.current = { el, ro };
  });
  useEffect(() => () => observed.current?.ro?.disconnect(), []);
  return width;
}

/**
 * Sideways zoom on a Rhythms strip (owner, Dec 18 2026): two-finger pinch on a phone, or a
 * trackpad pinch / Ctrl + wheel on a laptop, calls `onScale` with the factor since the last call
 * (above 1 = zoom in). Only the horizontal finger distance counts, and the page itself does not
 * zoom while the fingers are on the chart. One-finger scrolling stays native.
 */
export function usePinchZoom(
  ref: React.MutableRefObject<HTMLElement | null>,
  onScale: (factor: number) => void,
  enabled = true
): void {
  const onScaleRef = useRef(onScale);
  onScaleRef.current = onScale;
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useLayoutEffect(() => {
    const el = enabled ? ref.current : null;
    if (attached.current?.el === el) return;
    attached.current?.off();
    attached.current = null;
    if (!el) return;
    let lastDist = 0;
    let pending = 1;
    let frame: number | null = null;
    const flush = () => {
      frame = null;
      const f = pending;
      pending = 1;
      if (Math.abs(f - 1) > 0.001) onScaleRef.current(f);
    };
    const push = (f: number) => {
      pending *= f;
      if (frame === null) frame = requestAnimationFrame(flush);
    };
    const spread = (t: TouchList) => Math.max(24, Math.abs(t[0].clientX - t[1].clientX));
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) lastDist = spread(e.touches);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const d = spread(e.touches);
      if (lastDist > 0) push(d / lastDist);
      lastDist = d;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) lastDist = 0;
    };
    const onWheel = (e: WheelEvent) => {
      // Trackpad pinch arrives as a wheel event with ctrlKey.
      if (!e.ctrlKey) return;
      e.preventDefault();
      push(Math.exp(-e.deltaY * 0.01));
    };
    // Safari's own pinch gesture would zoom the whole page.
    const stopGesture = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', stopGesture);
    el.addEventListener('gesturechange', stopGesture);
    attached.current = {
      el,
      off: () => {
        if (frame !== null) cancelAnimationFrame(frame);
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('gesturestart', stopGesture);
        el.removeEventListener('gesturechange', stopGesture);
      },
    };
  });
  useEffect(() => () => attached.current?.off(), []);
}
