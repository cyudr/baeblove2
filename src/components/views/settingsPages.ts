// Settings page names, kept apart from the Settings screen so the top bar can use them
// without loading the whole screen.
export type SettingsSubTab =
  | 'home'
  | 'profiles'
  | 'history'
  | 'clinical'
  | 'checks'
  | 'songs'
  | 'alarms'
  | 'security'
  | 'preferences';

/** Page titles shared by the Settings home, its pages and the top-bar gear menu. */
export const SETTINGS_PAGE_LABELS: Record<Exclude<SettingsSubTab, 'home'>, string> = {
  profiles: 'Family',
  history: 'Data and History',
  clinical: 'Reports & backup',
  checks: 'Check records',
  alarms: 'Reminders',
  songs: 'Lullabies',
  preferences: 'Day, units & display',
  security: 'Privacy & lock',
};
