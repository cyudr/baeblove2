import { useEffect, useLayoutEffect, useRef } from 'react';
import type React from 'react';

/** Where a pinch started, as shown by the angle between the fingers. */
export type PinchAxis = 'x' | 'y' | 'both';

/** Fingers side by side zoom the days, one above the other the hours, at a slant both. */
export function pinchAxis(dx: number, dy: number): PinchAxis {
  const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  return angle < 30 ? 'x' : angle > 60 ? 'y' : 'both';
}

/**
 * Two-way pinch zoom for the Align chart (owner, Dec 25 2026: interactive zooming). `onScale` gets
 * the factor for each direction since the last call and the point between the fingers, which
 * should stay where it is. A trackpad pinch or Ctrl + wheel zooms both ways; with Shift only the days.
 * One finger still scrolls natively. The sideways-only version is usePinchZoom in useTrendStrip.ts.
 */
export function usePinchZoomXY(
  ref: React.MutableRefObject<HTMLElement | null>,
  onScale: (fx: number, fy: number, clientX: number, clientY: number) => void
): void {
  const onScaleRef = useRef(onScale);
  onScaleRef.current = onScale;
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (attached.current?.el === el) return;
    attached.current?.off();
    attached.current = null;
    if (!el) return;
    let axis: PinchAxis = 'both';
    let last = 0;
    let px = 1;
    let py = 1;
    let at = { x: 0, y: 0 };
    let frame: number | null = null;
    const flush = () => {
      frame = null;
      const [fx, fy] = [px, py];
      px = 1;
      py = 1;
      if (Math.abs(fx - 1) > 0.001 || Math.abs(fy - 1) > 0.001) onScaleRef.current(fx, fy, at.x, at.y);
    };
    const push = (f: number, along: PinchAxis, x: number, y: number) => {
      if (along !== 'y') px *= f;
      if (along !== 'x') py *= f;
      at = { x, y };
      if (frame === null) frame = requestAnimationFrame(flush);
    };
    const spread = (t: TouchList) => {
      const dx = Math.abs(t[0].clientX - t[1].clientX);
      const dy = Math.abs(t[0].clientY - t[1].clientY);
      return Math.max(24, axis === 'x' ? dx : axis === 'y' ? dy : Math.hypot(dx, dy));
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const [a, b] = [e.touches[0], e.touches[1]];
      axis = pinchAxis(a.clientX - b.clientX, a.clientY - b.clientY);
      last = spread(e.touches);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const d = spread(e.touches);
      const [a, b] = [e.touches[0], e.touches[1]];
      if (last > 0) push(d / last, axis, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      last = d;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) last = 0;
    };
    const onWheel = (e: WheelEvent) => {
      // Trackpad pinch arrives as a wheel event with ctrlKey. Shift turns the wheel sideways.
      if (!e.ctrlKey) return;
      e.preventDefault();
      push(Math.exp(-(e.deltaY || e.deltaX) * 0.01), e.shiftKey ? 'x' : 'both', e.clientX, e.clientY);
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
