import React from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { ChildProfile } from '../../types';
import {
  AUTO_PROFILE_ICON,
  FALLBACK_PROFILE_ICON_ID,
  PROFILE_ICON_SETS,
  getChineseZodiacForDate,
  isPresetProfileIcon,
  resolveProfileIcon,
} from '../../data/profileIcons';
import { ProfileIconArt } from './profileIconArt';

type IconProfile = Pick<ChildProfile, 'avatarIcon' | 'dateOfEvent' | 'type'>;

/**
 * The profile's chosen illustrated icon (or its automatic Chinese zodiac animal).
 * Size it with w-/h- classes; the artwork includes its own rounded tile.
 */
export function ProfileIcon({ profile, className = 'w-6 h-6' }: { profile: IconProfile; className?: string }) {
  const icon = resolveProfileIcon(profile);
  return (
    <ProfileIconArt
      id={icon?.id ?? FALLBACK_PROFILE_ICON_ID}
      title={icon?.label ?? 'Profile'}
      className={`shrink-0 ${className}`}
    />
  );
}

/** Grid of preset icons plus an "Automatic" choice. Calls onSelect with the value to store. */
export function ProfileIconPicker({
  profile,
  onSelect,
  disabled,
}: {
  profile: IconProfile;
  onSelect: (avatarIcon: string) => void;
  disabled?: boolean;
}) {
  const isAuto = !isPresetProfileIcon(profile.avatarIcon);
  const autoIcon = getChineseZodiacForDate(profile.dateOfEvent);
  const dateWord = profile.type === 'fetal' ? 'due date' : 'birth date';

  const tileCls = (selected: boolean) =>
    `rounded-2xl p-0.5 transition-transform cursor-pointer disabled:opacity-60 hover:scale-105 ${
      selected ? 'ring-[0.1875rem] ring-emerald-500' : 'ring-0'
    }`;

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(AUTO_PROFILE_ICON)}
        aria-pressed={isAuto}
        className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-left cursor-pointer disabled:opacity-60 ${
          isAuto
            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50'
            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800'
        }`}
      >
        <ProfileIconArt id={autoIcon?.id ?? FALLBACK_PROFILE_ICON_ID} className="w-10 h-10 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 text-sm font-bold text-stone-900 dark:text-white">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Automatic
          </span>
          <span className="block text-xs text-stone-500 dark:text-stone-400">
            {autoIcon
              ? `Year of the ${autoIcon.label}, from the ${dateWord} (Lunar New Year boundary)`
              : `Chinese zodiac animal from the ${dateWord}`}
          </span>
        </span>
        {isAuto && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
      </button>

      {PROFILE_ICON_SETS.map((set) => (
        <div key={set.id} className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {set.title}
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {set.icons.map((icon) => {
              const selected = profile.avatarIcon === icon.id;
              return (
                <button
                  key={icon.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(icon.id)}
                  aria-pressed={selected}
                  aria-label={icon.label}
                  title={icon.hint ? `${icon.label} (${icon.hint})` : icon.label}
                  className={tileCls(selected)}
                >
                  <ProfileIconArt id={icon.id} className="w-full h-auto block" />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
