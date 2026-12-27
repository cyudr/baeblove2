import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import type { ReportEvent, ReportNote } from '../../lib/careReport';
import { formatDateWords } from '../../utils/formatDate';

/** Pieces shared by the daily and the weekly report. */

export const Section: React.FC<{ title: string; kind?: DataKind; right?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  kind,
  right,
  children,
}) => {
  const Icon = kind ? DATA_KINDS[kind].icon : null;
  return (
    <section className="bae-report-section border-t border-stone-200 dark:border-stone-800 pt-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-bold text-stone-900 dark:text-white">
          {Icon && kind && <Icon className={`w-4 h-4 shrink-0 self-center ${DATA_KINDS[kind].text}`} aria-hidden="true" />}
          {title}
        </h4>
        {right && <span className="text-xs text-right text-stone-500 dark:text-stone-400">{right}</span>}
      </div>
      {children}
    </section>
  );
};

export const Tile: React.FC<{ label: string; value: string; lines?: Array<string | null | false> }> = ({ label, value, lines = [] }) => (
  <div className="min-w-0 rounded-2xl bg-stone-50 dark:bg-stone-800/60 px-2.5 py-3">
    <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">{label}</div>
    <div className="text-base font-black font-mono tabular-nums leading-snug tracking-tight text-stone-900 dark:text-white">{value}</div>
    {lines.filter(Boolean).map((l) => (
      <div key={String(l)} className="text-xs text-stone-500 dark:text-stone-400">{l}</div>
    ))}
  </div>
);

/** Rows of "time, what happened". */
export const TimedList: React.FC<{ rows: Array<{ time: string; text: string }> }> = ({ rows }) => (
  <ul className="space-y-1">
    {rows.map((r, i) => (
      <li key={i} className="flex gap-3 text-sm text-stone-700 dark:text-stone-200">
        <span className="w-11 shrink-0 font-mono tabular-nums text-stone-500 dark:text-stone-400">{r.time || '–'}</span>
        <span className="min-w-0">{r.text}</span>
      </li>
    ))}
  </ul>
);

export const Summary: React.FC<{ lines: string[] }> = ({ lines }) =>
  lines.length ? <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-100">{lines.join(' ')}</p> : null;

const when = (date: string, time: string, withDate: boolean) => [withDate ? formatDateWords(date) : '', time].filter(Boolean).join(', ');

export const Events: React.FC<{ events: ReportEvent[]; withDate?: boolean }> = ({ events, withDate = false }) =>
  events.length ? (
    <Section title="Worth knowing">
      <ul className="space-y-1.5">
        {events.map((e, i) => (
          <li
            key={i}
            className={
              e.warn
                ? 'flex gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-sm text-rose-900 dark:text-rose-100'
                : 'text-sm text-stone-700 dark:text-stone-200'
            }
          >
            {e.warn && <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
            <span className="min-w-0">
              <span className="font-semibold">{e.text}</span>
              {when(e.date, e.time, withDate) && <span className={e.warn ? '' : 'text-stone-500 dark:text-stone-400'}> · {when(e.date, e.time, withDate)}</span>}
              {e.detail && <span className="block text-xs mt-0.5">{e.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  ) : null;

export const Notes: React.FC<{ notes: ReportNote[]; withDate?: boolean }> = ({ notes, withDate = false }) => {
  if (!notes.length) return null;
  const shown = notes.slice(0, APP_CONFIG.reports.maxRemarks);
  return (
    <Section title="Notes" kind="note">
      <ul className="space-y-1.5">
        {shown.map((n, i) => (
          <li key={i} className="text-sm text-stone-700 dark:text-stone-200">
            {n.text}
            {[when(n.date, n.time, withDate), n.by].filter(Boolean).length > 0 && (
              <span className="text-xs text-stone-500 dark:text-stone-400"> · {[when(n.date, n.time, withDate), n.by].filter(Boolean).join(', ')}</span>
            )}
          </li>
        ))}
      </ul>
      {notes.length > shown.length && (
        <p className="text-xs text-stone-500 dark:text-stone-400">and {notes.length - shown.length} more in Records</p>
      )}
    </Section>
  );
};
