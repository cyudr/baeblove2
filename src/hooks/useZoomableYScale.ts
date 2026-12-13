import { useMemo, useRef } from 'react';
import { computeZoomedAxisScale, type NiceAxisScale } from '../utils/chartZoom';

/**
 * Lets a chart's auto-fitted Y axis be overridden by a vertical pinch (`customYRange`).
 * Returns the Y scale to draw with (the pinched range when set, else `autoYScale`)
 * plus refs that native touch handlers read without re-binding.
 */
export function useZoomableYScale(
  autoYScale: NiceAxisScale,
  customYRange: [number, number] | null,
  targetTicks = 6
) {
  const currentYRangeRef = useRef<[number, number]>([autoYScale.min, autoYScale.max]);
  const autoYSpanRef = useRef<number>(1);

  const yScale = useMemo(
    () =>
      customYRange
        ? computeZoomedAxisScale(customYRange[0], customYRange[1], targetTicks)
        : autoYScale,
    [customYRange, autoYScale, targetTicks]
  );
  currentYRangeRef.current = [yScale.min, yScale.max];
  autoYSpanRef.current = Math.max(1e-6, autoYScale.max - autoYScale.min);

  return { yScale, currentYRangeRef, autoYSpanRef };
}
