import React, { useMemo, useState } from 'react';
import { AlertCircle, ExternalLink, Trash2, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { useAutoFoldTimer } from '../../../hooks/useAutoFoldTimer';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { listSongLabels, sameSongLabels } from '../../../lib/songLabels';
import type { SongRecord } from '../../../types';
import { parseSongUrl } from '../../../utils/songUrlParser';
import { CaregiverChips } from '../../common/CaregiverChips';
import { addTypedLabels, SongLabelsField } from './SongLabelsField';

interface SongFormSheetProps {
  /** The song to edit, or null to add one. */
  song: SongRecord | null;
  onClose: () => void;
  /** Called after a save or delete; `isWarning` when part of it was not saved. */
  onDone: (message: string, isWarning?: boolean) => void;
}

const FIELD_LABEL = 'block text-xs font-bold text-stone-700 dark:text-stone-300';
const FIELD_INPUT =
  'w-full h-10 px-3 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

/** Add or edit a song. Mounted only while open, so it always starts from the song's saved values. */
export const SongFormSheet: React.FC<SongFormSheetProps> = ({ song, onClose, onDone }) => {
  const { activeSongs, addSongRecord, editSongRecord, removeSongRecord } = useApp();
  const defaults = APP_CONFIG.songs;

  const [songName, setSongName] = useState(song?.songName ?? '');
  const [songURL, setSongURL] = useState(song?.songURL ?? '');
  const [labels, setLabels] = useState<string[]>(song?.labels ?? []);
  const [labelDraft, setLabelDraft] = useState('');
  const [loggedBy, setLoggedBy] = useState(song?.name ?? defaults.defaultLoggedBy);
  const [remark, setRemark] = useState(song?.remark ?? '');
  const [volume, setVolume] = useState(song?.volume ?? defaults.defaultPlayerSettings.volume);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { resetAutoFoldTimer } = useAutoFoldTimer(true, onClose);

  const parsedUrl = useMemo(() => (songURL.trim() ? parseSongUrl(songURL) : null), [songURL]);
  const knownLabels = useMemo(() => listSongLabels(activeSongs).map((l) => l.label), [activeSongs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!songName.trim()) {
      setFormError('Please enter a song name.');
      return;
    }
    if (!parsedUrl?.isValid) {
      setFormError(parsedUrl?.error || 'Please enter a valid song link.');
      return;
    }
    const finalLabels = addTypedLabels(labels, labelDraft, knownLabels);
    const labelsChanged = !sameSongLabels(finalLabels, song?.labels ?? []);
    const values = {
      songName: songName.trim(),
      songURL: parsedUrl.normalizedUrl,
      name: loggedBy.trim() || defaults.defaultLoggedBy,
      remark: remark.trim() || null,
      volume,
      ...(labelsChanged ? { labels: finalLabels } : {}),
    };
    setFormError(null);
    setIsSaving(true);
    try {
      const res = song ? await editSongRecord(song.id, values) : await addSongRecord(values);
      if (res.error) {
        setFormError(res.error);
        return;
      }
      if (res.warning) onDone(res.warning, true);
      else onDone(song ? 'Song updated.' : 'Song added to your lullabies.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!song) return;
    const title = song.songName || 'this song';
    if (!(await confirmDelete(`song "${title}"`))) return;
    const res = await removeSongRecord(song.id);
    if (res.error) setFormError(res.error);
    else onDone(`Removed "${title}".`);
  };

  const title = song ? 'Edit song' : 'Add a song';
  return (
    <div
      className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-stone-950/45 cursor-default"
      />
      <div
        onInput={resetAutoFoldTimer}
        onFocusCapture={resetAutoFoldTimer}
        onPointerDownCapture={resetAutoFoldTimer}
        className="bae-panel relative w-full max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2 pb-3">
          <h3 className="text-lg font-bold text-stone-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="song-custom-name" className={FIELD_LABEL}>
              Song name
            </label>
            <input
              id="song-custom-name"
              type="text"
              value={songName}
              onChange={(e) => setSongName(e.target.value)}
              placeholder="e.g. Brahms Lullaby"
              maxLength={100}
              className={FIELD_INPUT}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="song-url-input" className={FIELD_LABEL}>
                Link
              </label>
              {parsedUrl &&
                (parsedUrl.isValid && parsedUrl.normalizedUrl ? (
                  <a
                    href={parsedUrl.normalizedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    <span>Open in {parsedUrl.label}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {parsedUrl.label}
                  </span>
                ))}
            </div>
            <input
              id="song-url-input"
              type="url"
              value={songURL}
              onChange={(e) => setSongURL(e.target.value)}
              placeholder="YouTube, Spotify, SoundCloud, Vimeo or audio link"
              className={FIELD_INPUT}
            />
          </div>

          <SongLabelsField
            labels={labels}
            onChange={setLabels}
            draft={labelDraft}
            onDraftChange={setLabelDraft}
            knownLabels={knownLabels}
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="song-volume-input" className={FIELD_LABEL}>
                Volume
              </label>
              <span className="text-xs font-bold font-mono tabular-nums text-stone-700 dark:text-stone-200">
                {volume}%
              </span>
            </div>
            <input
              id="song-volume-input"
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="block w-full h-8 accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <span className={FIELD_LABEL}>Caregiver</span>
            <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
          </div>

          <div className="space-y-1">
            <label htmlFor="song-remark" className={FIELD_LABEL}>
              Note (optional)
            </label>
            <input
              id="song-remark"
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="e.g. Helps baby settle at night"
              maxLength={200}
              className={FIELD_INPUT}
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-12 rounded-2xl text-sm font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? 'Saving…' : song ? 'Save changes' : 'Add song'}
          </button>
          {song && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="w-full h-10 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete song</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
