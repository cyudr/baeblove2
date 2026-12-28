import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { loggedByText } from '../../../utils/caregiver';
import type { BreastfeedSlot, MilkBarScale } from '../../../utils/milkBarLayout';

/** Breastfeeds on the Milk intake bar: violet with the latch icon, unlike the EBM and formula slices. */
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

/**
 * The slots inside the bar, each with its minutes ("18m") the way bottles show their mL (owner,
 * Dec 28 2026). Without logged minutes it shows the icon. The width says nothing about the amount.
 */
export const BreastfeedBarMarks: React.FC<SlotsProps> = ({ slots, scale }) => (
  <>
    {slots.map((slot, idx) => (
      <span
        key={slot.key}
        title={latchText(slot)}
        style={{ left: `${scale.slotLeftPct(idx)}%`, width: `${scale.slotPct}%` }}
        className="absolute inset-y-0 z-[15] bg-violet-600 dark:bg-violet-500 border-x border-white dark:border-stone-900 text-white flex items-center justify-center overflow-hidden"
      >
        {slot.durationMin > 0 ? (
          <span className="text-[0.625rem] font-bold tabular-nums leading-none whitespace-nowrap">
            {Math.round(slot.durationMin)}
            {scale.slotPct >= APP_CONFIG.charts.milkIntakeBar.breastfeedUnitMinWidthPct ? 'm' : ''}
          </span>
        ) : (
          <LatchIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
        )}
      </span>
    ))}
  </>
);

/** Tap a slot to edit that breastfeed (as tall as the bar with its time labels). */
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
          style={{ left: `${scale.slotLeftPct(idx)}%`, width: `${scale.slotPct}%` }}
          className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-violet-500/10 focus-visible:outline-2 focus-visible:outline-violet-500"
        />
      ) : null
    )}
  </>
);

export const BreastfeedLegend: React.FC<{ slots: BreastfeedSlot[] }> = ({ slots }) => {
  if (slots.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <LatchIcon className="w-3 h-3 p-px rounded-xs bg-violet-600 dark:bg-violet-500 text-white" aria-hidden="true" />
      Breast (minutes)
    </span>
  );
};
