import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import {
  ChevronRight,
  RotateCcw,
} from 'lucide-react';

import { type SettingsSubTab } from '../settingsPages';

import {
  Segmented,
  Stepper,
  cardCls,
} from './settingsViewShared';

export interface SettingsDisplayPageProps {
  autoRefresh: import("../../../types").AutoRefreshSettings;
  commitCustomRefreshMinutes: () => void;
  customRefreshDraft: string;
  displayZoom: import("../../../types").DisplayZoomSettings;
  formatScheduleHour: (hour: number) => string;
  formattedNextRefreshTime: string | null;
  isAdvancedOpen: boolean;
  isAllPreferencesDefault: boolean;
  isSongPlaying: boolean;
  isThemeOverridden: boolean;
  resetDisplayZoom: () => void;
  resetPreferencesToDefaults: () => void;
  setCustomRefreshDraft: React.Dispatch<React.SetStateAction<string>>;
  setIsAdvancedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setThemePreference: (pref: import("../../../types").ThemePreference) => void;
  setUnitSystem: (system: import("../../../types").UnitSystem) => void;
  subTab: SettingsSubTab;
  subtleBtn: string;
  systemOrTimeTheme: import("../../../types").ThemeMode;
  themePreference: import("../../../types").ThemePreference;
  unitSystem: import("../../../types").UnitSystem;
  updateAutoRefresh: (updates: Partial<import("../../../types").AutoRefreshSettings>) => void;
  updateDisplayZoom: (updates: Partial<import("../../../types").DisplayZoomSettings>) => void;
}

