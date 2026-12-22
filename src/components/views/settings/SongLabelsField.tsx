import React from 'react';
import { Plus, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { normalizeSongLabels, songLabelKey } from '../../../lib/songLabels';

interface SongLabelsFieldProps {
  labels: string[];
  onChange: (labels: string[]) => void;
  /** Text being typed. Kept by the form, so a label left in the box is saved too. */
  draft: string;
  onDraftChange: (draft: string) => void;
  /** Labels already used on other songs, offered first. */
  knownLabels: string[];
}

/** Song form: up to 5 labels, picked from chips or typed. */
export const SongLabelsField: React.FC<SongLabelsFieldProps> = ({
  labels,
  onChange,
  draft,
  onDraftChange,
  knownLabels,
}) => {
  const max = APP_CONFIG.songs.maxLabelsPerSong;
  const isFull = labels.length >= max;
  const picked = new Set(labels.map(songLabelKey));
  const suggestions = [...knownLabels, ...APP_CONFIG.songs.labelSuggestions].filter(
    (label, i, all) =>
      !picked.has(songLabelKey(label)) &&
      all.findIndex((l) => songLabelKey(l) === songLabelKey(label)) === i
  );

  const addDraft = () => {
    onChange(addTypedLabels(labels, draft, knownLabels));
    onDraftChange('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-stone-300">
        <label htmlFor="song-label-input">Labels</label>
        <span className="font-medium font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {labels.length} of {max}
        </span>
      </div>

      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {labels.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => onChange(labels.filter((l) => l !== label))}
              aria-label={`Remove label ${label}`}
              className="h-9 pl-3 pr-2 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{label}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
      )}

      {isFull ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          That is the most a song can have. Tap a label to remove it.
        </p>
      ) : (
        <>
          <div className="flex gap-1.5">
            <input
              id="song-label-input"
              type="text"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addDraft();
                }
              }}
              placeholder="Type a new label"
              maxLength={APP_CONFIG.songs.maxLabelLength}
              className="flex-1 min-w-0 h-10 px-3 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              type="button"
              onClick={addDraft}
              disabled={!draft.trim()}
              aria-label="Add label"
              className="w-10 h-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {suggestions.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onChange(normalizeSongLabels([...labels, label]))}
                  className="h-9 px-3 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-300 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/** Adds typed text to the labels, keeping the spelling of a label that other songs already use. */
export function addTypedLabels(labels: string[], typed: string, knownLabels: string[]): string[] {
  const spelled = typed
    .split(',')
    .map((t) => knownLabels.find((k) => songLabelKey(k) === songLabelKey(t)) ?? t);
  return normalizeSongLabels([...labels, ...spelled]);
}
