import React, { useId } from 'react';
import { Bell, Check, ChevronDown, Plus } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { NCIS_VACCINES, doseText, type VaccineTag } from '../../../data/sgImmunisationSchedule';
import type { Group, ScheduleItem } from '../../../lib/immunisationSchedule';

export const longDate = (date: string | null) =>
  date
    ? new Date(`${date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

/** One date, or a from-to window. */
export const dateSpan = (from: string | null, to: string | null) =>
  from && to && to > from ? `${longDate(from)} to ${longDate(to)}` : longDate(from);

const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase();

export const vaccineName = (code: string) => NCIS_VACCINES.find((v) => v.code === code)?.name ?? code;

/** "MMR · Dose 1", or only the name when no dose was entered. */
export const vaccineLabel = (i: ScheduleItem) =>
  `${i.dose.vaccine}${i.dose.dose ? ` · ${doseText(i.dose.dose)}` : ''}`;

const TAG_TONES: Record<VaccineTag, string> = {
  required: 'bg-sky-700 border-sky-700 text-white',
  recommended: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200',
  optional: 'border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300',
};

export const VaccineTagChip: React.FC<{ tag: VaccineTag }> = ({ tag }) => (
  <span
    className={`inline-block shrink-0 px-1.5 rounded-full border text-[0.625rem] leading-4 font-semibold ${TAG_TONES[tag]}`}
  >
    {APP_CONFIG.immunisation.tags.find((t) => t.value === tag)?.label ?? tag}
  </span>
);

function statusOf(g: Group, isNext: boolean, todayStr: string): { text: string; tone: string } {
  if (g.allGiven) return { text: 'Given', tone: 'text-emerald-700 dark:text-emerald-300' };
  if (g.openNeeded === 0 && !isNext) return { text: 'Optional left', tone: 'text-stone-500 dark:text-stone-400' };
  if (!g.nextDue) return { text: 'Not recorded', tone: 'text-stone-500 dark:text-stone-400' };
  if (g.nextDue <= todayStr) return { text: 'Not recorded yet', tone: 'text-amber-700 dark:text-amber-300' };
  return { text: `About ${dateSpan(g.nextDue, g.nextDueTo)}`, tone: 'text-stone-600 dark:text-stone-300' };
}

interface VaccineStageProps {
  group: Group;
  /** The next stage is highlighted and opens by itself. */
  isNext: boolean;
  open: boolean;
  todayStr: string;
  onToggle: () => void;
  onOpenItem: (item: ScheduleItem) => void;
  onMarkGiven: () => void;
  onRemind: () => void;
  onAdd: () => void;
}

/** One stage of the Vaccines card ("6 months"): a header that folds, its doses and its buttons. */
export const VaccineStage: React.FC<VaccineStageProps> = ({
  group,
  isNext,
  open,
  todayStr,
  onToggle,
  onOpenItem,
  onMarkGiven,
  onRemind,
  onAdd,
}) => {
  const bodyId = useId();
  const status = statusOf(group, isNext, todayStr);
  const quietButton =
    'min-h-10 px-3 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center gap-1 cursor-pointer';
  return (
    <section
      data-vaccine-stage={group.slot.id}
      className={`rounded-2xl border ${
        isNext
          ? 'border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30'
          : 'border-stone-200 dark:border-stone-800'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="w-full min-h-12 px-3 py-1.5 flex items-center gap-2 text-left cursor-pointer"
      >
        <span className="min-w-0 flex-1">
          {isNext && (
            <span className="block text-[0.6875rem] font-semibold text-sky-800 dark:text-sky-200">
              Next on the schedule
            </span>
          )}
          <span className="block text-sm font-bold text-stone-900 dark:text-white">{group.slot.label}</span>
          {!open && (
            <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
              {[...new Set(group.items.map((i) => i.dose.vaccine))].join(', ')}
            </span>
          )}
        </span>
        <span className={`max-w-[50%] text-right text-[0.6875rem] font-semibold ${status.tone}`}>{status.text}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id={bodyId} className="px-1 pb-2 space-y-2">
          <ul className="space-y-0.5">
            {group.items.map((i) => (
              <li key={i.isOwn && i.record ? `own-${i.record.id}` : `${i.dose.vaccine}-${i.dose.dose}`}>
                <button
                  type="button"
                  onClick={() => onOpenItem(i)}
                  className="w-full min-h-11 px-2 py-1 rounded-xl flex items-center gap-2 text-left hover:bg-stone-100/70 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center border ${
                      i.givenDate
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-stone-300 dark:border-stone-600'
                    }`}
                    aria-hidden="true"
                  >
                    {i.givenDate && <Check className="w-3 h-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="min-w-0 text-xs font-bold text-stone-900 dark:text-white break-words">
                        {vaccineLabel(i)}
                        {i.dose.femalesOnly ? ' (females)' : ''}
                      </span>
                      <VaccineTagChip tag={i.tag} />
                    </span>
                    <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      {i.isOwn ? 'Added by you' : vaccineName(i.dose.vaccine)}
                      {!i.isOwn && i.givenDate && i.record && !same(i.record.vaccine, i.dose.vaccine)
                        ? ` · given as ${i.record.vaccine}`
                        : ''}
                    </span>
                  </span>
                  <span className="max-w-[40%] text-[0.6875rem] text-right text-stone-600 dark:text-stone-300 shrink-0">
                    {i.givenDate ? (
                      <>
                        Given <span className="font-mono tabular-nums">{longDate(i.givenDate)}</span>
                      </>
                    ) : i.dueIsOwn ? (
                      <>
                        Your date <span className="font-mono tabular-nums">{dateSpan(i.dueDate, i.dueDateTo)}</span>
                      </>
                    ) : (
                      'Tap to record'
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="px-2 flex flex-wrap gap-2">
            {!group.allGiven && (
              <button
                type="button"
                onClick={onMarkGiven}
                className="min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Mark as given
              </button>
            )}
            {group.nextDue && (
              <button type="button" onClick={onRemind} className={quietButton}>
                <Bell className="w-3.5 h-3.5" />
                Set a reminder
              </button>
            )}
            <button type="button" onClick={onAdd} className={quietButton}>
              <Plus className="w-3.5 h-3.5" />
              Add vaccine
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
