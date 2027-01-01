/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { OfflineBanner } from './components/common/OfflineBanner';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Suspense, useEffect, useRef, useState } from 'react';
import { lazyView, preloadLazyViews } from './utils/lazyView';
import { AppProvider, useApp } from './context/AppContext';
import { APP_CONFIG } from './appConfig';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  GrowthRecord,
  RoutineRecord,
} from './types';
import { Navbar } from './components/layout/Navbar';
import { MobileTabBar } from './components/layout/MobileTabBar';
import { SubTabRow } from './components/layout/SubTabRow';
import { NAV_TABS, RHYTHMS_SUB_TABS, growthSubTabs, navTabOf } from './components/layout/tabGroups';
import { GrowthDashboardView } from './components/views/GrowthDashboardView';
import type { StagesMilestonesSubTab } from './components/views/StagesAndMilestonesView';
import { QuickLogButton } from './components/common/QuickLogButton';
import type { GeminiChatFocus } from './utils/geminiContextBuilder';
import { NursingTimerPill } from './components/common/NursingTimerPill';
import { SleepTimerPill } from './components/common/SleepTimerPill';
import { UndoToast } from './components/common/UndoToast';
import { DeleteConfirmModal } from './components/modals/DeleteConfirmModal';
import type { SettingsSubTab } from './components/views/SettingsAndProfilesView';
import { GlobalSongPlayer } from './components/common/GlobalSongPlayer';
import { AlarmModalManager } from './components/common/AlarmModalManager';
import { PullToRefresh } from './components/common/PullToRefresh';
import { useAppUpdate } from './hooks/useAppUpdate';
import { logAppVersionSoon } from './lib/appVersionLog';
import { useLogLink } from './hooks/useLogLink';
import { useAppBadge } from './lib/appBadge';
import { useSwipeBack } from './hooks/useSwipeBack';
import { PasswordGate } from './components/auth/PasswordGate';
import { SignInGate } from './components/auth/SignInGate';
import { useSharedStateSync } from './hooks/useSharedStateSync';
import { clearFamilySession, useDatabaseSessionReady } from './lib/familySession';
import { isSignInRequired, signOutEverywhereOnThisDevice, useAuthSession } from './lib/authSession';
import {
  isPasswordProtectionEnabled,
  isUserAuthenticated,
  hasSitePasswordCookie,
  logoutUser,
} from './utils/authConfig';
import { APP_SCROLL_ID, scrollAppToTop } from './utils/appScroll';

// The Overview loads with the app. The other tabs and the two heaviest pop-ups are separate
// files, fetched in the background right after the first screen (see preloadLazyViews).
const StagesAndMilestonesView = lazyView(() => import('./components/views/StagesAndMilestonesView').then((m) => m.StagesAndMilestonesView));
const GrowthTabView = lazyView(() => import('./components/views/GrowthTabView').then((m) => m.GrowthTabView));
const RoutineView = lazyView(() => import('./components/views/RoutineView').then((m) => m.RoutineView));
const BreastfeedingView = lazyView(() => import('./components/views/BreastfeedingView').then((m) => m.BreastfeedingView));
const SettingsAndProfilesView = lazyView(() => import('./components/views/SettingsAndProfilesView').then((m) => m.SettingsAndProfilesView));
// Pop-ups that are closed at start: downloaded when first opened (and quietly when idle).
const LogMeasurementModal = lazyView(() => import('./components/modals/LogMeasurementModal').then((m) => m.LogMeasurementModal));
const ProfileModal = lazyView(() => import('./components/modals/ProfileModal').then((m) => m.ProfileModal));
const AddMilestoneModal = lazyView(() => import('./components/modals/AddMilestoneModal').then((m) => m.AddMilestoneModal));
const AddLoveNoteModal = lazyView(() => import('./components/modals/AddLoveNoteModal').then((m) => m.AddLoveNoteModal));
const FormulaSourceModal = lazyView(() => import('./components/modals/FormulaSourceModal').then((m) => m.FormulaSourceModal));
const AskGeminiModal = lazyView(() => import('./components/modals/AskGeminiModal').then((m) => m.AskGeminiModal));
const ExportReportModal = lazyView(() => import('./components/modals/ExportReportModal').then((m) => m.ExportReportModal));

