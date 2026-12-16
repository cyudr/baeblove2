import React, { useState } from 'react';
import { Activity, Blocks, CalendarCheck, ChevronDown, ExternalLink, Moon, ShieldCheck, Smile, Utensils, type LucideIcon } from 'lucide-react';
import { formatRecentDate } from '../../utils/formatDate';
import {
  GUIDANCE_SOURCES,
  getSingaporeGuidance,
  getStageGuidance,
  getThisWeekGuidance,
  type GuidanceSourceId,
  type GuidanceTopicId,
} from '../../data/stageGuidance';

const TOPIC_ICONS: Record<GuidanceTopicId, LucideIcon> = {
  checkup: CalendarCheck,
  sleep: Moon,
  feeding: Utensils,
  play: Blocks,
  safety: ShieldCheck,
  'sg-checkup': CalendarCheck,
  'sg-habits': Activity,
  'sg-safety': ShieldCheck,
  'sg-teeth': Smile,
};

const TOPIC_TONES: Record<GuidanceTopicId, string> = {
  checkup: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  sleep: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  feeding: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  play: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  safety: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  'sg-checkup': 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  'sg-habits': 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  'sg-safety': 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  'sg-teeth': 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

/** Small "Source: ..." links that open the guideline in a new tab. */
export const SourceLinks: React.FC<{ ids?: GuidanceSourceId[]; links?: Array<{ label: string; url: string }> }> = ({
  ids = [],
  links = [],
}) => {
  const all = [
    ...ids.map((id) => ({ label: `${GUIDANCE_SOURCES[id].org}: ${GUIDANCE_SOURCES[id].title}`, url: GUIDANCE_SOURCES[id].url })),
    ...links,
  ];
  if (all.length === 0) return null;
  return (
    <p className="text-[0.6875rem] leading-relaxed text-stone-500 dark:text-stone-400">
      <span className="font-semibold">Source{all.length > 1 ? 's' : ''}: </span>
      {all.map((s, i) => (
        <React.Fragment key={s.url}>
          {i > 0 && ' · '}
          <a
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 underline decoration-stone-300 dark:decoration-stone-600 underline-offset-2 hover:text-emerald-700 dark:hover:text-emerald-400 break-words"
          >
            {s.label}
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </a>
        </React.Fragment>
      ))}
    </p>
  );
};

interface StageGuidanceCardProps {
  /** Baby's age in days for the stage being shown. */
  ageDays: number;
  /** Heading shown above the rows. */
  heading: string;
  /** 'sg' shows the Singapore Child Health Booklet (HPB) guidance instead of AAP/CDC/WHO. */
  /** 'week' is the merged card: Singapore and AAP/CDC/WHO guidance together, each checkup once. */
  variant?: 'intl' | 'sg' | 'week';
  /** Checkup row: the last logged doctor visit and a button that opens the visit form. */
  checkupLog?: { lastVisitDate: string | null; onLog: () => void };
}

/** Checkup, sleep, feeding and safety guidance from AAP, CDC and WHO, with sources. */
export const StageGuidanceCard: React.FC<StageGuidanceCardProps> = ({ ageDays, heading, variant = 'intl', checkupLog }) => {
  const [openId, setOpenId] = useState<GuidanceTopicId | null>(null);
  const topics =
    variant === 'week'
      ? getThisWeekGuidance(ageDays)
      : variant === 'sg'
        ? getSingaporeGuidance(ageDays)
        : getStageGuidance(ageDays);

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 pt-3 pb-1 shadow-xs">
      <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">{heading}</h3>
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 pb-1">
        {variant === 'week'
          ? "From Singapore's Health Promotion Board, AAP, CDC and WHO. Tap a row for details and sources."
          : variant === 'sg'
            ? 'From the Health Promotion Board (HPB), Singapore'
            : 'From AAP, CDC and WHO guidance'}
      </p>
      {topics.map((t, i) => {
        const isOpen = openId === t.id;
        const Icon = TOPIC_ICONS[t.id];
        return (
          <div key={t.id} className={i > 0 ? 'border-t border-stone-100 dark:border-stone-800' : ''}>
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? null : t.id)}
              aria-expanded={isOpen}
              className="w-full min-h-14 py-2.5 flex items-center gap-3 text-left cursor-pointer"
            >
              <span className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${TOPIC_TONES[t.id]}`} aria-hidden="true">
                <Icon className="w-4 h-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.6875rem] font-bold text-stone-500 dark:text-stone-400">{t.tag}</span>
                <span className="block text-sm font-bold text-stone-900 dark:text-white leading-snug">{t.title}</span>
              </span>
              <ChevronDown className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div className="pl-12 pb-3 space-y-2">
                {t.id === 'checkup' && checkupLog && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={checkupLog.onLog}
                      className="min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      Log this visit
                    </button>
                    <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      {checkupLog.lastVisitDate
                        ? (() => {
                            const day = formatRecentDate(checkupLog.lastVisitDate);
                            return day === 'Today' || day === 'Yesterday'
                              ? `Last visit logged ${day.toLowerCase()}. `
                              : `Last visit logged on ${new Date(`${checkupLog.lastVisitDate}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. `;
                          })()
                        : 'No doctor visit logged yet. '}
                      One entry saves the visit with weight, length and head size.
                    </span>
                  </div>
                )}
                <ul className="space-y-1.5">
                  {t.points.map((p) => (
                    <li key={p} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-stone-700 dark:text-stone-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-stone-400 mt-2 shrink-0" aria-hidden="true" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
                <SourceLinks ids={[...new Set(t.sources)]} links={t.links} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};
