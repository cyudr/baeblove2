import React, { useMemo, useState } from 'react';
import type { MilkStashItem } from '../../../types';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { DailyBars, RangeToggle, lastDays, type DayValue } from '../routine/RhythmViews';
import { roundMl } from '../../../utils/mlAmount';

/**
 * Nursing Rhythm, Stash view (data organisation plan step 6): millilitres put into the stash
 * per day, by the day they were expressed, with what is in the stash now and what was used
 * or discarded in the same days. Partial uses are not dated, so they are not drawn.
 */
export const StashTrend: React.FC<{ items: MilkStashItem[]; inStashMl: number }> = ({ items, inStashMl }) => {
  const [days, setDays] = useState(7);
  const dates = useMemo(() => lastDays(days), [days]);
  const values = useMemo<DayValue[]>(
    () =>
      dates.map((date) => ({
        date,
        parts: [items.filter((i) => i.expressedDate === date).reduce((a, i) => roundMl(a + Math.max(0, i.initialVolumeMl)), 0)],
      })),
    [items, dates]
  );
  const from = dates[0];
  const finished = useMemo(
    () =>
      items.filter(
        (i) => (i.status === 'used' || i.status === 'discarded') && i.usedAt && i.usedAt.slice(0, 10) >= from
      ),
    [items, from]
  );
  const usedMl = finished.filter((i) => i.status === 'used').reduce((a, i) => roundMl(a + Math.max(0, i.initialVolumeMl)), 0);
  const discardedMl = finished
    .filter((i) => i.status === 'discarded')
    .reduce((a, i) => roundMl(a + Math.max(0, i.remainingVolumeMl || i.initialVolumeMl)), 0);
  const stored = values.reduce((a, v) => a + v.parts[0], 0);

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <RangeToggle days={days} onChange={setDays} />
        <span className="flex items-center gap-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
          <span className="w-2 h-2 rounded-xs" style={{ background: DATA_KINDS.stash.chart }} />
          Stored, mL
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'In the stash now', value: `${inStashMl} mL` },
          { label: `Stored in ${days} days`, value: `${stored} mL` },
          { label: `Used in ${days} days`, value: `${usedMl} mL`, sub: discardedMl > 0 ? `${discardedMl} mL discarded` : undefined },
        ].map((t) => (
          <div key={t.label} className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-2.5 py-2 min-w-0">
            <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">{t.label}</div>
            <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">{t.value}</div>
            {t.sub && <div className="text-[0.625rem] text-rose-700 dark:text-rose-300">{t.sub}</div>}
          </div>
        ))}
      </div>
      {stored > 0 ? (
        <DailyBars
          values={values}
          colours={[{ fill: DATA_KINDS.stash.chart, opacity: 1 }]}
          format={(ml) => `${Math.round(ml)} mL`}
          ariaLabel={`Millilitres stored per day, last ${days} days`}
        />
      ) : (
        <p className="text-xs text-stone-500 dark:text-stone-400">Nothing stored in the last {days} days.</p>
      )}
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
        Stored counts each batch on the day it was expressed. Used counts batches finished in these days.
      </p>
    </div>
  );
};
