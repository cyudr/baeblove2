import { useEffect, useLayoutEffect, useRef } from 'react';
import type React from 'react';
import { APP_CONFIG } from '../appConfig';

/** How a touch on the chart is being read when its item is looked up. */
export type TouchInspectPhase = 'press' | 'follow';

/**
 * Touch on the Rhythms charts that answers like the growth chart (owner, Dec 23 2026): the details
 * show while the finger is still down, and after a short hold they follow the finger. The strips
 * scroll sideways, so until that hold a moving finger scrolls and the details shown for the press
 * are taken back.
 *
 * A tap shorter than `showAfterMs` is left to the chart's own onClick. Timings are in
 * APP_CONFIG.charts.touchInspect. A mouse never comes through here.
 */
export function useTouchInspect<T extends string | number>(
  ref: React.MutableRefObject<HTMLElement | null>,
  handlers: {
    /** Item at a point of the screen, or null. */
    at: (clientX: number, clientY: number, phase: TouchInspectPhase) => T | null;
    /** The item picked now. */
    current: T | null;
    select: (item: T | null) => void;
  }
): void {
  const live = useRef(handlers);
  live.current = handlers;
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (attached.current?.el === el) return;
    attached.current?.off();
    attached.current = null;
    if (!el) return;
    const cfg = APP_CONFIG.charts.touchInspect;
    let press: { x: number; y: number; before: T | null; shown: boolean; following: boolean } | null = null;
    let timers: number[] = [];
    let frame: number | null = null;
    let lastScroll = -Infinity;

    const stop = () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      press = null;
    };
    /** The finger turned out to be scrolling or pinching: back to what was picked before. */
    const giveUp = () => {
      if (press?.shown && !press.following) live.current.select(press.before);
      stop();
    };
    const follow = () => {
      frame = null;
      if (!press) return;
      // Between items the last one stays, so the details don't blink.
      const item = live.current.at(press.x, press.y, 'follow');
      if (item !== null && item !== live.current.current) live.current.select(item);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        giveUp();
        return;
      }
      stop();
      // A finger that stops a strip still gliding is not asking for details.
      if (performance.now() - lastScroll < cfg.afterScrollMs) return;
      const t = e.touches[0];
      press = { x: t.clientX, y: t.clientY, before: live.current.current, shown: false, following: false };
      timers = [
        window.setTimeout(() => {
          if (!press) return;
          press.shown = true;
          const item = live.current.at(press.x, press.y, 'press');
          if (item !== null) live.current.select(item);
        }, cfg.showAfterMs),
        window.setTimeout(() => {
          if (!press) return;
          press.following = true;
          follow();
        }, cfg.followAfterMs),
      ];
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!press) return;
      const t = e.touches[0];
      if (!press.following) {
        if (Math.hypot(t.clientX - press.x, t.clientY - press.y) > cfg.moveTolerancePx) giveUp();
        return;
      }
      // Holding: the finger moves the details, not the strip or the page.
      if (e.cancelable) e.preventDefault();
      press.x = t.clientX;
      press.y = t.clientY;
      if (frame === null) frame = requestAnimationFrame(follow);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!press) return;
      const { shown, following, before, x, y } = press;
      if (following && frame !== null) follow();
      stop();
      if (!shown) return;
      // Already answered while the finger was down, so the click that follows has nothing to do.
      if (e.cancelable) e.preventDefault();
      if (following) return;
      // A tap on the picked item, or on nothing, closes the details.
      const item = live.current.at(x, y, 'press');
      if (item === null || item === before) live.current.select(null);
    };
    const onScroll = () => {
      lastScroll = performance.now();
      if (press && !press.following) giveUp();
    };
    // Android's long-press menu would end the touch.
    const onContextMenu = (e: Event) => {
      if (press) e.preventDefault();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: false });
    el.addEventListener('touchcancel', giveUp, { passive: true });
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('contextmenu', onContextMenu);
    attached.current = {
      el,
      off: () => {
        stop();
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', giveUp);
        el.removeEventListener('scroll', onScroll);
        el.removeEventListener('contextmenu', onContextMenu);
      },
    };
  });
  useEffect(() => () => attached.current?.off(), []);
}

/**
 * The column (`data-tip-key`) of a chart strip under a point. Only the sideways position counts,
 * like on the growth chart, so a finger may wander above or below the bars. Columns are equally
 * wide, so the two ends are enough to find it; centres are used because a label can be wider than
 * its column.
 */
export function columnKeyAt(strip: HTMLElement | null, clientX: number): string | null {
  const cols = strip?.querySelectorAll('[data-tip-key]');
  if (!strip || !cols || cols.length === 0) return null;
  const box = strip.getBoundingClientRect();
  const x = Math.min(box.right - 1, Math.max(box.left + 1, clientX));
  const centre = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  };
  const first = centre(cols[0]);
  const last = centre(cols[cols.length - 1]);
  const step = cols.length > 1 ? (last - first) / (cols.length - 1) : 0;
  const i = step > 0 ? Math.round((x - first) / step) : 0;
  return cols[Math.min(cols.length - 1, Math.max(0, i))].getAttribute('data-tip-key');
}
