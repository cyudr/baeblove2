import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { careToday } from '../../lib/dayTimes';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import { findWorthChecking } from '../../utils/worthChecking';
import { parseLocalDateTimeMs } from '../../utils/stashFreshness';

const STORAGE_KEY = APP_CONFIG.worthChecking.hiddenStorageKey;

const readHidden = (): string => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

/**
 * Overview: what differs from this baby's own usual in the last 24 hours. Not there on an ordinary
 * day. Hidden with x until the next day, or until something new turns up.
 */
export const WorthCheckingCard: React.FC<{ ageDays: number | null }> = ({ ageDays }) => {
  const { activeProfile, routineRecords, growthRecords, immunisations, activeBreastfeedingSessions } = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(readHidden);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const found = useMemo(() => {
    const mine = <T extends { profile_id: string | null; name: string | null }>(rows: T[]) =>
      activeProfile ? rows.filter((r) => doesRecordMatchProfile(r, activeProfile)) : [];
    const routine = mine(routineRecords);
    const dayAgo = now - 24 * 3_600_000;
    const latched =
      activeBreastfeedingSessions.some(
        (s) => s.sessionType === 'latch' && (parseLocalDateTimeMs(s.date, s.time) ?? 0) > dayAgo - 24 * 3_600_000 && s.durationMin >= 20
      ) || routine.some((r) => r.feeding_method === 'latch' && (parseLocalDateTimeMs(r.date ?? '', r.time ?? '') ?? 0) > dayAgo);
    return findWorthChecking({
      routine,
      growth: mine(growthRecords),
      vaccines: immunisations.activeRecords,
      ageDays,
      breastfeeds: latched,
      nowMs: now,
    });
  }, [activeProfile, routineRecords, growthRecords, immunisations.activeRecords, activeBreastfeedingSessions, ageDays, now]);

  const key = `${activeProfile?.id ?? ''}|${careToday()}|`;
  const ids = found.items.map((i) => i.id);
  const hiddenIds = hidden.startsWith(key) ? hidden.slice(key.length).split(',') : [];
  if (ids.every((id) => hiddenIds.includes(id))) return null;
  const urgent = found.items.some((i) => i.urgent);

  return (
    <section
      aria-label="Worth checking"
      className={`rounded-3xl border p-4 space-y-2.5 ${
        urgent
          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-900 text-rose-950 dark:text-rose-100'
          : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-950 dark:text-amber-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          Worth checking, last 24 hours
        </h2>
        <button
          type="button"
          onClick={() => {
            const next = key + Array.from(new Set([...hiddenIds, ...ids])).join(',');
            setHidden(next);
            try {
              window.localStorage.setItem(STORAGE_KEY, next);
            } catch {
              // Storage blocked: hidden until the page reloads.
            }
          }}
          aria-label="Hide for today"
          title="Hide for today"
          className="bae-close -my-2 -mr-2 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <ul className="space-y-1.5">
        {found.items.map((i) => (
          <li key={i.id} className="text-sm">
            <span className="font-bold tabular-nums">{i.text}</span>{' '}
            <span className="text-xs tabular-nums opacity-85">{i.detail}</span>
          </li>
        ))}
      </ul>
      {found.advice.map((a) => (
        <p key={a} className="text-xs">
          {a}
        </p>
      ))}
      {found.context && <p className="text-xs">{found.context}</p>}
    </section>
  );
};
