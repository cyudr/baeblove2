import React from 'react';

interface Props {
  /** Signed minutes [from, to]; negative = before the feed. */
  value: [number, number];
  onChange: (next: [number, number]) => void;
  span: number;
  step: number;
}

const pct = (v: number, span: number) => ((v + span) / (2 * span)) * 100;

/** One end of the window typed as minutes plus before / after. */
const EndInput: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({ label, value, onChange }) => {
  const before = value < 0;
  const mins = Math.abs(value);
  const btn = (on: boolean) =>
    `min-h-9 px-2.5 rounded-full text-xs font-bold border cursor-pointer ${
      on
        ? 'bg-rose-700 border-rose-700 text-white'
        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
    }`;
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="w-10 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={mins}
        aria-label={`${label}, minutes`}
        onChange={(e) => {
          const n = Math.max(0, Math.round(Number(e.target.value) || 0));
          onChange(before ? -n : n);
        }}
        className="w-16 h-9 px-2 text-sm text-center font-mono tabular-nums bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-rose-500"
      />
      <span className="text-xs text-stone-600 dark:text-stone-300">minutes</span>
      <button type="button" onClick={() => onChange(-mins)} className={btn(before)}>
        before
      </button>
      <button type="button" onClick={() => onChange(mins)} className={btn(!before && mins > 0)}>
        after
      </button>
    </div>
  );
};

/**
 * Drag a time window around a feed: two thumbs on one track from `span` minutes before to `span`
 * minutes after, with the feed in the middle. Each end can also be typed.
 */
export const FeedWindowSlider: React.FC<Props> = ({ value, onChange, span, step }) => {
  const [a, b] = value;
  // A typed value past the track end widens the track so the thumb stays on it.
  const s = Math.max(span, Math.abs(a), Math.abs(b));
  const setFrom = (v: number) => onChange([Math.min(v, b), Math.max(v, b)]);
  const setTo = (v: number) => onChange([Math.min(a, v), Math.max(a, v)]);
  return (
    <div className="space-y-2">
      <div className="relative h-11">
        <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-stone-200 dark:bg-stone-700" />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-rose-600"
          style={{ left: `${pct(a, s)}%`, width: `${Math.max(pct(b, s) - pct(a, s), 0.5)}%` }}
        />
        <div className="absolute top-1 bottom-1 w-0.5 bg-stone-500 dark:bg-stone-400" style={{ left: '50%' }} aria-hidden />
        <input
          type="range"
          min={-s}
          max={s}
          step={step}
          value={a}
          aria-label="Window starts"
          onChange={(e) => setFrom(Math.min(Number(e.target.value), b))}
          className="bae-dual-range"
        />
        <input
          type="range"
          min={-s}
          max={s}
          step={step}
          value={b}
          aria-label="Window ends"
          onChange={(e) => setTo(Math.max(Number(e.target.value), a))}
          className="bae-dual-range"
        />
      </div>
      <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
        <span>{s} minutes before</span>
        <span className="font-sans font-semibold">Feed</span>
        <span>{s} minutes after</span>
      </div>
      <EndInput label="From" value={a} onChange={setFrom} />
      <EndInput label="To" value={b} onChange={setTo} />
    </div>
  );
};
