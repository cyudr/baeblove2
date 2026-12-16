import React, { useState } from 'react';
import { Plus, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';

/**
 * Settings, Family: the caregiver names offered as one-tap chips on every log form.
 * Saved for the whole family (entries row `setting:caregivers`). Removing a name does not
 * change entries already logged with it.
 */
export const CaregiversEditor: React.FC = () => {
  const { caregivers, updateCaregivers } = useApp();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const max = APP_CONFIG.ui.caregiverMaxCount;

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (caregivers.some((c) => c.toLowerCase() === name.toLowerCase())) {
      setError(`${name} is already on the list.`);
      return;
    }
    if (caregivers.length >= max) {
      setError(`The list holds up to ${max} names. Remove one first.`);
      return;
    }
    updateCaregivers([...caregivers, name]);
    setDraft('');
    setError(null);
  };

  const remove = (name: string) => {
    if (caregivers.length <= 1) {
      setError('Keep at least one caregiver.');
      return;
    }
    updateCaregivers(caregivers.filter((c) => c !== name));
    setError(null);
  };

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3">
      <div>
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
          <Users className="w-3.5 h-3.5" />
          Caregivers
        </h3>
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
          These names appear as one-tap choices on every log form. Removing a name keeps the entries already
          logged with it.
        </p>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {caregivers.map((name) => (
          <li
            key={name}
            className="h-11 pl-3.5 pr-1 rounded-full border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1"
          >
            <span className="break-all">{name}</span>
            <button
              type="button"
              onClick={() => remove(name)}
              aria-label={`Remove ${name}`}
              className="w-9 h-9 rounded-full flex items-center justify-center text-stone-500 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          maxLength={APP_CONFIG.ui.caregiverMaxLength}
          placeholder="Add a name, for example Grandma"
          aria-label="New caregiver name"
          className="flex-1 min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="h-11 px-4 rounded-xl text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </form>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </section>
  );
};
