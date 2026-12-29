import React, { useEffect, useState } from 'react';
import { Plus, X, Scale, Thermometer, Sparkles } from 'lucide-react';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { QUICK_LOG_TAB, requestQuickLog, type QuickLogKind } from '../../lib/quickLogIntent';
import { useLongPress } from '../../hooks/useLongPress';

export interface QuickLogItem {
  kind: QuickLogKind;
  label: string;
  icon: LucideIcon;
  /** Tile colour (background + text). */
  tone: string;
}

/** Tile colour from the kind's shared style, so a kind looks the same in every tab. */
const tone = (kind: DataKind) => DATA_KINDS[kind].solid;

/**
 * Everything the quick log can open, in menu order (Routine kinds first, in the Routine form's order).
 * Sleep logs a past sleep (owner, Dec 18 2026); the sleep timer stays on the Routine Sleep card.
 */
export function getQuickLogItems(): QuickLogItem[] {
  return [
    // Feed = milk and meals; the Routine form's Milk / Meal / Both switch picks the part.
    { kind: 'feed', label: 'Feed', icon: DATA_KINDS.feed.icon, tone: tone('feed') },
    { kind: 'diaper', label: 'Diaper', icon: DATA_KINDS.diaper.icon, tone: tone('diaper') },
    { kind: 'sleep-past', label: 'Sleep', icon: DATA_KINDS.sleep.icon, tone: tone('sleep') },
    { kind: 'bath', label: 'Bath', icon: DATA_KINDS.bath.icon, tone: tone('bath') },
    { kind: 'activity', label: 'Activity', icon: DATA_KINDS.activity.icon, tone: tone('activity') },
    { kind: 'fussy', label: 'Fussy', icon: DATA_KINDS.fussy.icon, tone: tone('fussy') },
    { kind: 'medicine', label: 'Medicine', icon: DATA_KINDS.medicine.icon, tone: tone('medicine') },
    { kind: 'latch', label: 'Latch', icon: DATA_KINDS.latch.icon, tone: tone('latch') },
    { kind: 'pump', label: 'Pump', icon: DATA_KINDS.pump.icon, tone: tone('pump') },
    { kind: 'weight', label: 'Measure', icon: Scale, tone: tone('growth') },
    { kind: 'temperature', label: 'Temperature', icon: Thermometer, tone: tone('growth') },
    { kind: 'note', label: 'Note', icon: DATA_KINDS.note.icon, tone: tone('note') },
  ];
}

/** Opens a quick log form: asks the owning tab for it and switches to that tab. */
export function startQuickLog(kind: QuickLogKind, navigate: (tab: string) => void) {
  requestQuickLog(kind);
  navigate(QUICK_LOG_TAB[kind]);
}

interface QuickLogButtonProps {
  onNavigate: (tab: string) => void;
  /** Tab on screen. On Routine, Sleep starts the sleep timer instead of logging a past sleep. */
  activeTab?: string;
  /** Opens Ask Gemini for the tab on screen; the row is hidden when not given. */
  onAskGemini?: () => void;
}

/**
 * True while a tab's own log tiles (marked `data-log-tiles`) are on screen: the + button then
 * steps aside, since the tiles do the same job and it would cover them (round 3 review, U12).
 */
function useLogTilesOnScreen(): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const vh = window.innerHeight;
      const visible = Array.from(document.querySelectorAll<HTMLElement>('[data-log-tiles]')).some((el) => {
        if (el.closest('.bae-overlay')) return false;
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.bottom > 0 && r.top < vh;
      });
      setOnScreen(visible);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    check();
    // Capture: the app scrolls inside its own area, and scroll events do not bubble up to the window.
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    // Tab switches and folds change the page without scrolling: check soon after any tap,
    // and every so often for anything else.
    const onTap = () => window.setTimeout(schedule, 120);
    document.addEventListener('click', onTap, true);
    const id = window.setInterval(check, 800);
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      document.removeEventListener('click', onTap, true);
      window.clearInterval(id);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return onScreen;
}

/** The + button in the same place on every tab (above the tab bar on phones). */
export const QuickLogButton: React.FC<QuickLogButtonProps> = ({ onNavigate, activeTab, onAskGemini }) => {
  const { activeProfile } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const tilesOnScreen = useLogTilesOnScreen();

  if (!activeProfile || activeProfile.type === 'fetal') return null;

  const open = () => setIsOpen(true);

  const choose = (kind: QuickLogKind) => {
    setIsOpen(false);
    // On the Routine tab, Sleep starts a sleep (or opens "Woke up" while one runs), like its Sleep tile (owner, Dec 20 2026).
    startQuickLog(kind === 'sleep-past' && activeTab === 'routine' ? 'sleep' : kind, onNavigate);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Quick log"
        title="Quick log"
        aria-hidden={tilesOnScreen || undefined}
        tabIndex={tilesOnScreen ? -1 : undefined}
        className={`fixed z-40 right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 md:right-6 w-14 h-14 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 shadow-lg flex items-center justify-center cursor-pointer hover:scale-105 transition-[transform,opacity] ${
          tilesOnScreen ? 'opacity-0 pointer-events-none scale-75' : 'opacity-100'
        }`}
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
              {getQuickLogItems().map((item) => {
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

/** Data kind whose solid colour a quick log tile takes (same tiles as Routine, Nursing and Growth). */
const ROW_KIND: Partial<Record<QuickLogKind, DataKind>> = {
  feed: 'feed',
  meal: 'meal',
  diaper: 'diaper',
  sleep: 'sleep',
  'sleep-past': 'sleep',
  bath: 'bath',
  activity: 'activity',
  fussy: 'fussy',
  medicine: 'medicine',
  latch: 'latch',
  pump: 'pump',
  weight: 'growth',
  temperature: 'growth',
  visit: 'visit',
  immunisation: 'immunisation',
  note: 'note',
};

/** A row of quick log tiles (Overview), styled like each tab's log tiles. Same forms as the + button. */
export const QuickLogRow: React.FC<QuickLogRowProps> = ({ kinds, onNavigate }) => {
  const items = getQuickLogItems().filter((i) => kinds.includes(i.kind));
  return (
    <div data-log-tiles className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => (
        <QuickLogTile key={item.kind} item={item} onNavigate={onNavigate} />
      ))}
    </div>
  );
};

/** Feed and Diaper repeat the last entry on a long press; the other tiles only open their form. */
const REPEATABLE: QuickLogKind[] = ['feed', 'diaper'];

const QuickLogTile: React.FC<{ item: QuickLogItem; onNavigate: (tab: string) => void }> = ({ item, onNavigate }) => {
  const Icon = item.icon;
  const press = useLongPress(
    REPEATABLE.includes(item.kind)
      ? () => {
          requestQuickLog(item.kind, { repeat: true });
          onNavigate(QUICK_LOG_TAB[item.kind]);
        }
      : undefined,
    () => startQuickLog(item.kind, onNavigate)
  );
  return (
    <button
      type="button"
      {...press}
      title={REPEATABLE.includes(item.kind) ? 'Tap to log. Press and hold to repeat the last entry.' : undefined}
      className={`h-[4.5rem] min-w-0 select-none rounded-2xl border flex flex-col items-center justify-center gap-1 px-1 text-sm font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${DATA_KINDS[ROW_KIND[item.kind] ?? 'note'].solid}`}
    >
      <Icon className="w-5 h-5" />
      <span className="text-center leading-tight">{item.label}</span>
    </button>
  );
};
