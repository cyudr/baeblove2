import React from 'react';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { formatDurationHm } from '../../../utils/careInterpreter';
import { loggedByText } from '../../../utils/caregiver';
import type { BreastfeedSlot, MilkBarScale } from '../../../utils/milkBarLayout';

const LatchIcon = DATA_KINDS.latch.icon;

/** "Breastfeed 09:00, 12 min (amount not measured) · Mum" */
export function latchText(slot: BreastfeedSlot): string {
  const by = loggedByText(slot.loggedBy);
  return `Breastfeed ${slot.time.slice(0, 5)}${slot.durationMin > 0 ? `, ${slot.durationMin} min` : ''} ${
    slot.withMl > 0 ? `with a ${slot.withMl} mL bottle` : '(amount not measured)'
  }${by ? ` · ${by}` : ''}`;
}

interface SlotsProps {
  slots: BreastfeedSlot[];
  scale: MilkBarScale;
}

/** The slices inside the bar: violet with the baby icon, wider for a longer breastfeed. */
export const BreastfeedBarMarks: React.FC<SlotsProps> = ({ slots, scale }) => (
  <>
    {slots.map((slot, idx) => (
      <span
        key={slot.key}
        title={latchText(slot)}
        style={{ left: `${scale.slotLeftPct(idx)}%`, width: `${scale.slotPct(idx)}%` }}
        className="absolute inset-y-0 z-[15] bg-violet-600 dark:bg-violet-500 border-x border-white dark:border-stone-900 text-white flex items-center justify-center overflow-hidden"
      >
        <LatchIcon className="w-3 h-3 max-w-full shrink-0" aria-hidden="true" />
      </span>
    ))}
  </>
);

/** "18 min" next to a feed's time, on the side away from the bar (owner, Dec 28 2026: not inside the bar). */
export const BreastfeedMinutes: React.FC<{ minutes?: number; side: 'above' | 'below' }> = ({ minutes, side }) =>
  minutes && minutes > 0 ? (
    <span
      className={`absolute left-1/2 -translate-x-1/2 font-sans font-medium ${DATA_KINDS.latch.text} ${
        side === 'above' ? 'bottom-full mb-0.5' : 'top-full mt-0.5'
      }`}
    >
      {Math.round(minutes)} min
    </span>
  ) : null;

/** Tap a slot to edit that breastfeed (as tall as the bar with its time labels, never narrower than a fingertip needs). */
export const BreastfeedTapTargets: React.FC<SlotsProps & { onPick: (slot: BreastfeedSlot) => void }> = ({
  slots,
  scale,
  onPick,
}) => (
  <>
    {slots.map((slot, idx) =>
      slot.recordIds.some((id) => id > 0) ? (
        <button
          key={slot.key}
          type="button"
          onClick={() => onPick(slot)}
          aria-label={`Edit the breastfeed logged at ${slot.time.slice(0, 5)}, ${slot.durationMin} min`}
          title={`${latchText(slot)}. Tap to edit.`}
          style={{ left: `${scale.slotLeftPct(idx) + scale.slotPct(idx) / 2}%`, width: `max(1.25rem, ${scale.slotPct(idx)}%)` }}
          className="absolute inset-y-0 -translate-x-1/2 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-violet-500/10 focus-visible:outline-2 focus-visible:outline-violet-500"
        />
      ) : null
    )}
  </>
);

/** "Breastfeed 50 min", from an hour "Breastfeed 1 h 10 min": the day's total (owner, Dec 28 2026). */
export const BreastfeedLegend: React.FC<{ slots: BreastfeedSlot[] }> = ({ slots }) => {
  if (slots.length === 0) return null;
  const totalMin = Math.round(slots.reduce((sum, s) => sum + s.durationMin, 0));
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <LatchIcon className="w-3 h-3 p-px rounded-xs bg-violet-600 dark:bg-violet-500 text-white" aria-hidden="true" />
      Breastfeed{totalMin > 0 ? ` ${formatDurationHm(totalMin)}` : ''}
    </span>
  );
};
