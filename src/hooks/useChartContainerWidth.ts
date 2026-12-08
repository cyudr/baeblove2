import { useEffect, useState, type RefObject } from 'react';
import type { DisplayZoomSettings } from '../types';

/**
 * Tracks the exact pixel width of a chart container element using ResizeObserver,
 * enabling SVG charts to dynamically fit 100% of the viewing width without horizontal overflow.
 */
export function useChartContainerWidth(
  ref: RefObject<HTMLElement | null>,
  fallbackWidth = 640
): number {
  const [width, setWidth] = useState<number>(fallbackWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const measured = Math.floor(el.getBoundingClientRect().width || el.clientWidth || 0);
      if (measured > 0) {
        setWidth((prev) => (Math.abs(prev - measured) >= 2 ? measured : prev));
      }
    };

    update();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ref]);

  return width;
}

/**
 * Computes the effective chart figure scale factor from Overall & Figure zoom settings.
 */
export function getFigureZoomScale(displayZoom: DisplayZoomSettings): number {
  const raw = (displayZoom.overallPct * displayZoom.figurePct) / 10000;
  return Math.max(0.7, Math.min(1.55, raw));
}
