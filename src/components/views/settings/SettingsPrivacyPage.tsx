import React from 'react';
import { AccountCard } from './AccountCard';
import { isSignInRequired } from '../../../lib/authSession';
import {
  Lock,
  Unlock,
} from 'lucide-react';

import { type SettingsSubTab } from '../settingsPages';

import {
  cardCls,
} from './settingsViewShared';

export interface SettingsPrivacyPageProps {
  darkBtn: string;
  isEditUnlocked: boolean;
  isPasswordProtected: boolean;
  lockEditing: () => void;
  onLockPortal: (() => void) | undefined;
  onSignOut: (() => void) | undefined;
  setIsUnlockEditModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  signedInEmail: string | null;
  subTab: SettingsSubTab;
  subtleBtn: string;
}

/** Privacy and lock page of Settings, moved out of SettingsAndProfilesView.tsx with its code unchanged. */
export const SettingsPrivacyPage: React.FC<SettingsPrivacyPageProps> = ({
  darkBtn,
  isEditUnlocked,
  isPasswordProtected,
  lockEditing,
  onLockPortal,
  onSignOut,
  setIsUnlockEditModalOpen,
  signedInEmail,
  subTab,
  subtleBtn,
}) => {
  return (
    <>
        {subTab === 'security' && (
          <div className="space-y-3">
            <section
              className={`rounded-3xl border p-4 space-y-2.5 ${
                isEditUnlocked
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900'
              }`}
            >
              <div
                className={`text-xs font-bold ${
                  isEditUnlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                Editing past records
              </div>
              <div className="text-xl font-bold text-stone-900 dark:text-white">
                {isEditUnlocked ? 'Unlocked on this device' : 'Locked'}
              </div>
              <p className="text-sm text-stone-700 dark:text-stone-300">
                {isEditUnlocked
                  ? 'Anyone using this device can edit or delete earlier growth, routine and note records until you lock it again.'
                  : 'New logs can be added freely. Editing earlier records asks for confirmation first.'}
              </p>
              <button
                type="button"
                onClick={isEditUnlocked ? lockEditing : () => setIsUnlockEditModalOpen(true)}
                className={`${darkBtn} w-full`}
              >
                {isEditUnlocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                <span>{isEditUnlocked ? 'Lock now' : 'Unlock editing'}</span>
              </button>
            </section>

            {signedInEmail !== null && onSignOut && (
              <AccountCard email={signedInEmail} onSignOut={onSignOut} cardCls={cardCls} subtleBtn={subtleBtn} darkBtn={darkBtn} />
            )}

            <section className={`${cardCls} px-4 divide-y divide-stone-100 dark:divide-stone-800`}>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Site password</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {isSignInRequired
                      ? isPasswordProtected
                        ? 'This device was opened with the site password. Lock now to show the sign-in screen again.'
                        : 'A second way in, shown below the email sign-in.'
                      : isPasswordProtected
                        ? 'Asks for the password before the app opens. Lock now to ask again on this device.'
                        : 'Off for this site, so the app opens without a password.'}
                  </div>
                </div>
                {isPasswordProtected && onLockPortal ? (
                  <button type="button" onClick={onLockPortal} className={`${subtleBtn} shrink-0`}>
                    <Lock className="w-4 h-4" />
                    <span>Lock now</span>
                  </button>
                ) : (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 shrink-0">
                    {isSignInRequired ? 'Available' : 'Off'}
                  </span>
                )}
              </div>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Deleting a profile</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">Always asks for confirmation first</div>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                  Protected
                </span>
              </div>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Where data is kept</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Logs sync to the cloud database. Display choices stay on this device.
                  </div>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                  Cloud
                </span>
              </div>
            </section>
          </div>
        )}
    </>
  );
};
