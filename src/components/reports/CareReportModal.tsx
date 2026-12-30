import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Printer, Share2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UnitConverter } from '../../data/growthStandards';
import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import {
  buildDailyReport,
  buildWeeklyReport,
  dailyReportText,
  formatWeekRange,
  openingWeek,
  weekStartOf,
  weeklyReportText,
} from '../../lib/careReport';
import { careDayOf } from '../../lib/dayTimes';
import { formatAgeFromBirthDate } from '../../utils/ageCalculator';
import { formatDayLabel, shiftYmd } from '../../utils/dayLabel';
import { formatDateWords } from '../../utils/formatDate';
import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import { DailyReportBody } from './DailyReportBody';
import { WeeklyReportBody } from './WeeklyReportBody';
import { printReport } from './printReport';
import { REPORT_LEAD_DAYS, useReportInputs } from './useReportInputs';
import { backdropClose } from '../../utils/backdropClose';

export type ReportKind = 'daily' | 'weekly';

/**
 * The daily and the weekly report. Daily opens on yesterday, the last full day; weekly on the last
 * full week (or the running week on its last day). The arrows reach the running day and week too.
 */
export const CareReportModal: React.FC<{ initialKind: ReportKind; onClose: () => void }> = ({ initialKind, onClose }) => {
  const { activeProfile, unitSystem } = useApp();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const today = careDayOf(nowMs);
  const birth = activeProfile?.dateOfEvent?.slice(0, 10) ?? '';
  const [kind, setKind] = useState<ReportKind>(initialKind);
  const [day, setDay] = useState(() => {
    const yesterday = shiftYmd(today, -1);
    return birth && yesterday < birth ? today : yesterday;
  });
  const [week, setWeek] = useState(() => {
    const open = openingWeek(today);
    return birth && shiftYmd(open, 6) < birth ? weekStartOf(today) : open;
  });
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null);
  const paper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => setShared(null), [kind, day, week]);

  const daily = kind === 'daily';
  const from = daily ? day : week;
  const to = daily ? day : shiftYmd(week, 6);
  const first = shiftYmd(from, -REPORT_LEAD_DAYS);
  const history = useHistoryNeed(shiftYmd(first, -2));
  const inputs = useReportInputs(first, to, nowMs);
  const name = activeProfile?.name ?? '';
  const dayReport = useMemo(() => (daily ? buildDailyReport(day, inputs, name) : null), [daily, day, inputs, name]);
  const weekReport = useMemo(() => (daily ? null : buildWeeklyReport(week, inputs, name)), [daily, week, inputs, name]);

  const step = (by: number) => (daily ? setDay(shiftYmd(day, by)) : setWeek(shiftYmd(week, by * 7)));
  const canBack = !birth || from > birth;
  const canForward = daily ? day < today : shiftYmd(week, 7) <= today;
  const running = to >= today;
  const title = daily ? formatDayLabel(day, today) : formatWeekRange(from, to);
  const ageDay = to < today ? to : today;
  const age = birth && ageDay >= birth ? formatAgeFromBirthDate(birth, ageDay) : '';

  const share = async () => {
    const weight = (kg: number) => UnitConverter.formatWeight(kg, unitSystem);
    const length = (cm: number) => UnitConverter.formatLength(cm, unitSystem);
    const text = dayReport ? dailyReportText(dayReport, name, weight, length) : weekReport ? weeklyReportText(weekReport, name, weight) : '';
    // Phones open their share sheet; elsewhere the text is copied.
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared('copied');
    } catch {
      setShared('failed');
    }
  };

  const arrow =
    'w-11 h-11 shrink-0 rounded-full border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const action =
    'h-11 flex-1 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-3 sm:p-4 bg-stone-900/60 dark:bg-black/75" {...backdropClose(onClose)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={daily ? 'Daily report' : 'Weekly report'}
        className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-3"
      >
        <div className="flex items-center gap-2">
          <div className={`${SUB_TAB_TRACK} flex-1`} role="group" aria-label="Report">
            <button type="button" aria-pressed={daily} onClick={() => setKind('daily')} className={subTabButton(daily)}>
              Daily
            </button>
            <button type="button" aria-pressed={!daily} onClick={() => setKind('weekly')} className={subTabButton(!daily)}>
              Weekly
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => step(-1)} disabled={!canBack} aria-label={daily ? 'Day before' : 'Week before'} className={arrow}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1 text-center" aria-live="polite">
            <h3 className="text-base font-bold text-stone-900 dark:text-white">{title}</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {[daily && title !== formatDateWords(day, { weekday: true }) && (day === today || day === shiftYmd(today, -1)) ? formatDateWords(day, { weekday: true }) : '', running ? 'so far' : '', age]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button type="button" onClick={() => step(1)} disabled={!canForward} aria-label={daily ? 'Next day' : 'Next week'} className={arrow}>
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {!history.ready ? (
          <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400" role="status">
            {history.loading ? 'Loading older records…' : 'Older records did not load. Check the connection and try again.'}
          </p>
        ) : (
          <>
            <div ref={paper}>
              {dayReport && <DailyReportBody report={dayReport} inputs={inputs} unitSystem={unitSystem} />}
              {weekReport && (
                <WeeklyReportBody
                  report={weekReport}
                  unitSystem={unitSystem}
                  onOpenDay={(date) => {
                    if (date > today) return;
                    setDay(date);
                    setKind('daily');
                  }}
                />
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => void share()}
                className={`${action} bg-stone-900 dark:bg-white text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200`}
              >
                {shared === 'copied' ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                {shared === 'copied' ? 'Copied as text' : 'Share as text'}
              </button>
              <button
                type="button"
                onClick={() =>
                  paper.current &&
                  printReport(paper.current, {
                    title: daily ? `${name}, ${formatDateWords(day, { weekday: true })}` : `${name}, ${formatWeekRange(from, to)}`,
                    subtitle: [daily ? 'Daily report' : 'Weekly report', running ? 'so far' : '', age].filter(Boolean).join(' · '),
                    fileName: `baeblove ${daily ? 'daily' : 'weekly'} report ${from}`,
                  })
                }
                className={`${action} border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800`}
              >
                <Printer className="w-4 h-4" />
                Print or PDF
              </button>
            </div>
            {shared === 'failed' && (
              <p className="text-xs text-rose-700 dark:text-rose-400" role="status">
                This browser did not allow copying. Use Print or PDF instead.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};
