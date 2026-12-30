import { formatDateWords } from '../../../utils/formatDate';
import { CaregiversEditor } from '../../common/CaregiversEditor';
import { FeedingStagePicker } from '../../common/FeedingStagePicker';
import { mealCardsWait, resolveFeedingStage } from '../../../lib/feedingStage';
import React from 'react';
import type {
  ChildProfile,
} from '../../../types';
import { ProfileIcon, ProfileIconPicker } from '../../common/ProfileIcon';
import {
  Check,
  ChevronRight,
  Download,
  History,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Archive,
} from 'lucide-react';

import { type SettingsSubTab } from '../settingsPages';

import {
  cardCls,
} from './settingsViewShared';

export interface SettingsFamilyPageProps {
  activeProfileId: string;
  archivedProfiles: ChildProfile[];
  exportFeedback: {
        type: 'success' | 'error';
        message: string;
    } | null;
  exportedProfileId: string | null;
  exportingProfileId: string | null;
  getProfileLine: (p: ChildProfile) => string;
  iconError: string | null;
  iconPickerProfileId: string | null;
  meals: import("../../../hooks/useCareTable").CareTableState<import("../../../types").MealRecord>;
  onOpenEditProfileModal: (profile: ChildProfile) => void;
  onOpenProfileModal: () => void;
  openProfileId: string | null;
  profiles: ChildProfile[];
  queuedExport: {
        kind: 'zip';
        profile: ChildProfile;
    } | {
        kind: 'json';
    } | null;
  requestProfileExport: (profile: ChildProfile) => void;
  restoreError: string | null;
  restoreProfile: (id: string) => Promise<{
        error?: string;
    }>;
  restoringProfileId: string | null;
  savingIconProfileId: string | null;
  setActiveProfileId: (id: string) => void;
  setBabyProfileForHistory: React.Dispatch<React.SetStateAction<ChildProfile | null>>;
  setExportFeedback: React.Dispatch<React.SetStateAction<{
        type: 'success' | 'error';
        message: string;
    } | null>>;
  setFetalProfileToGraduate: React.Dispatch<React.SetStateAction<ChildProfile | null>>;
  setIconError: React.Dispatch<React.SetStateAction<string | null>>;
  setIconPickerProfileId: React.Dispatch<React.SetStateAction<string | null>>;
  setOpenProfileId: React.Dispatch<React.SetStateAction<string | null>>;
  setProfileToDelete: React.Dispatch<React.SetStateAction<ChildProfile | null>>;
  setRestoreError: React.Dispatch<React.SetStateAction<string | null>>;
  setRestoringProfileId: React.Dispatch<React.SetStateAction<string | null>>;
  setSavingIconProfileId: React.Dispatch<React.SetStateAction<string | null>>;
  setShowArchivedProfiles: React.Dispatch<React.SetStateAction<boolean>>;
  showArchivedProfiles: boolean;
  subTab: SettingsSubTab;
  updateProfile: (id: string, updates: Partial<ChildProfile>) => Promise<{
        error?: string;
    }>;
}

