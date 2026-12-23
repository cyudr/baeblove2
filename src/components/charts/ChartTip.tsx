import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';

/**
 * Floating tooltip for the Routine Rhythms charts (Dec 2026).
 *
 * Wrap a chart in <ChartTipFrame> and give each tappable item (a day column, a period box or a
 * timeline dot) a `data-tip-key` attribute. While `activeKey` matches an item, the tip floats
 * beside it (columns, placement "side") or above it (dots, placement "above"), always kept inside
 * the frame so it never runs off a phone screen. The tip lets taps fall through to the chart, so
 * tapping another bar moves it; a tap outside the chart or the Escape key closes it.
 */
export type ChartTipPlacement = 'side' | 'above';

const GAP = 6;

function findAnchor(frame: HTMLElement, key: string): Element | null {
  for (const el of frame.querySelectorAll('[data-tip-key]')) {
    if (el.getAttribute('data-tip-key') === key) return el;
  }
  return null;
}

export const ChartTipFrame: React.FC<{
  /** Key of the item to describe (matches its data-tip-key); null hides the tip. */
  activeKey: string | null;
  tip: React.ReactNode;
  placement?: ChartTipPlacement;
  /** Called on a tap outside the chart or on Escape. */
  onDismiss?: () => void;
  className?: string;
  /**
   * Button under the tip (owner, Dec 19 2026: edit records from the Rhythms charts). Only this
   * button takes taps; the rest of the tip still lets taps fall through to the chart.
   */
  action?: { label: string; ariaLabel?: string; onClick: () => void } | null;
  children: React.ReactNode;
}> = ({ activeKey, tip, placement = 'side', onDismiss, className, action, children }) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  // `glide`: move there smoothly (another item was picked) or at once (the chart itself moved).
  const [pos, setPos] = useState<{ left: number; top: number; glide: boolean } | null>(null);
  const placedKey = useRef<string | null>(null);
  const [tick, setTick] = useState(0);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const open = activeKey !== null && tip !== null && tip !== undefined && tip !== false;

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const box = tipRef.current;
    const anchor = open && frame ? findAnchor(frame, activeKey) : null;
    if (!frame || !box || !anchor) {
      placedKey.current = null;
      setPos((p) => (p === null ? p : null));
      return;
    }
    const f = frame.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const maxLeft = Math.max(0, f.width - w);
    const clamp = (v: number) => Math.min(maxLeft, Math.max(0, v));
    const ax = a.left - f.left;
    const ay = a.top - f.top;
    let left: number;
    let top: number;
    if (placement === 'side') {
      // Beside the column, on the side with more room, at the top of the chart.
      top = Math.max(0, ay);
      const right = ax + a.width + GAP;
      const leftOf = ax - GAP - w;
      const fitsRight = right + w <= f.width;
      const fitsLeft = leftOf >= 0;
      const preferRight = ax + a.width / 2 < f.width / 2;
      if (preferRight ? fitsRight : !fitsLeft && fitsRight) left = right;
      else if (fitsLeft) left = leftOf;
      else left = clamp(preferRight ? right : leftOf);
    } else {
      left = clamp(ax + a.width / 2 - w / 2);
      top = ay - GAP - h;
      if (top < 0) top = ay + a.height + GAP;
    }
    left = Math.round(left);
    top = Math.round(top);
    const glide = placedKey.current !== null && placedKey.current !== activeKey;
    placedKey.current = activeKey;
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top, glide }));
  });

  // Follow the chart when it scrolls sideways or the window changes size.
  useEffect(() => {
    if (!open) return;
    const frame = frameRef.current;
    const bump = () => setTick((t) => t + 1);
    frame?.addEventListener('scroll', bump, true);
    window.addEventListener('resize', bump);
    return () => {
      frame?.removeEventListener('scroll', bump, true);
      window.removeEventListener('resize', bump);
    };
  }, [open]);

  // Close on a tap outside the chart, or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const frame = frameRef.current;
      if (frame && e.target instanceof Node && !frame.contains(e.target)) dismissRef.current?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissRef.current?.();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={frameRef} className={`relative min-w-0 ${className ?? ''}`} data-tip-tick={tick}>
      {children}
      {open && (
        <div
          ref={tipRef}
          role="status"
          aria-live="polite"
          className={`absolute left-0 top-0 z-40 pointer-events-none ${pos?.glide ? 'transition-transform duration-100 ease-out motion-reduce:transition-none' : ''} w-max max-w-[min(15rem,100%)] ${action ? 'pr-9' : ''} rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-lg px-2.5 py-2 text-[0.6875rem] leading-snug text-stone-600 dark:text-stone-300`}
          style={pos ? { transform: `translate(${pos.left}px, ${pos.top}px)` } : { visibility: 'hidden' }}
        >
          {tip}
          {action && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                action.onClick();
                dismissRef.current?.();
              }}
              aria-label={action.ariaLabel ?? action.label}
              title={action.label}
              className="pointer-events-auto absolute top-1 right-1 w-7 h-7 rounded-lg flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** Tip body: a bold title, then one line per row with an optional colour swatch. */
export const ChartTipBody: React.FC<{
  title: string;
  rows: Array<{ label: string; value?: string; colour?: string; opacity?: number; hollow?: boolean }>;
}> = ({ title, rows }) => (
  <div className="flex flex-col gap-1">
    <div className="text-xs font-bold text-stone-900 dark:text-white">{title}</div>
    {rows.map((r, i) => (
      <div key={i} className="flex items-center gap-1.5 min-w-0">
        {r.colour && (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={
              r.hollow
                ? { border: `1.5px solid ${r.colour}` }
                : { background: r.colour, opacity: r.opacity ?? 1 }
            }
          />
        )}
        <span className="min-w-0">{r.label}</span>
        {r.value && <span className="ml-auto pl-2 font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-100">{r.value}</span>}
      </div>
    ))}
  </div>
);