/** Display and units page of Settings, moved out of SettingsAndProfilesView.tsx with its code unchanged. */
export const SettingsDisplayPage: React.FC<SettingsDisplayPageProps> = ({
  autoRefresh,
  commitCustomRefreshMinutes,
  customRefreshDraft,
  displayZoom,
  formatScheduleHour,
  formattedNextRefreshTime,
  isAdvancedOpen,
  isAllPreferencesDefault,
  isSongPlaying,
  isThemeOverridden,
  resetDisplayZoom,
  resetPreferencesToDefaults,
  setCustomRefreshDraft,
  setIsAdvancedOpen,
  setThemePreference,
  setUnitSystem,
  subTab,
  subtleBtn,
  systemOrTimeTheme,
  themePreference,
  unitSystem,
  updateAutoRefresh,
  updateDisplayZoom,
}) => {
  return (
    <>
        {subTab === 'preferences' && (
          <div className="space-y-3">
            <section className={`${cardCls} p-4 space-y-4`}>
              <div className="space-y-1.5">
                <div className="text-sm font-bold text-stone-900 dark:text-white">Theme</div>
                <Segmented
                  label="Theme"
                  value={themePreference}
                  onChange={setThemePreference}
                  options={[
                    { id: 'auto', label: 'Auto' },
                    { id: 'light', label: 'Light' },
                    { id: 'dark', label: 'Dark' },
                  ]}
                />
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {isThemeOverridden
                    ? `Set by hand. Auto would be ${systemOrTimeTheme} right now.`
                    : `Light from ${formatScheduleHour(APP_CONFIG.ui.themeSchedule.dayStartHour)}, dark from ${formatScheduleHour(APP_CONFIG.ui.themeSchedule.nightStartHour)}`}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-bold text-stone-900 dark:text-white">Units</div>
                <Segmented
                  label="Units"
                  value={unitSystem}
                  onChange={setUnitSystem}
                  options={[
                    { id: 'metric', label: 'kg · cm · °C' },
                    { id: 'imperial', label: 'lb · in · °F' },
                  ]}
                />
                <p className="text-xs text-stone-500 dark:text-stone-400">Weight, length, head and temperature</p>
              </div>
            </section>

            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <div className="text-sm font-bold text-stone-900 dark:text-white">Fits this screen</div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Text, spacing and charts scale to this device automatically. Text size below adds to that on this
                  device only.
                </p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-stone-900 dark:text-white">Text size</span>
                <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {displayZoom.overallPct}%
                </span>
              </div>
              <Stepper
                label="text size"
                value={displayZoom.overallPct}
                onChange={(v) => updateDisplayZoom({ overallPct: v })}
              />
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.ui.zoom.presets.map((pct) => {
                  const on = displayZoom.overallPct === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateDisplayZoom({ overallPct: pct })}
                      className={`h-9 px-3 rounded-full border text-xs font-bold tabular-nums cursor-pointer ${
                        on
                          ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/40 px-3 py-2.5 text-sm text-stone-800 dark:text-stone-200">
                Preview: this is how text reads across the app.
              </div>

              <button
                type="button"
                onClick={() => setIsAdvancedOpen((v) => !v)}
                aria-expanded={isAdvancedOpen}
                className="w-full min-h-11 pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-sm font-bold text-stone-900 dark:text-white cursor-pointer"
              >
                <span>Advanced</span>
                <ChevronRight className={`w-4 h-4 text-stone-400 transition-transform ${isAdvancedOpen ? 'rotate-90' : ''}`} />
              </button>

              {isAdvancedOpen && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-stone-900 dark:text-white">Word size</span>
                      <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {displayZoom.wordPct}%
                      </span>
                    </div>
                    <Stepper label="word size" value={displayZoom.wordPct} onChange={(v) => updateDisplayZoom({ wordPct: v })} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-stone-900 dark:text-white">Chart size</span>
                      <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {displayZoom.figurePct}%
                      </span>
                    </div>
                    <Stepper label="chart size" value={displayZoom.figurePct} onChange={(v) => updateDisplayZoom({ figurePct: v })} />
                  </div>
                  <button type="button" onClick={resetDisplayZoom} className={`${subtleBtn} w-full`}>
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset sizes to 100%</span>
                  </button>

                  <div className="space-y-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                    <div>
                      <div className="text-sm font-bold text-stone-900 dark:text-white">Auto-reload page</div>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {autoRefresh.enabled
                          ? isSongPlaying
                            ? `Every ${autoRefresh.intervalMinutes} min · paused while a song plays`
                            : `Every ${autoRefresh.intervalMinutes} min, pauses while typing or playing music${
                                formattedNextRefreshTime ? ` · next around ${formattedNextRefreshTime}` : ''
                              }`
                          : 'Off'}
                      </p>
                    </div>
                    <Segmented
                      label="Auto-reload"
                      value={autoRefresh.enabled ? 'on' : 'off'}
                      onChange={(v) => updateAutoRefresh({ enabled: v === 'on' })}
                      options={[
                        { id: 'on', label: 'On' },
                        { id: 'off', label: 'Off' },
                      ]}
                    />
                    {autoRefresh.enabled && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {APP_CONFIG.ui.autoRefresh.presetsMinutes.map((mins) => {
                          const on = autoRefresh.intervalMinutes === mins;
                          const label = mins >= 60 && mins % 60 === 0 ? `${mins / 60} h` : `${mins} min`;
                          return (
                            <button
                              key={mins}
                              type="button"
                              aria-pressed={on}
                              onClick={() => updateAutoRefresh({ enabled: true, intervalMinutes: mins })}
                              className={`h-9 px-3 rounded-full border text-xs font-bold tabular-nums cursor-pointer ${
                                on
                                  ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
                          <span>Custom</span>
                          <input
                            type="number" inputMode="decimal"
                            min={APP_CONFIG.ui.autoRefresh.minMinutes}
                            max={APP_CONFIG.ui.autoRefresh.maxMinutes}
                            step={1}
                            value={customRefreshDraft}
                            onChange={(e) => setCustomRefreshDraft(e.target.value)}
                            onBlur={commitCustomRefreshMinutes}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitCustomRefreshMinutes();
                              }
                            }}
                            aria-label="Custom auto-reload interval in minutes"
                            className="w-16 h-9 px-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-white tabular-nums"
                          />
                          <span>min</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            <button
              type="button"
              onClick={resetPreferencesToDefaults}
              disabled={isAllPreferencesDefault}
              className={`${subtleBtn} w-full`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset display &amp; units to defaults</span>
            </button>
          </div>
        )}
    </>
  );
};
