import React from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { ChildProfile } from '../../types';
import {
  AUTO_PROFILE_ICON,
  PROFILE_ICON_SETS,
  getChineseZodiacForDate,
  isPresetProfileIcon,
  resolveProfileIcon,
} from '../../data/profileIcons';

type IconProfile = Pick<ChildProfile, 'avatarIcon' | 'dateOfEvent' | 'type'>;

/**
 * The profile's chosen emoji icon (or its automatic Chinese zodiac animal).
 * Size it with a text-* class; the emoji follows the font size.
 */
export function ProfileIcon({ profile, className = '' }: { profile: IconProfile; className?: string }) {
  const icon = resolveProfileIcon(profile);
  if (!icon) {
    return (
      <span className={`leading-none shrink-0 ${className}`} role="img" aria-label="Profile">
        {profile.type === 'fetal' ? '🤰' : '👶'}
      </span>
    );
  }
  return (
    <span className={`leading-none shrink-0 ${className}`} role="img" aria-label={icon.label} title={icon.label}>
      {icon.emoji}
    </span>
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
    `relative aspect-square rounded-xl border flex items-center justify-center text-2xl transition-colors cursor-pointer disabled:opacity-60 ${
      selected
        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 ring-2 ring-emerald-500/40'
        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800'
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
        <span className="text-2xl leading-none">{autoIcon?.emoji ?? '✨'}</span>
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
                  <span className="leading-none">{icon.emoji}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
