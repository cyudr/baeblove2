import React from 'react';
import { formatMl, roundMl } from '../../../utils/mlAmount';
import type { BreastfeedSlot } from '../../../utils/milkBarLayout';
import { BreastfeedLegend } from './BreastfeedMarks';

/**
 * Under a day's Milk intake bar: EBM and formula in mL, then a second row with what is missing to the
 * target and the breastfeed total (owner, Dec 28 2026). The height is the same with an empty second
 * row, so every day in the strip stays as tall as the others.
 */
export const MilkBarLegend: React.FC<{
  ebmMl: number;
  formulaMl: number;
  /** Millilitres left to the target; null, 0 or less shows no gap. */
  gapMl: number | null;
  breastfeeds?: BreastfeedSlot[];
  /** Tomorrow's plan uses the paler colours of its bar. */
  planned?: boolean;
}> = ({ ebmMl, formulaMl, gapMl, breastfeeds = [], planned = false }) => (
  <div className="h-8 min-w-0 overflow-hidden space-y-1 leading-3.5">
    <div className="flex items-center gap-2 h-3.5">
      <span className="inline-flex items-center gap-1">
        <span className={`w-2 h-2 rounded-xs ${planned ? 'bg-emerald-500/40 dark:bg-emerald-400/40' : 'bg-emerald-500 dark:bg-emerald-400'}`} />
        EBM {formatMl(roundMl(ebmMl))} mL
      </span>
      <span className="inline-flex items-center gap-1">
        <span className={`w-2 h-2 rounded-xs ${planned ? 'bg-amber-400/40 dark:bg-amber-500/40' : 'bg-amber-400 dark:bg-amber-500'}`} />
        Formula {formatMl(roundMl(formulaMl))} mL
      </span>
    </div>
    <div className="flex items-center gap-2 h-3.5">
      {gapMl !== null && gapMl > 0 && (
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-xs bg-emerald-500/15 border border-dashed border-emerald-500/60 dark:border-emerald-400/60" />
          Gap {formatMl(roundMl(gapMl))} mL
        </span>
      )}
      <BreastfeedLegend slots={breastfeeds} />
    </div>
  </div>
);
