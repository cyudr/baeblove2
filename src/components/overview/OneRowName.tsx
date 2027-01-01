import { useLayoutEffect, useRef } from 'react';

const MIN_FONT_REM = 0.875;

/** A name that stays on one row: set smaller when it does not fit, and cut with "…" only below the smallest size. */
export function OneRowName({ name, className = '' }: { name: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const row = el?.parentElement?.parentElement;
    if (!el || !row) return;
    const fit = () => {
      el.style.fontSize = '';
      if (el.scrollWidth <= el.clientWidth) return;
      const fullPx = parseFloat(getComputedStyle(el).fontSize);
      const minPx = MIN_FONT_REM * parseFloat(getComputedStyle(document.documentElement).fontSize);
      // A little under the exact size, so rounding does not bring the "…" back.
      const px = Math.max(minPx, ((fullPx * el.clientWidth) / el.scrollWidth) * 0.98);
      el.style.fontSize = `${px}px`;
    };
    fit();
    // The web font can arrive after the first drawing and is wider than the stand-in.
    void document.fonts?.ready.then(fit);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [name]);

  return (
    <h1 ref={ref} className={`truncate ${className}`} title={name}>
      {name}
    </h1>
  );
}
