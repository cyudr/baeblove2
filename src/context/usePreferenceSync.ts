import { useEffect, useRef } from 'react';
import { APP_CONFIG } from '../appConfig';
import { preferenceChanged, registerPreference, type PreferenceKey } from '../lib/syncedPreferences';
import type { AutoRefreshSettings, DisplayZoomSettings, ThemePreference, UnitSystem } from '../types';
import { sanitizeAutoRefreshSettings, sanitizeZoomSettings } from './appContextHelpers';

interface UsePreferenceSyncInput {
  unitSystem: UnitSystem;
  setUnitSystem: (value: UnitSystem) => void;
  themePreference: ThemePreference;
  setThemePreference: (value: ThemePreference) => void;
  displayZoom: DisplayZoomSettings;
  setDisplayZoom: (value: DisplayZoomSettings) => void;
  autoRefresh: AutoRefreshSettings;
  setAutoRefresh: (value: AutoRefreshSettings) => void;
}

/** Text sizes are shared between devices of the same kind: a phone and a laptop need different ones. */
const deviceKind = (): string => document.documentElement.dataset.device ?? 'phone';

/** Saves units, theme, text sizes and auto-reload to the database, and takes over changes from other devices. */
export function usePreferenceSync(input: UsePreferenceSyncInput): void {
  const { unitSystem, themePreference, displayZoom, autoRefresh } = input;
  const now = useRef(input);
  now.current = input;
  const zoomByKind = useRef<Record<string, unknown>>({});

  // Registered while rendering, once, so the values are in place before the first load answers.
  const registered = useRef(false);
  if (!registered.current) {
    registered.current = true;
    const isDefault = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    registerPreference('units', {
      read: () => now.current.unitSystem,
      isSet: () => now.current.unitSystem !== APP_CONFIG.ui.defaultUnitSystem,
      apply: (v) => {
        if (v === 'metric' || v === 'imperial') now.current.setUnitSystem(v);
      },
    });
    registerPreference('theme_preference', {
      read: () => now.current.themePreference,
      isSet: () => now.current.themePreference !== APP_CONFIG.ui.defaultThemePreference,
      apply: (v) => {
        if (v === 'auto' || v === 'light' || v === 'dark') now.current.setThemePreference(v);
      },
    });
    registerPreference('auto_refresh', {
      read: () => now.current.autoRefresh,
      isSet: () => !isDefault(now.current.autoRefresh, sanitizeAutoRefreshSettings(null)),
      apply: (v) => {
        if (v && typeof v === 'object') now.current.setAutoRefresh(sanitizeAutoRefreshSettings(v));
      },
    });
    registerPreference('display_zoom', {
      read: () => ({ ...zoomByKind.current, [deviceKind()]: now.current.displayZoom }),
      isSet: () => !isDefault(now.current.displayZoom, sanitizeZoomSettings(null)),
      apply: (v) => {
        if (!v || typeof v !== 'object') return;
        zoomByKind.current = v as Record<string, unknown>;
        const mine = zoomByKind.current[deviceKind()];
        if (mine && typeof mine === 'object') now.current.setDisplayZoom(sanitizeZoomSettings(mine));
        else if (!isDefault(now.current.displayZoom, sanitizeZoomSettings(null))) preferenceChanged('display_zoom');
      },
    });
  }

  useSaveOnChange('units', unitSystem);
  useSaveOnChange('theme_preference', themePreference);
  useSaveOnChange('display_zoom', displayZoom);
  useSaveOnChange('auto_refresh', autoRefresh);
}

function useSaveOnChange(key: PreferenceKey, value: unknown): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else preferenceChanged(key);
  }, [key, value]);
}
