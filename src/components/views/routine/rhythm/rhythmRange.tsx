import React, { useState } from 'react';
import { careToday } from '../../../../lib/dayTimes';
import { formatDateWords } from '../../../../utils/formatDate';
import { isEditableTarget, useRhythmEdit, type RhythmEditTarget } from '../../../charts/RhythmEdit';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */

// Moved out of RhythmViews.tsx with the code unchanged.

export interface DayValue {
  date: string;
  /** Stacked parts, bottom first. */
  parts: number[];
  /** Caregiver of each record counted that day, for the "Logged by" line of the tip. */
  by?: Array<string | null | undefined>;
}

/** Day ranges for the 7 / 14 / 30 day bars, styled like the Milk / Diapers / Gaps span pills. */
const RANGE_DAYS = [7, 14, 30];

/**
 * One time window for every Rhythms tab (owner, Dec 2026: tabs should look and behave the same).
 * The Rhythms card provides it; outside the card each chart keeps its own 7D / 14D / 30D pills.
 */
export const RhythmRangeContext = React.createContext<{
  days: number;
  setDays: (d: number) => void;
  /** Day chosen with the Rhythms date selector (YYYY-MM-DD): the Day tab shows it, the charts end on it. */
  date?: string;
  setDate?: (d: string) => void;
  /** Earliest day the Day timeline scrolls back to (the birth date). */
  min?: string | null;
  /**
   * Sideways pinch zoom of the chart showing (owner, Dec 18 2026): 1 = as the span pill sets it,
   * 2 = twice as wide. The card resets it when a span pill is tapped.
   */
  zoom?: number;
  setZoom?: (z: number) => void;
} | null>(null);

/** The Rhythms card's pinch zoom for the chart showing, or null outside the card. */
export function useRhythmZoom(): [number, (z: number) => void] | null {
  const shared = React.useContext(RhythmRangeContext);
  return shared?.setZoom ? [shared.zoom ?? 1, shared.setZoom] : null;
}

/** Days, weeks or months in one width after a pinch, and how a pinch factor changes the zoom. */
export function zoomedInView(base: number, zoom: number, min: number, max: number) {
  const clamp = (v: number) => Math.min(Math.max(min, max), Math.max(min, v));
  const exact = clamp(base / Math.max(0.0001, zoom));
  return {
    exact,
    /** Zoom after a pinch by `factor`, kept inside the limits. */
    zoomFor: (factor: number) => base / clamp(exact / factor),
  };
}

/** The Rhythms card's chosen day, or null outside the card. */
export function useRhythmDate(): [string, (d: string) => void] | null {
  const shared = React.useContext(RhythmRangeContext);
  return shared?.date && shared.setDate ? [shared.date, shared.setDate] : null;
}

/** Last day the 7 / 14 / 30 day charts show: the Rhythms card's chosen day, else today. */
export function useRhythmEnd(): string {
  return useRhythmDate()?.[0] ?? careToday();
}

export function useRhythmDays(): [number, (d: number) => void, boolean] {
  const shared = React.useContext(RhythmRangeContext);
  const [own, setOwn] = useState(7);
  return shared ? [shared.days, shared.setDays, true] : [own, setOwn, false];
}

export const RangeToggle: React.FC<{ days: number; onChange: (d: number) => void }> = ({ days, onChange }) => (
  <div
    role="group"
    aria-label="Time window"
    className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70"
  >
    {RANGE_DAYS.map((d) => (
      <button
        key={d}
        type="button"
        aria-pressed={days === d}
        onClick={() => onChange(d)}
        className={`px-1.5 py-1 text-[0.625rem] font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          days === d
            ? 'bg-white dark:bg-stone-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
            : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
        }`}
      >
        {d}D
      </button>
    ))}
  </div>
);

export interface LegendItem {
  label: string;
  colour: string;
  opacity?: number;
}

/**
 * Same frame as the Milk, Diapers and Gaps tabs of the Rhythms card: range pills on top, a
 * "7-Day ..." title with a summary, the chart, then the legend under a thin line.
 */
export const TrendLayout: React.FC<{
  days: number;
  onDaysChange: (d: number) => void;
  /** True when the Rhythms card shows the shared time window above the tabs' content. */
  sharedRange?: boolean;
  /** Last day shown; named in the title when it is not today. */
  endDate?: string;
  title: string;
  summary?: string;
  legend: LegendItem[];
  note?: string;
  children: React.ReactNode;
}> = ({ days, onDaysChange, sharedRange, endDate, title, summary, legend, note, children }) => (
  <div className="flex flex-col gap-3 min-w-0">
    {!sharedRange && (
      <div className="flex flex-wrap items-center gap-1.5">
        <RangeToggle days={days} onChange={onDaysChange} />
      </div>
    )}
    <div className="space-y-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-xs font-bold text-stone-700 dark:text-stone-200">{`${days}-day ${title.toLowerCase()}${endDate && endDate !== careToday() ? ` to ${formatDateWords(endDate)}` : ''}`}</span>
        {summary && <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 truncate">· {summary}</span>}
      </div>
      {children}
      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.625rem] text-stone-500 dark:text-stone-400">
        {legend.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1 min-w-0">
            <span className="w-2 h-2 rounded-xs shrink-0" style={{ background: l.colour, opacity: l.opacity ?? 1 }} />
            <span className="truncate">{l.label}</span>
          </span>
        ))}
      </div>
      {note && <p className="text-[0.625rem] text-stone-500 dark:text-stone-400">{note}</p>}
    </div>
  </div>
);

/** Tip button for a day column: "Edit" for one record, "Edit a record (n)" when it holds several. */
export function editAction(
  api: ReturnType<typeof useRhythmEdit>,
  targets: RhythmEditTarget[],
  pickTitle?: string
): { label: string; ariaLabel: string; onClick: () => void } | null {
  const list = targets.filter(isEditableTarget);
  if (!api || list.length === 0) return null;
  return {
    label: list.length === 1 ? 'Edit' : `Edit (${list.length})`,
    ariaLabel: list.length === 1 ? 'Edit this record' : `Choose one of ${list.length} records to edit`,
    onClick: () => api.edit(list, pickTitle),
  };
}
