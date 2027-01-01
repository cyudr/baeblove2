import React from 'react';
import { Sparkles } from 'lucide-react';

interface TabHeaderProps {
  title: string;
  /** Child name and age line. */
  subtitle?: React.ReactNode;
  /** Tool buttons (neutral style, see TAB_TOOL_BUTTON), shown before Ask Gemini. */
  tools?: React.ReactNode;
  onAskGemini?: () => void;
  geminiLabel?: string;
  /** The tab's sub tabs, in a row under the title. */
  subTabs?: React.ReactNode;
}

/** Neutral tool button for tab headers (Schedule, Freshness): icon in the kind colour, text in stone. On phones show the icon only (label in aria-label/title) so the name and age stay on one line. */
export const TAB_TOOL_BUTTON =
  'h-11 min-w-11 px-3 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer';

/**
 * One header for the logging tabs (harmonisation H1): black title, name and age under it,
 * neutral tool buttons, and Ask Gemini as the round button on the right.
 */
export const TabHeader: React.FC<TabHeaderProps> = ({ title, subtitle, tools, onAskGemini, geminiLabel, subTabs }) => (
  <div className="space-y-3">
  <div className="flex items-center gap-2 px-1 pt-1">
    <div className="min-w-0 flex-1">
      <h2 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">{title}</h2>
      {subtitle && <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 break-words">{subtitle}</p>}
    </div>
    {tools}
    {onAskGemini && (
      <button
        type="button"
        onClick={onAskGemini}
        aria-label={geminiLabel ?? `Ask Gemini about ${title.toLowerCase()}`}
        title="Ask Gemini"
        className="w-11 h-11 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <Sparkles className="w-4.5 h-4.5" />
      </button>
    )}
  </div>
  {subTabs}
  </div>
);
