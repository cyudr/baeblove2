import React, { useState } from 'react';
import { Plus, X, Milk, Baby, Moon, Sun, HeartPulse, Droplet, Scale, Thermometer, Pill, StickyNote, Utensils, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { QUICK_LOG_TAB, requestQuickLog, type QuickLogKind } from '../../lib/quickLogIntent';
import { readTimer } from '../../lib/sleepTimerStore';

export interface QuickLogItem {
  kind: QuickLogKind;
  label: string;
  icon: LucideIcon;
  /** Tile colour (background + text). */
  tone: string;
}

const TONES = {
  emerald: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200',
  sky: 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200',
  indigo: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200',
  rose: 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200',
  amber: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200',
  teal: 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200',
  stone: 'bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200',
};

/** Everything the quick log can open, in menu order. `sleepRunning` swaps Sleep for "Woke up". */
export function getQuickLogItems(sleepRunning: boolean): QuickLogItem[] {
  return [
    { kind: 'feed', label: 'Feed', icon: Milk, tone: TONES.emerald },
    { kind: 'diaper', label: 'Diaper', icon: Baby, tone: TONES.sky },
    {
      kind: 'sleep',
      label: sleepRunning ? 'Woke up' : 'Start sleep',
      icon: sleepRunning ? Sun : Moon,
      tone: TONES.indigo,
    },
    { kind: 'latch', label: 'Latch', icon: HeartPulse, tone: TONES.rose },
    { kind: 'pump', label: 'Pump', icon: Droplet, tone: TONES.rose },
    { kind: 'weight', label: 'Weight', icon: Scale, tone: TONES.amber },
    { kind: 'temperature', label: 'Temperature', icon: Thermometer, tone: TONES.amber },
    { kind: 'meal', label: 'Meal', icon: Utensils, tone: TONES.emerald },
    { kind: 'medicine', label: 'Medicine', icon: Pill, tone: TONES.teal },
    { kind: 'note', label: 'Note', icon: StickyNote, tone: TONES.stone },
  ];
}

/** Opens a quick log form: asks the owning tab for it and switches to that tab. */
export function startQuickLog(kind: QuickLogKind, navigate: (tab: string) => void) {
  requestQuickLog(kind);
  navigate(QUICK_LOG_TAB[kind]);
}

interface QuickLogButtonProps {
  onNavigate: (tab: string) => void;
  /** Opens Ask Gemini for the tab on screen; the row is hidden when not given. */
  onAskGemini?: () => void;
}

/** The + button in the same place on every tab (above the tab bar on phones). */
export const QuickLogButton: React.FC<QuickLogButtonProps> = ({ onNavigate, onAskGemini }) => {
  const { activeProfile } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [sleepRunning, setSleepRunning] = useState(false);

  if (!activeProfile || activeProfile.type === 'fetal') return null;

  const open = () => {
    setSleepRunning(readTimer(activeProfile.id) !== null);
    setIsOpen(true);
  };

  const choose = (kind: QuickLogKind) => {
    setIsOpen(false);
    startQuickLog(kind, onNavigate);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Quick log"
        title="Quick log"
        className="fixed z-40 right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 md:right-6 w-14 h-14 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 shadow-lg flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
      >
        <Plus className="w-7 h-7" />
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setIsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Quick log"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-md bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">Quick log</h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {getQuickLogItems(sleepRunning).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => choose(item.kind)}
                    className={`min-h-[4.5rem] rounded-2xl flex flex-col items-center justify-center gap-1 px-1 text-xs font-bold cursor-pointer ${item.tone}`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-center leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {onAskGemini && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onAskGemini();
                }}
                className="w-full min-h-11 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Ask Gemini about your data
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};

interface QuickLogRowProps {
  kinds: QuickLogKind[];
  onNavigate: (tab: string) => void;
}

/** A row of quick log buttons (Overview). Same forms as the + button. */
export const QuickLogRow: React.FC<QuickLogRowProps> = ({ kinds, onNavigate }) => {
  const { activeProfile } = useApp();
  const sleepRunning = readTimer(activeProfile?.id) !== null;
  const items = getQuickLogItems(sleepRunning).filter((i) => kinds.includes(i.kind));
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.kind}
            type="button"
            onClick={() => startQuickLog(item.kind, onNavigate)}
            className={`min-h-[4rem] rounded-2xl flex flex-col items-center justify-center gap-1 px-1 text-xs font-bold cursor-pointer border border-transparent hover:border-stone-300 dark:hover:border-stone-600 ${item.tone}`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-center leading-tight">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};
