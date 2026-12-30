import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ChildProfile } from '../../types';
import { X, AlertTriangle, Lock, Archive } from 'lucide-react';
import { formatDateWords } from '../../utils/formatDate';
import { verifyDeletionPassword, hasSitePassword } from '../../utils/authConfig';
import { backdropClose } from '../../utils/backdropClose';

interface DeleteProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profileToDelete: ChildProfile;
  onDeleted?: () => void;
}

/**
 * "Delete profile" archives the profile: it disappears from the app, but none of its
 * records are deleted and it can be restored in Settings, Family, Archived profiles.
 * (The file keeps its old name so the three screens that open it stay unchanged.)
 */
export const DeleteProfileModal: React.FC<DeleteProfileModalProps> = ({
  isOpen,
  onClose,
  profileToDelete,
  onDeleted,
}) => {
  const { archiveProfile, profiles } = useApp();
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  if (!isOpen) return null;

  const hasConfiguredPasswords = hasSitePassword();
  const isOnlyProfile = profiles.length <= 1;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isWorking || isOnlyProfile) return;
    setIsWorking(true);
    const verification = await verifyDeletionPassword(password);
    if (!verification.isValid) {
      setIsWorking(false);
      setErrorMsg(verification.error || 'Incorrect security password.');
      return;
    }
    const result = await archiveProfile(profileToDelete.id);
    setIsWorking(false);
    if (result.error) {
      setErrorMsg(result.error);
      return;
    }
    onClose();
    if (onDeleted) onDeleted();
  };

  const isFormReady = password.trim().length > 0 && !isOnlyProfile;

  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150" {...backdropClose(onClose)}>
      <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-700 relative transition-all">
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-white">Archive profile</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">
                Nothing is deleted. You can restore it later.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
          <div className="text-xs font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
            <span>{profileToDelete.name}</span>
            <span className="text-[0.625rem] px-1.5 py-0.5 rounded-md bg-stone-200/60 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
              {profileToDelete.type === 'baby' ? 'Baby' : 'Pregnancy'}
            </span>
          </div>
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">
            {profileToDelete.type === 'baby' ? 'Born' : 'Due'}: {formatDateWords(profileToDelete.dateOfEvent)}
          </div>
        </div>

        <p className="mt-3 text-xs text-stone-600 dark:text-stone-300 leading-snug">
          The profile disappears from the app. All of its records stay saved. To bring it back, open
          Settings, Family, Archived profiles and tap Restore.
        </p>

        {isOnlyProfile && (
          <div className="mt-3 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[0.6875rem] text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>This is the only profile. Add another profile before archiving this one.</span>
          </div>
        )}

        <form onSubmit={handleConfirm} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200 mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-stone-500" />
              <span>Security password</span>
            </label>
            <input
              type="password"
              required
              autoFocus
              disabled={isOnlyProfile}
              placeholder={hasConfiguredPasswords ? 'Enter the site password' : "Type 'DELETE'"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 disabled:opacity-60"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isFormReady || isWorking}
              className={`h-11 px-4 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all ${
                isFormReady && !isWorking
                  ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 cursor-pointer'
                  : 'bg-stone-300 dark:bg-stone-800 text-stone-500 cursor-not-allowed'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{isWorking ? 'Archiving...' : 'Archive profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