/** Family (profiles) page of Settings, moved out of SettingsAndProfilesView.tsx with its code unchanged. */
export const SettingsFamilyPage: React.FC<SettingsFamilyPageProps> = ({
  activeProfileId,
  archivedProfiles,
  exportFeedback,
  exportedProfileId,
  exportingProfileId,
  getProfileLine,
  iconError,
  iconPickerProfileId,
  meals,
  onOpenEditProfileModal,
  onOpenProfileModal,
  openProfileId,
  profiles,
  queuedExport,
  requestProfileExport,
  restoreError,
  restoreProfile,
  restoringProfileId,
  savingIconProfileId,
  setActiveProfileId,
  setBabyProfileForHistory,
  setExportFeedback,
  setFetalProfileToGraduate,
  setIconError,
  setIconPickerProfileId,
  setOpenProfileId,
  setProfileToDelete,
  setRestoreError,
  setRestoringProfileId,
  setSavingIconProfileId,
  setShowArchivedProfiles,
  showArchivedProfiles,
  subTab,
  updateProfile,
}) => {
  return (
    <>
        {subTab === 'profiles' && (
          <div className="space-y-2.5">
            {exportFeedback && (
              <div
                className={`rounded-2xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                  exportFeedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{exportFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setExportFeedback(null)}
                  className="text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <CaregiversEditor />

            {profiles.map((p) => {
              const isActive = p.id === activeProfileId;
              const isOpen = openProfileId === p.id;
              const isBabyProfile = p.type === 'baby';
              const actionCls =
                'h-11 px-3 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60';
              const plainAction = `${actionCls} border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-700`;
              return (
                <section
                  key={p.id}
                  className={`${cardCls} p-3.5 space-y-3 ${isActive ? 'border-emerald-300 dark:border-emerald-800' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenProfileId(isOpen ? null : p.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center gap-3 text-left cursor-pointer"
                  >
                    <ProfileIcon profile={p} className="w-11 h-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-bold text-stone-900 dark:text-white break-words">{p.name}</span>
                        {isActive && (
                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            Active
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400 tabular-nums">{getProfileLine(p)}</span>
                      {p.attachedFetalProfileId && (
                        <span className="block text-xs text-amber-700 dark:text-amber-400 font-medium">
                          Pregnancy history attached
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div className="grid grid-cols-2 gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => setActiveProfileId(p.id)}
                          className={`${actionCls} col-span-2 border-stone-900 dark:border-stone-100 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800`}
                        >
                          <Check className="w-4 h-4" />
                          <span>Make active</span>
                        </button>
                      )}
                      <button type="button" onClick={() => onOpenEditProfileModal(p)} className={plainAction}>
                        <Pencil className="w-4 h-4" />
                        <span>Edit details</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIconError(null);
                          setIconPickerProfileId(iconPickerProfileId === p.id ? null : p.id);
                        }}
                        aria-expanded={iconPickerProfileId === p.id}
                        className={plainAction}
                      >
                        <ProfileIcon profile={p} className="w-6 h-6" />
                        <span>Change icon</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => requestProfileExport(p)}
                        disabled={exportingProfileId !== null || queuedExport !== null}
                        title={`Export all data for ${p.name} as spreadsheets in a ZIP`}
                        className={plainAction}
                      >
                        {exportingProfileId === p.id || (queuedExport?.kind === 'zip' && queuedExport.profile.id === p.id) ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : exportedProfileId === p.id ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {exportingProfileId === p.id ? 'Exporting…' : exportedProfileId === p.id ? 'Exported' : 'Export'}
                        </span>
                      </button>
                      {p.type === 'fetal' && (
                        <button type="button" onClick={() => setFetalProfileToGraduate(p)} className={plainAction}>
                          <Sparkles className="w-4 h-4" />
                          <span>Born! Move to baby</span>
                        </button>
                      )}
                      {isBabyProfile && p.attachedFetalProfileId && (
                        <button type="button" onClick={() => setBabyProfileForHistory(p)} className={plainAction}>
                          <History className="w-4 h-4" />
                          <span>In-womb history</span>
                        </button>
                      )}
                      {isBabyProfile && (() => {
                        const hasMeals = meals.records.some((r) => String(r.profile_id) === String(p.id));
                        const { stage, chosen } = resolveFeedingStage(p, hasMeals);
                        return (
                          <div className="col-span-2 space-y-1.5 pt-1">
                            <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                              Feeding stage
                            </div>
                            <FeedingStagePicker
                              stage={stage}
                              chosen={chosen}
                              onChange={(next) => void updateProfile(p.id, { feedingStage: next ?? undefined })}
                              onShowMeals={mealCardsWait(p, hasMeals) ? () => void updateProfile(p.id, { mealsEarly: true }) : undefined}
                            />
                          </div>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setProfileToDelete(p)}
                        className={`${actionCls} border-rose-200 dark:border-rose-900 bg-white dark:bg-stone-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
                      >
                        <Archive className="w-4 h-4" />
                        <span>Archive</span>
                      </button>
                    </div>
                  )}

                  {isOpen && iconPickerProfileId === p.id && (
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 p-3 space-y-2">
                      <ProfileIconPicker
                        profile={p}
                        disabled={savingIconProfileId === p.id}
                        onSelect={async (avatarIcon) => {
                          setIconError(null);
                          setSavingIconProfileId(p.id);
                          try {
                            const res = await updateProfile(p.id, { avatarIcon });
                            if (res.error) setIconError(res.error);
                          } finally {
                            setSavingIconProfileId(null);
                          }
                        }}
                      />
                      {iconError && (
                        <p className="text-xs font-medium text-rose-700 dark:text-rose-400">{iconError}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => setIconPickerProfileId(null)}
                        className="w-full h-10 rounded-xl text-sm font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
            {archivedProfiles.length > 0 && (
              <section className={`${cardCls} p-3.5 space-y-2`}>
                <button
                  type="button"
                  onClick={() => setShowArchivedProfiles((v) => !v)}
                  aria-expanded={showArchivedProfiles}
                  className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="text-sm font-bold text-stone-900 dark:text-white">
                    Archived profiles ({archivedProfiles.length})
                  </span>
                  <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    {showArchivedProfiles ? 'Hide' : 'Show'}
                  </span>
                </button>
                {showArchivedProfiles && (
                  <>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Hidden from the app. Their records are still saved.
                    </p>
                    {archivedProfiles.map((p) => (
                      <div key={p.id} className="flex items-center gap-3">
                        <ProfileIcon profile={p} className="w-9 h-9" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-stone-900 dark:text-white truncate">{p.name}</div>
                          {p.archivedAt && (
                            <div className="text-xs text-stone-500 dark:text-stone-400">
                              Archived {formatDateWords(p.archivedAt.slice(0, 10))}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={restoringProfileId === p.id}
                          onClick={async () => {
                            setRestoringProfileId(p.id);
                            const result = await restoreProfile(p.id);
                            setRestoringProfileId(null);
                            if (result.error) setRestoreError(result.error);
                            else setRestoreError(null);
                          }}
                          className="h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer disabled:opacity-60"
                        >
                          {restoringProfileId === p.id ? 'Restoring...' : 'Restore'}
                        </button>
                      </div>
                    ))}
                    {restoreError && (
                      <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">{restoreError}</p>
                    )}
                  </>
                )}
              </section>
            )}

            <button
              type="button"
              onClick={onOpenProfileModal}
              className="w-full h-13 rounded-3xl border-2 border-dashed border-stone-300 dark:border-stone-700 text-sm font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-900 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add a baby or pregnancy</span>
            </button>
            <p className="px-1 text-xs text-stone-500 dark:text-stone-400">
              Tap a profile for its actions. Make active switches every tab to that child. Delete always asks for
              confirmation first.
            </p>
          </div>
        )}
    </>
  );
};
