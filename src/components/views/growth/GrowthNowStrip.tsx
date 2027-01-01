import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import { formatSleepMinutes } from '../../../utils/sleepSummary';
import { getActiveMedicines, getMedicineDoses } from '../../../lib/medicineDoses';
import { OPEN_VACCINES_EVENT, buildImmunisationSchedule, nextStage } from '../../../lib/immunisationSchedule';
import { careDayOf } from '../../../lib/dayTimes';
import { courseStatus, formatCourseDose, isCourseDueAt, isCourseOnDay, sameMedicine } from '../../../lib/medicineCourses';
import { toYmd } from '../../../utils/dayLabel';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
const longDate = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

interface Tile {
  /** Two medicine tiles can show at once, so the kind alone is not unique. */
  id: string;
  kind: DataKind;
  label: string;
  value: string;
  detail: string;
  /** Highlight when something is due now or overdue. */
  attention?: boolean;
  targetId: string;
}

/**
 * "Now" strip (data organisation plan step 5): what is due next, at the top of a tab. Each tile
 * scrolls to the card that logs it. Routine shows the medicine tile (next dose), Growth the
 * immunisation tile (next vaccines). Tiles only appear when there is something to show.
 */
export const GrowthNowStrip: React.FC<{
  kinds: Array<'medicine' | 'immunisation'>;
  /** Opens the tab that holds the card, where the card is not on the same screen. */
  onNavigate?: (tab: string) => void;
}> = ({ kinds, onNavigate }) => {
  const { activeProfile, health, immunisations, activeMedicineCourses } = useApp();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const tiles = useMemo<Tile[]>(() => {
    const out: Tile[] = [];
    // Overview only: a daily medicine stays here until today's dose is logged (owner, Dec 27 2026).
    // On Routine the Medicine card below already shows it.
    const due =
      kinds.includes('medicine') && onNavigate
        ? activeMedicineCourses.filter(
            (c) =>
              isCourseOnDay(c, careDayOf(now)) &&
              isCourseDueAt(c, courseStatus(c, health.activeRecords, now), now)
          )
        : [];
    if (due.length > 0) {
      out.push({
        id: 'medicine-due',
        kind: 'medicine',
        label: 'Medicine today',
        value: 'Not logged',
        detail: due.map((c) => `${c.medicine} · ${formatCourseDose(c)}`).join(', '),
        attention: true,
        targetId: 'routine-medicine',
      });
    }
    const active = !kinds.includes('medicine') ? [] : getActiveMedicines(getMedicineDoses(health.activeRecords), now);
    if (active.length > 0) {
      const waiting = active.filter((m) => m.nextMs !== null && m.nextMs > now).sort((a, b) => a.nextMs! - b.nextMs!);
      const allowed = active.filter((m) => m.nextMs !== null && m.nextMs <= now && !due.some((c) => sameMedicine(c.medicine, m.last.medicine)));
      // Only what is actionable: the Medicine card below already shows the last dose (round 3 review, U16).
      if (waiting.length > 0) {
        const m = waiting[0];
        const sameDay = toYmd(new Date(m.nextMs!)) === toYmd(new Date(now));
        out.push({
          id: 'medicine-next',
          kind: 'medicine',
          label: 'Next dose allowed',
          value: sameDay ? clock(m.nextMs!) : `${clock(m.nextMs!)} tomorrow`,
          detail: `${m.last.medicine} · in ${formatSleepMinutes((m.nextMs! - now) / 60_000)}`,
          targetId: 'routine-medicine',
        });
      } else if (allowed.length > 0) {
        out.push({
          id: 'medicine-next',
          kind: 'medicine',
          label: 'Next dose allowed',
          value: 'Now',
          detail: allowed.map((m) => m.last.medicine).join(', '),
          targetId: 'routine-medicine',
        });
      }
    }

    const birth = kinds.includes('immunisation') && activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null;
    if (birth) {
      const { groups } = buildImmunisationSchedule(immunisations.activeRecords, activeProfile?.gender, birth);
      const today = toYmd(new Date(now));
      const next = nextStage(groups, birth, today);
      if (next) {
        const due = next.nextDue;
        out.push({
          id: 'immunisation',
          kind: 'immunisation',
          label: 'Next vaccines',
          value: next.slot.label,
          detail: !due ? 'Not recorded' : due <= today ? 'Due, not recorded yet' : `About ${longDate(due)}`,
          attention: Boolean(due && due <= today),
          targetId: 'growth-immunisations',
        });
      }
    }
    return out;
  }, [health.activeRecords, activeMedicineCourses, immunisations.activeRecords, activeProfile, now, kinds.join(',')]);

  if (tiles.length === 0) return null;

  return (
    <div className={`grid gap-2 ${tiles.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {tiles.map((t) => {
        const style = DATA_KINDS[t.kind];
        const Icon = style.icon;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.kind === 'immunisation') window.dispatchEvent(new Event(OPEN_VACCINES_EVENT));
              const el = document.getElementById(t.targetId);
              if (el || !onNavigate) {
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
              onNavigate(t.kind === 'medicine' ? 'routine' : 'growth-health');
              window.setTimeout(() => {
                // The card was not there yet for the first call.
                if (t.kind === 'immunisation') window.dispatchEvent(new Event(OPEN_VACCINES_EVENT));
                document.getElementById(t.targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 400);
            }}
            className={`text-left rounded-2xl border px-3 py-2.5 min-w-0 flex flex-col gap-0.5 cursor-pointer transition-colors ${
              t.attention
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800'
            }`}
          >
            <span className="flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              <Icon className={`w-3.5 h-3.5 ${style.text}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{t.label}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </span>
            <span className={`text-lg font-bold tabular-nums ${t.kind === 'medicine' ? 'font-mono' : ''} ${style.text}`}>{t.value}</span>
            <span className="text-[0.6875rem] text-stone-600 dark:text-stone-300 break-words">{t.detail}</span>
          </button>
        );
      })}
    </div>
  );
};
