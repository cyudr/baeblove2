import React from 'react';

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes before now offered as one-tap times (round 3 review, P4). */
const CHOICES: Array<{ min: number; label: string }> = [
  { min: 0, label: 'Now' },
  { min: 15, label: '15 min ago' },
  { min: 30, label: '30 min ago' },
  { min: 60, label: '1 h ago' },
];

interface TimeShortcutsProps {
  /** Receives the local date (yyyy-mm-dd) and time (hh:mm) of the choice. */
  onPick: (date: string, time: string) => void;
}

/** One-tap chips under a form's date and time: Now, 15 min ago, 30 min ago, 1 h ago. */
export const TimeShortcuts: React.FC<TimeShortcutsProps> = ({ onPick }) => (
  <div role="group" aria-label="Quick time" className="flex flex-wrap gap-1.5">
    {CHOICES.map((c) => (
      <button
        key={c.min}
        type="button"
        onClick={() => {
          const d = new Date(Date.now() - c.min * 60_000);
          onPick(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
        }}
        className="h-8 px-2.5 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
      >
        {c.label}
      </button>
    ))}
  </div>
);