const TabLoading = () => (
  <div className="py-16 text-center text-sm text-slate-400" role="status">
    Loading…
  </div>
);

interface AppContentProps {
  isPasswordProtected: boolean;
  onLockPortal: () => void;
  signedInEmail: string | null;
  onSignOut: () => void;
}

/** Which Ask Gemini topic opens from each tab (the + menu). */
const GEMINI_FOCUS_BY_TAB: Record<string, GeminiChatFocus> = {
  dashboard: 'overview',
  charts: 'growth',
  'growth-health': 'growth',
  routine: 'routine',
  breastfeeding: 'nursing',
  'stages-milestones': 'stages',
};

function AppContent({ isPasswordProtected, onLockPortal, signedInEmail, onSignOut }: AppContentProps) {
  const { activeProfile, dayTimes, timeZone, formulaSettings, isSongPlaying } = useApp();
  useAppUpdate(isSongPlaying);
  useSharedStateSync(activeProfile);
  useAppBadge();
  useEffect(() => preloadLazyViews(), []);
  useEffect(() => logAppVersionSoon(), []);

  const VALID_TABS = new Set(['dashboard', 'charts', 'growth-health', 'routine', 'breastfeeding', 'stages-milestones', 'settings']);
  const VALID_SETTINGS_SUBTABS = new Set<SettingsSubTab>([
    'home',
    'profiles',
    'history',
    'clinical',
    'songs',
    'alarms',
    'security',
    'checks',
    'preferences',
  ]);

  const [isAskGeminiOpen, setIsAskGeminiOpen] = useState(false);
  // Once opened, a lazy pop-up stays mounted so it keeps its state between openings.
  const askGeminiUsed = useRef(false);
  if (isAskGeminiOpen) askGeminiUsed.current = true;
  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const saved = window.sessionStorage.getItem(APP_CONFIG.ui.preferencesCache.sessionTabKey);
      if (saved && VALID_TABS.has(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'dashboard';
  });
  const [stagesMilestonesSubTab, setStagesMilestonesSubTab] =
    useState<StagesMilestonesSubTab>(() => {
      try {
        const saved = window.sessionStorage.getItem(APP_CONFIG.ui.preferencesCache.sessionStagesSubTabKey);
        if (saved === 'milestones' || saved === 'notes') return saved;
      } catch {
        // Ignore storage access errors
      }
      return 'stages';
    });
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>(() => {
    try {
      const saved = window.sessionStorage.getItem(
        APP_CONFIG.ui.preferencesCache.sessionSettingsSubTabKey
      ) as SettingsSubTab | null;
      if (saved && VALID_SETTINGS_SUBTABS.has(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'home';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(APP_CONFIG.ui.preferencesCache.sessionTabKey, activeTab);
      window.sessionStorage.setItem(
        APP_CONFIG.ui.preferencesCache.sessionSettingsSubTabKey,
        settingsSubTab
      );
      window.sessionStorage.setItem(
        APP_CONFIG.ui.preferencesCache.sessionStagesSubTabKey,
        stagesMilestonesSubTab
      );
    } catch {
      // Ignore storage access errors
    }
  }, [activeTab, settingsSubTab, stagesMilestonesSubTab]);

  // Tab history for the swipe-right back gesture. Swiping back walks through the
  // tabs visited, and the last swipe always lands on the Overview (dashboard) tab.
  const tabHistoryRef = useRef<string[]>([]);
  const previousTabRef = useRef(activeTab);
  const isGoingBackRef = useRef(false);

  useEffect(() => {
    const previous = previousTabRef.current;
    if (previous === activeTab) return;
    if (activeTab === 'dashboard') {
      tabHistoryRef.current = [];
    } else if (!isGoingBackRef.current) {
      tabHistoryRef.current = [...tabHistoryRef.current, previous].slice(-30);
    }
    isGoingBackRef.current = false;
    previousTabRef.current = activeTab;
  }, [activeTab]);

  useSwipeBack(() => {
    if (activeTab === 'dashboard') return;
    // Inside Settings, swiping back first returns to the Settings list.
    if (activeTab === 'settings' && settingsSubTab !== 'home') {
      setSettingsSubTab('home');
      scrollAppToTop();
      return;
    }
    const history = tabHistoryRef.current;
    let target = 'dashboard';
    while (history.length > 0) {
      const candidate = history.pop()!;
      if (candidate !== activeTab && VALID_TABS.has(candidate)) {
        target = candidate;
        break;
      }
    }
    isGoingBackRef.current = true;
    setActiveTab(target);
    scrollAppToTop();
  });

  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [editingBabyMeasurement, setEditingBabyMeasurement] = useState<BabyMeasurement | null>(null);
  const [editingFetalMeasurement, setEditingFetalMeasurement] = useState<FetalMeasurement | null>(null);
  const [editingRoutineRecord, setEditingRoutineRecord] = useState<RoutineRecord | null>(null);
  const [editingGrowthRecord, setEditingGrowthRecord] = useState<GrowthRecord | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ChildProfile | undefined>(undefined);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const exportUsed = useRef(false);
  if (isExportModalOpen) exportUsed.current = true;
  const [exportModalTab, setExportModalTab] = useState<'report' | 'backup'>('report');
  const [isCustomMilestoneModalOpen, setIsCustomMilestoneModalOpen] = useState(false);
  const [isLoveNoteModalOpen, setIsLoveNoteModalOpen] = useState(false);
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  // Each of these pop-ups is mounted from its first opening on (their files load on demand).
  const logModalUsed = useRef(false);
  if (isLogModalOpen) logModalUsed.current = true;
  const profileModalUsed = useRef(false);
  if (isProfileModalOpen) profileModalUsed.current = true;
  const milestoneModalUsed = useRef(false);
  if (isCustomMilestoneModalOpen) milestoneModalUsed.current = true;
  const loveNoteModalUsed = useRef(false);
  if (isLoveNoteModalOpen) loveNoteModalUsed.current = true;
  const formulaModalUsed = useRef(false);
  if (isFormulaModalOpen) formulaModalUsed.current = true;
  const [loveNoteStageLabel, setLoveNoteStageLabel] = useState('Today');

  useEffect(() => {
    const NON_BLUR_INPUT_TYPES = new Set([
      'button',
      'checkbox',
      'color',
      'file',
      'hidden',
      'image',
      'password',
      'radio',
      'range',
      'reset',
      'submit',
    ]);

    const handleGlobalEnterBlur = (event: KeyboardEvent) => {
      if (
        event.key !== 'Enter' ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.readOnly || target.disabled) return;
      if (NON_BLUR_INPUT_TYPES.has((target.type || 'text').toLowerCase())) return;

      event.preventDefault();
      target.blur();
    };

    document.addEventListener('keydown', handleGlobalEnterBlur);
    return () => document.removeEventListener('keydown', handleGlobalEnterBlur);
  }, []);

  const navigateToTab = (tab: string) => {
    if (tab === 'stages') {
      setStagesMilestonesSubTab('stages');
      setActiveTab('stages-milestones');
      return;
    }
    if (tab === 'milestones' || tab === 'fetal-hub') {
      setStagesMilestonesSubTab('milestones');
      setActiveTab('stages-milestones');
      return;
    }
    if (tab === 'reminders') {
      setSettingsSubTab('alarms');
      setActiveTab('settings');
      return;
    }
    if (tab === 'journal') {
      setStagesMilestonesSubTab('notes');
      setActiveTab('stages-milestones');
      return;
    }
    if (tab === 'growth') {
      setActiveTab('charts');
      return;
    }
    if (tab === 'daily-care') {
      setActiveTab('routine');
      return;
    }
    if (tab === 'logs' || tab === 'history') {
      setSettingsSubTab('history');
      setActiveTab('settings');
      return;
    }
    if (tab === 'settings') {
      if (activeTab !== 'settings') {
        setSettingsSubTab('home');
      }
      setActiveTab('settings');
      return;
    }
    setActiveTab(tab);
  };

  // The bar tab opens on the sub tab used last; links elsewhere name the sub tab they want.
  const lastScreenRef = useRef<Record<string, string>>({});
  const currentNavTab = navTabOf(activeTab);
  if (currentNavTab) lastScreenRef.current[currentNavTab.id] = activeTab;
  const openNavTab = (tab: string) => {
    const isBarTab = NAV_TABS.some((t) => t.id === tab);
    if (isBarTab) setActiveTab(lastScreenRef.current[tab] ?? tab);
    else navigateToTab(tab);
  };

  const rhythmsSubTabs = (
    <SubTabRow label="Rhythms" tabs={RHYTHMS_SUB_TABS} current={activeTab} onSelect={navigateToTab} />
  );
  const isBabyProfile = activeProfile?.type === 'baby';
  const growthRow = (
    <SubTabRow
      label="Growth"
      tabs={growthSubTabs(activeProfile?.type)}
      current={
        activeTab === 'stages-milestones'
          ? { stages: 'stages', milestones: 'milestones', notes: 'journal' }[stagesMilestonesSubTab]
          : isBabyProfile
            ? activeTab
            : 'charts'
      }
      onSelect={navigateToTab}
    />
  );

  useLogLink(activeProfile?.type === 'baby', navigateToTab);

  const openNewProfileModal = () => {
    setEditingProfile(undefined);
    setIsProfileModalOpen(true);
  };

  const openEditProfileModal = (profile?: ChildProfile) => {
    setEditingProfile(profile ?? activeProfile);
    setIsProfileModalOpen(true);
  };

  const openNewLogModal = () => {
    setEditingBabyMeasurement(null);
    setEditingFetalMeasurement(null);
    setIsLogModalOpen(true);
  };

  const openEditBabyMeasurementModal = (measurement: BabyMeasurement) => {
    setEditingFetalMeasurement(null);
    setEditingBabyMeasurement(measurement);
    setIsLogModalOpen(true);
  };

  const openEditFetalMeasurementModal = (measurement: FetalMeasurement) => {
    setEditingBabyMeasurement(null);
    setEditingFetalMeasurement(measurement);
    setIsLogModalOpen(true);
  };

  const handleEditRoutineFromHistory = (record: RoutineRecord) => {
    setEditingRoutineRecord(record);
    setActiveTab('routine');
    scrollAppToTop({ behavior: 'smooth' });
  };

  const handleEditGrowthFromHistory = (record: GrowthRecord) => {
    setEditingGrowthRecord(record);
    setActiveTab('charts');
    scrollAppToTop({ behavior: 'smooth' });
  };

  const handleOpenLoveNoteModal = (stageLabel: string) => {
    setLoveNoteStageLabel(stageLabel);
    setIsLoveNoteModalOpen(true);
  };

  return (
    <div className="h-[100dvh] overflow-hidden w-full bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col font-sans transition-colors relative selection:bg-emerald-500 selection:text-white">
      {/* Fixed Decluttered Top Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={openNavTab}
        settingsSubTab={settingsSubTab}
        onSelectSettingsSubTab={(sub) => {
          setSettingsSubTab(sub);
          setActiveTab('settings');
        }}
        onOpenProfileModal={openNewProfileModal}
        onOpenEditProfileModal={(profile) => openEditProfileModal(profile)}
      />

      {/* Main Content Area */}
      {/* The only scrolling area: it starts under the top bar, so nothing scrolls over or under the bar. */}
      <div id={APP_SCROLL_ID} className="bae-scroll flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden">
      {/* Tabs are keyed on the time zone, and those with daily numbers on the daily breakpoint too, so everything recomputes. */}
      {/* Keyed on the growth standard so every chart and percentile recomputes when it changes. */}
      <main
        key={formulaSettings.growthStandard ?? 'who'}
        className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-5 lg:px-8 pt-3 sm:pt-4 pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-24 transition-all">
        {activeTab === 'dashboard' && (
          <ErrorBoundary key={`dashboard-${dayTimes.dayBreak}-${dayTimes.feedGroupMin}-${timeZone}`} area="Overview">
            <GrowthDashboardView
              onOpenLogModal={openNewLogModal}
              onNavigateTab={navigateToTab}
              onOpenProfileModal={openNewProfileModal}
              onOpenEditProfileModal={() => openEditProfileModal(activeProfile)}
              onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
              onOpenLoveNoteModal={handleOpenLoveNoteModal}
              onOpenCustomMilestoneModal={() => setIsCustomMilestoneModalOpen(true)}
              onOpenExportModal={() => {
                setExportModalTab('report');
                setIsExportModalOpen(true);
              }}
            />
          </ErrorBoundary>
        )}

        {(activeTab === 'charts' || activeTab === 'growth-health') && (
          <ErrorBoundary key={`charts-${timeZone}`} area="Growth" subTabs={growthRow}>
            <Suspense fallback={<TabLoading />}>
              <GrowthTabView
                section={activeTab === 'growth-health' ? 'health' : 'measures'}
                subTabs={growthRow}
                onNavigateTab={navigateToTab}
                onAskGemini={() => setIsAskGeminiOpen(true)}
                onOpenLogModal={openNewLogModal}
                onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
                onOpenProfileModal={openNewProfileModal}
                onEditBabyMeasurement={openEditBabyMeasurementModal}
                onEditFetalMeasurement={openEditFetalMeasurementModal}
                initialEditRecord={editingGrowthRecord}
                onClearInitialEdit={() => setEditingGrowthRecord(null)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'routine' && (
          <ErrorBoundary key={`routine-${dayTimes.dayBreak}-${dayTimes.feedGroupMin}-${timeZone}`} area="Routine" subTabs={rhythmsSubTabs}>
            <Suspense fallback={<TabLoading />}>
              <RoutineView
                subTabs={rhythmsSubTabs}
                initialEditRecord={editingRoutineRecord}
                onClearInitialEdit={() => setEditingRoutineRecord(null)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'breastfeeding' && (
          <ErrorBoundary key={`breastfeeding-${dayTimes.dayBreak}-${timeZone}`} area="Nursing" subTabs={rhythmsSubTabs}>
            <Suspense fallback={<TabLoading />}>
              <BreastfeedingView subTabs={rhythmsSubTabs} />
            </Suspense>
          </ErrorBoundary>
        )}
        {activeTab !== 'breastfeeding' && <NursingTimerPill onOpen={() => navigateToTab('breastfeeding')} />}
        <SleepTimerPill onNavigate={navigateToTab} />
        <UndoToast />
        <DeleteConfirmModal />

        {activeTab === 'stages-milestones' && (
          <ErrorBoundary key={`stages-milestones-${timeZone}`} area="Growth" subTabs={growthRow}>
            <Suspense fallback={<TabLoading />}>
              <StagesAndMilestonesView
                subTabs={growthRow}
                onAskGemini={() => setIsAskGeminiOpen(true)}
                subTab={stagesMilestonesSubTab}
                setSubTab={setStagesMilestonesSubTab}
                onOpenLoveNoteModal={handleOpenLoveNoteModal}
                onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
                onOpenCustomMilestoneModal={() => setIsCustomMilestoneModalOpen(true)}
                onOpenLogModal={openNewLogModal}
                onOpenProfileModal={openNewProfileModal}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'settings' && (
          <ErrorBoundary key="settings" area="Settings">
            <Suspense fallback={<TabLoading />}>
              <SettingsAndProfilesView
                subTab={settingsSubTab}
                setSubTab={setSettingsSubTab}
                onOpenProfileModal={openNewProfileModal}
                onOpenEditProfileModal={(profile) => openEditProfileModal(profile)}
                onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
                onOpenExportModal={(tab) => {
                  setExportModalTab(tab ?? 'report');
                  setIsExportModalOpen(true);
                }}
                onNavigateTab={navigateToTab}
                isPasswordProtected={isPasswordProtected}
                onLockPortal={onLockPortal}
                signedInEmail={signedInEmail}
                onSignOut={onSignOut}
                onOpenLogModal={openNewLogModal}
                onEditBabyMeasurement={openEditBabyMeasurementModal}
                onEditFetalMeasurement={openEditFetalMeasurementModal}
                onEditRoutineRecord={handleEditRoutineFromHistory}
                onEditGrowthRecord={handleEditGrowthFromHistory}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>
      </div>

      {/* Quick log: the same + button on every tab */}
      <QuickLogButton onNavigate={navigateToTab} onAskGemini={() => setIsAskGeminiOpen(true)} />
      <OfflineBanner />
      {askGeminiUsed.current && (
        <Suspense fallback={null}>
          <AskGeminiModal
            isOpen={isAskGeminiOpen}
            onClose={() => setIsAskGeminiOpen(false)}
            focus={GEMINI_FOCUS_BY_TAB[activeTab] ?? 'overview'}
          />
        </Suspense>
      )}

      {/* Mobile Bottom Tab Bar */}
      <MobileTabBar activeTab={activeTab} setActiveTab={openNavTab} />

      {/* Modals */}
      {logModalUsed.current && (
        <Suspense fallback={null}>
          <LogMeasurementModal
            isOpen={isLogModalOpen}
            onClose={() => {
              setIsLogModalOpen(false);
              setEditingBabyMeasurement(null);
              setEditingFetalMeasurement(null);
            }}
            onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
            editingBabyMeasurement={editingBabyMeasurement}
            editingFetalMeasurement={editingFetalMeasurement}
            onNavigateTab={navigateToTab}
          />
        </Suspense>
      )}

      {profileModalUsed.current && (
        <Suspense fallback={null}>
          <ProfileModal
            isOpen={isProfileModalOpen}
            onClose={() => {
              setIsProfileModalOpen(false);
              setEditingProfile(undefined);
            }}
            editingProfile={editingProfile}
          />
        </Suspense>
      )}

      {exportUsed.current && (
        <Suspense fallback={null}>
          <ExportReportModal
            key={exportModalTab}
            initialTab={exportModalTab}
            isOpen={isExportModalOpen}
            onClose={() => setIsExportModalOpen(false)}
          />
        </Suspense>
      )}

      {milestoneModalUsed.current && (
        <Suspense fallback={null}>
          <AddMilestoneModal
            isOpen={isCustomMilestoneModalOpen}
            onClose={() => setIsCustomMilestoneModalOpen(false)}
          />
        </Suspense>
      )}

      {loveNoteModalUsed.current && (
        <Suspense fallback={null}>
          <AddLoveNoteModal
            isOpen={isLoveNoteModalOpen}
            onClose={() => setIsLoveNoteModalOpen(false)}
            defaultStageLabel={loveNoteStageLabel}
          />
        </Suspense>
      )}

      {formulaModalUsed.current && (
        <Suspense fallback={null}>
          <FormulaSourceModal
            isOpen={isFormulaModalOpen}
            onClose={() => setIsFormulaModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Persistent Global Song / Lullaby Player */}
      <GlobalSongPlayer />

      {/* Persistent Global Care Alarm Confirmation & Ringing Overlay */}
      <AlarmModalManager />

      {/* Pull down at the top of the page to reload */}
      <PullToRefresh />
    </div>
  );
}

export default function App() {
  const isProtected = isPasswordProtectionEnabled();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    isSignInRequired ? hasSitePasswordCookie() : isUserAuthenticated()
  );

  const handleAuthenticated = () => {
    setIsAuthenticated(true);
  };

  const session = useAuthSession();

  const handleLockPortal = () => {
    logoutUser();
    setIsAuthenticated(false);
    void clearFamilySession();
  };

  const gateOpen = isSignInRequired ? session.status === 'in' || isAuthenticated : !isProtected || isAuthenticated;
  // A device that passed the gate before database sign-in existed gets its session here, once.
  const databaseReady = useDatabaseSessionReady(gateOpen);

  if (isSignInRequired) {
    // Email sign-in is the door; the site password stays as a second way in below it.
    if (session.status === 'loading' && !isAuthenticated) {
      return <div className="min-h-screen bg-stone-100 dark:bg-stone-950" aria-busy="true" />;
    }
    if (session.status !== 'in' && !isAuthenticated) {
      return <SignInGate onSitePassword={handleAuthenticated} />;
    }
  } else if (isProtected && !isAuthenticated) {
    return <PasswordGate onAuthenticated={handleAuthenticated} />;
  }

  if (!databaseReady) {
    return <div className="min-h-screen bg-stone-100 dark:bg-stone-950" aria-busy="true" />;
  }

  return (
    <AppProvider>
      <AppContent
        isPasswordProtected={isSignInRequired ? isAuthenticated : isProtected}
        onLockPortal={handleLockPortal}
        signedInEmail={isSignInRequired && session.status === 'in' ? session.email : null}
        onSignOut={() => {
          // Leaving ends both ways in on this device, so the sign-in screen shows again.
          logoutUser();
          setIsAuthenticated(false);
          void signOutEverywhereOnThisDevice();
        }}
      />
    </AppProvider>
  );
}
