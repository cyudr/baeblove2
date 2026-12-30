import React, { useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { photoKey, removePhoto, savePhoto, useProfilePhotos } from '../../lib/photoClient';
import { backdropClose } from '../../utils/backdropClose';

interface EntryPhotoProps {
  profileId: string;
  /** Names the entry, for example `w-<wish id>`, `n-<note id>`, `m-<milestone id>`. */
  entryKey: string;
  /** Used in the picture's description, for example the entry text. */
  label: string;
}

/**
 * The photo of one Journal entry: a thumbnail that opens larger, or an "Add photo" button.
 * Shows nothing until photos are set up on the server.
 */
export const EntryPhoto: React.FC<EntryPhotoProps> = ({ profileId, entryKey, label }) => {
  const photos = useProfilePhotos(profileId);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (photos.configured !== true) return null;
  const url = photos.urls[photoKey(entryKey)];

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(await savePhoto(profileId, entryKey, file));
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    const err = await removePhoto(profileId, entryKey);
    setError(err);
    setBusy(false);
    setConfirmRemove(false);
    if (!err) setOpen(false);
  };

  const closePhoto = () => {
    setOpen(false);
    setConfirmRemove(false);
  };

  return (
    <div className="space-y-1">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e)} />
      {url ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open photo"
          className="block w-full overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800 cursor-pointer"
        >
          <img src={url} alt={`Photo: ${label}`} loading="lazy" className="w-full max-h-56 object-cover" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="min-h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer disabled:opacity-60"
        >
          <Camera className="w-3.5 h-3.5" />
          {busy ? 'Saving photo' : 'Add photo'}
        </button>
      )}
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}

      {open && url && (
        <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/70 dark:bg-black/80" {...backdropClose(closePhoto)}>
          <div
            role="dialog"
            aria-label="Photo"
            className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-4 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="min-w-0 truncate text-sm font-bold text-stone-900 dark:text-white">{label}</h3>
              <button
                type="button"
                onClick={closePhoto}
                aria-label="Close"
                className="bae-close text-stone-500 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img src={url} alt={`Photo: ${label}`} className="w-full rounded-2xl" />
            {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
            <div className="flex items-center justify-end gap-2">
              {confirmRemove ? (
                <>
                  <span className="mr-auto text-xs text-stone-600 dark:text-stone-300">Remove this photo for good?</span>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="min-h-10 px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-300 cursor-pointer"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove()}
                    disabled={busy}
                    className="min-h-10 px-3 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Removing' : 'Remove'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(true)}
                    className="min-h-10 px-3 rounded-xl text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => input.current?.click()}
                    disabled={busy}
                    className="min-h-10 px-3 rounded-xl text-xs font-bold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Saving photo' : 'Replace photo'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
