import React from 'react';
import { APP_CONFIG } from '../../appConfig';

/** How the stool was, under the stool colour in every form that logs a diaper. Tapping the picked one clears it. */
export const StoolTextureChips: React.FC<{ value: string; onChange: (id: string) => void }> = ({ value, onChange }) => (
  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
    How the stool was
    <div className="mt-1 grid grid-cols-5 gap-1.5" role="group" aria-label="How the stool was">
      {APP_CONFIG.diaper.stoolTextures.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={value === t.id}
          onClick={() => onChange(value === t.id ? '' : t.id)}
          className={`min-w-0 h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
            value === t.id
              ? 'bg-sky-700 text-white border-sky-700'
              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  </div>
);

/** The chips show once the diaper holds stool. */
export const holdsStool = (diaper: string, stool: string): boolean =>
  Boolean(stool.trim()) || diaper === 'Dirty' || diaper === 'Mixed';
