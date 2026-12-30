import React, { Suspense, useEffect, useState } from 'react';
import { lazyView } from '../../utils/lazyView';
import { useApp } from '../../context/AppContext';
import { ChildProfile, type SongLoopMode } from '../../types';
import { SETTINGS_PAGE_LABELS, type SettingsSubTab } from '../views/settingsPages';
import { APP_CONFIG } from '../../appConfig';
import type { DisplayZoomTarget } from '../../types';
import {
  AlarmClock,
  Baby,
  BookOpen,
  HeartPulse,
  Plus,
  Minus,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Check,
  Sun,
  Moon,
  LayoutDashboard,
  LineChart,
  History,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Droplets,
  Pencil,
  RotateCcw,
  Settings,
  ZoomIn,
  Music2,
  Play,
  Pause,
  Repeat,
  Repeat1,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MenuScrollList } from './MenuScrollList';
import { ProfileIcon } from '../common/ProfileIcon';
import { DeleteProfileModal } from '../modals/DeleteProfileModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  settingsSubTab: SettingsSubTab;
  onSelectSettingsSubTab: (subTab: SettingsSubTab) => void;
  onOpenProfileModal: () => void;
  onOpenEditProfileModal: (profile: ChildProfile) => void;
}

// Downloaded when first opened (and preloaded while idle), not with the first screen.
const AttachedPrenatalHistoryModal = lazyView(() =>
  import('../modals/AttachedPrenatalHistoryModal').then((m) => m.AttachedPrenatalHistoryModal)
);

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  settingsSubTab,
  onSelectSettingsSubTab,
  onOpenProfileModal,
  onOpenEditProfileModal,
}) => {
  const {
    profiles,
    activeProfileId,
    activeProfile,
    setActiveProfileId,
    theme,
    toggleTheme,
    systemOrTimeTheme,
    isThemeOverridden,
    isEditUnlocked,
    displayZoom,
    updateDisplayZoom,
    resetDisplayZoom,
    activeSongs,
    activeAlarms,
    currentSong,
    isSongPlaying,
    songPlayerSettings,
    updateSongPlayerSettings,
    selectSong,
    togglePlayCurrentSong,
  } = useApp();

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [settingsDropdownOpen, setSettingsDropdownOpen] = useState(false);
  const [songDropdownOpen, setSongDropdownOpen] = useState(false);
  const [zoomTarget, setZoomTarget] = useState<DisplayZoomTarget>('overall');
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : APP_CONFIG.ui.viewport.ssrFallbackWidth
  );

  useEffect(() => {
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const effectiveWordZoomRatio = Math.max(
    APP_CONFIG.ui.zoom.effectiveWordMinPct / 100,
    Math.min(
      APP_CONFIG.ui.zoom.effectiveWordMaxPct / 100,
      (displayZoom.overallPct * displayZoom.wordPct) / 10_000
    )
  );
  // Effective available CSS width normalized by active rem zoom scale
  const effectiveWidthPx = viewportWidth / effectiveWordZoomRatio;
  const isDesktopLayout = viewportWidth >= APP_CONFIG.ui.viewport.mobileMaxPx;
  const showInlineDesktopNav = isDesktopLayout && effectiveWidthPx >= 1180;
  const showSecondaryDesktopNav = isDesktopLayout && !showInlineDesktopNav;
  const showBrandTitle = effectiveWidthPx >= 460;
  const showSongNameLabel = effectiveWidthPx >= 430;
  const showSettingsLabel = effectiveWidthPx >= 520;
  const showFullStagesLabel = showSecondaryDesktopNav
    ? effectiveWidthPx >= 640
    : effectiveWidthPx >= 1280;

  const activeZoomPct =
    zoomTarget === 'overall'
      ? displayZoom.overallPct
      : zoomTarget === 'word'
      ? displayZoom.wordPct
      : displayZoom.figurePct;

  const isAnyZoomModified =
    displayZoom.overallPct !== APP_CONFIG.ui.zoom.defaultOverallPct ||
    displayZoom.wordPct !== APP_CONFIG.ui.zoom.defaultWordPct ||
    displayZoom.figurePct !== APP_CONFIG.ui.zoom.defaultFigurePct;

  const adjustActiveZoom = (delta: number) => {
    const next = activeZoomPct + delta;
    if (zoomTarget === 'overall') {
      updateDisplayZoom({ overallPct: next });
    } else if (zoomTarget === 'word') {
      updateDisplayZoom({ wordPct: next });
    } else {
      updateDisplayZoom({ figurePct: next });
    }
  };

  const [profileToDelete, setProfileToDelete] = useState<ChildProfile | null>(null);
  const [fetalProfileToGraduate, setFetalProfileToGraduate] = useState<ChildProfile | null>(null);
  const [babyProfileForHistory, setBabyProfileForHistory] = useState<ChildProfile | null>(null);

  useEffect(() => {
    if (!profileDropdownOpen && !settingsDropdownOpen && !songDropdownOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileDropdownOpen(false);
        setSettingsDropdownOpen(false);
        setSongDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [profileDropdownOpen, settingsDropdownOpen, songDropdownOpen]);

  const settingsSubTabItems: Array<{
    id: SettingsSubTab;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'profiles',
      label: SETTINGS_PAGE_LABELS.profiles,
      description: `${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'}`,
      icon: Baby,
    },
    {
      id: 'history',
      label: SETTINGS_PAGE_LABELS.history,
      description: 'Feeds, diapers, growth & checkups',
      icon: History,
    },
    {
      id: 'clinical',
      label: SETTINGS_PAGE_LABELS.clinical,
      description: 'Visit summary, backup & formulas',
      icon: BookOpen,
    },
    {
      id: 'checks',
      label: SETTINGS_PAGE_LABELS.checks,
      description: 'Logs that look like a slip',
      icon: ListChecks,
    },
    {
      id: 'songs',
      label: SETTINGS_PAGE_LABELS.songs,
      description: `${activeSongs.length} of ${APP_CONFIG.songs.maxSongs} · sleep timer & loop`,
      icon: Music2,
    },
    {
      id: 'alarms',
      label: SETTINGS_PAGE_LABELS.alarms,
      description: `${
        activeAlarms.filter((a) => {
          const st = (a.status ?? 'active').toLowerCase();
          return st === 'active' || st === 'snoozed';
        }).length
      } on · ${activeAlarms.length} saved`,
      icon: AlarmClock,
    },
    {
      id: 'security',
      label: SETTINGS_PAGE_LABELS.security,
      description: isEditUnlocked ? 'Editing unlocked' : 'Editing locked',
      icon: ShieldCheck,
    },
    {
      id: 'preferences',
      label: SETTINGS_PAGE_LABELS.preferences,
      description: 'Theme, units & text size',
      icon: SlidersHorizontal,
    },
  ];

  const navItems = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'charts', label: 'Growth', icon: LineChart },
    { id: 'routine', label: 'Routine', icon: Droplets },
    { id: 'breastfeeding', label: 'Nursing', icon: HeartPulse },
    { id: 'stages-milestones', label: 'Stages', icon: Sparkles },
  ];

  return (
    <>
      <header className="relative shrink-0 z-40 w-full bg-white dark:bg-stone-900 border-b border-stone-200/80 dark:border-stone-800/80 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto h-14 px-2.5 sm:px-5 lg:px-8 flex items-center justify-between gap-2 min-w-0">
        {/* Left: Brand & Compact Profile Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2 cursor-pointer text-left hover:opacity-90 transition-opacity shrink-0"
            title="baeblove Home"
          >
            <img
              src="/favicon.svg"
              alt="baeblove"
              width={32}
              height={32}
              className="block w-8 h-8 rounded-xl shadow-xs shrink-0"
            />
            {showBrandTitle && (
              <span className="font-black text-stone-900 dark:text-white tracking-tight text-sm leading-none whitespace-nowrap">
                baeblove
              </span>
            )}
          </button>

          {/* Compact Profile Switcher Pill */}
          <div className="relative min-w-0 shrink">
            <button
              onClick={() => {
                setSettingsDropdownOpen(false);
                setSongDropdownOpen(false);
                setProfileDropdownOpen(!profileDropdownOpen);
              }}
              className="flex items-center gap-1.5 min-w-0 max-w-full px-2 sm:px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700 hover:border-emerald-400 dark:hover:border-emerald-600 bg-stone-50/90 dark:bg-stone-800/90 text-xs font-semibold text-stone-800 dark:text-stone-200 transition-all shadow-2xs hover:bg-stone-100 dark:hover:bg-stone-700/80"
              title="Switch or manage profiles"
            >
              {activeProfile ? (
                <ProfileIcon profile={activeProfile} className="w-5 h-5" />
              ) : (
                <Baby className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span className="min-w-[2.25rem] max-w-[4.5rem] sm:max-w-[7.1875rem] truncate">
                {activeProfile?.name?.split(' ')[0] || 'Add Profile'}
              </span>
              <ChevronDown className="w-3 h-3 text-stone-400 shrink-0" />
            </button>

            {profileDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setProfileDropdownOpen(false)}
                />
                <div className="bae-menu absolute left-0 mt-2 w-64 bg-white dark:bg-stone-800 rounded-2xl shadow-xl border border-stone-200 dark:border-stone-700 py-2 z-20 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3.5 py-1 text-[0.625rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Switch Profile
                  </div>
                  {profiles.map((p) => {
                    const isActive = p.id === activeProfileId;
                    return (
                      <div
                        key={p.id}
                        className={`w-full px-3.5 py-1.5 flex items-center justify-between hover:bg-stone-50 dark:hover:bg-stone-700/60 transition-colors ${
                          isActive
                            ? 'font-bold text-stone-900 dark:text-white bg-emerald-50/60 dark:bg-emerald-950/40'
                            : 'text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProfileId(p.id);
                            setProfileDropdownOpen(false);
                          }}
                          className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer py-1"
                        >
                          <ProfileIcon profile={p} className="w-7 h-7" />
                          <div className="min-w-0">
                            <div className="text-xs break-words">{p.name}</div>
                            <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 font-normal">
                              {p.type === 'baby' ? 'Baby' : 'Pregnancy'} {p.attachedFetalProfileId ? '· Attached In-Womb' : ''}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {isActive && (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mr-0.5" />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setProfileDropdownOpen(false);
                              onOpenEditProfileModal(p);
                            }}
                            className="p-1 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                            title={`Edit profile & birth data: ${p.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setProfileDropdownOpen(false);
                              setProfileToDelete(p);
                            }}
                            className="p-1 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors cursor-pointer"
                            title={`Archive profile: ${p.name}`}
                            aria-label={`Archive profile: ${p.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Special Contextual Profile Actions */}
                  {activeProfile && (
                    <div className="px-2 pt-1 border-t border-stone-100 dark:border-stone-700 my-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          onOpenEditProfileModal(activeProfile);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-700/50 border border-stone-200 dark:border-stone-600 text-left text-xs font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                          {activeProfile.type === 'baby'
                            ? 'Edit Birth Data & Profile'
                            : 'Edit Pregnancy Details'}
                        </span>
                      </button>

                      {activeProfile.type === 'fetal' && (
                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            setFetalProfileToGraduate(activeProfile);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-linear-to-r from-emerald-500/15 to-teal-500/15 border border-emerald-300 dark:border-emerald-800 text-left text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Celebrate Birth & Graduate to Baby</span>
                        </button>
                      )}

                      {activeProfile.type === 'baby' && activeProfile.attachedFetalProfileId && (
                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            setBabyProfileForHistory(activeProfile);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-left text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>Review Attached In-Womb Journey</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="border-t border-stone-100 dark:border-stone-700 my-1.5" />

                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      onOpenProfileModal();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-50 dark:hover:bg-stone-700/60 flex items-center gap-2 font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                    <span>Add New Profile</span>
                  </button>

                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      setActiveTab('settings');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-50 dark:hover:bg-stone-700/60 flex items-center gap-2 font-medium cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                    <span>Settings &amp; Profiles</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Center: Inline Desktop Nav Pills (shown when viewport + zoom fits comfortably in 1 row) */}
        {showInlineDesktopNav && (
          <nav
            aria-label="Primary navigation"
            className="flex items-center p-1 bg-stone-100/90 dark:bg-stone-800/90 rounded-2xl border border-stone-200/60 dark:border-stone-700/60 gap-0.5 min-w-0 max-w-full overflow-x-auto"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const Icon = item.icon;
              const displayLabel =
                item.id === 'stages-milestones' && !showFullStagesLabel ? 'Stages' : item.label;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-stone-700/50'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400'
                    }`}
                  />
                  <span>{displayLabel}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Right: Decluttered Action Controls (always pinned & visible, similar to mobile) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Top Bar Song Player: Play/Pause Button + Song Selection Dropdown */}
          <div className="relative flex items-center rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 shadow-2xs h-8 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!currentSong) {
                  setSongDropdownOpen(false);
                  onSelectSettingsSubTab('songs');
                  return;
                }
                togglePlayCurrentSong();
              }}
              title={
                currentSong
                  ? `${isSongPlaying ? 'Pause' : 'Play'} "${currentSong.songName || 'Song'}" (${songPlayerSettings.playbackRate}× · ${
                      songPlayerSettings.loopMode === 'label'
                        ? 'Loop labels'
                        : songPlayerSettings.loopMode === 'one'
                        ? 'Loop One'
                        : songPlayerSettings.loopMode === 'all'
                          ? 'Loop All'
                          : 'No Loop'
                    })`
                  : 'Add songs in Settings → Lullabies'
              }
              aria-label={isSongPlaying ? 'Pause song' : 'Play song'}
              className={`h-full px-2 flex items-center justify-center rounded-l-[11px] transition-colors cursor-pointer ${
                isSongPlaying
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950'
                  : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-stone-700'
              }`}
            >
              {isSongPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            <div className="w-px h-4 bg-stone-200 dark:bg-stone-700" />

            <button
              type="button"
              onClick={() => {
                setProfileDropdownOpen(false);
                setSettingsDropdownOpen(false);
                setSongDropdownOpen((prev) => !prev);
              }}
              aria-label="Select song"
              aria-expanded={songDropdownOpen}
              aria-haspopup="menu"
              title="Select song & quick playback settings"
              className="h-full px-1.5 sm:px-2 flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-r-[11px] transition-colors cursor-pointer"
            >
              <Music2
                className={`w-3 h-3 shrink-0 ${
                  isSongPlaying
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              />
              {showSongNameLabel && (
                <span className="max-w-[3.75rem] sm:max-w-[5.75rem] xl:max-w-[6.5625rem] truncate">
                  {currentSong?.songName || 'Songs'}
                </span>
              )}
              <ChevronDown
                className={`w-3 h-3 text-stone-400 shrink-0 transition-transform duration-150 ${
                  songDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {songDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setSongDropdownOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Song selection list"
                  className="fixed left-2 right-2 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-full mt-2 sm:w-64 max-h-[70vh] overflow-y-auto bg-white dark:bg-stone-800 rounded-2xl shadow-xl border border-stone-200 dark:border-stone-700 p-2 z-20 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-2.5 pt-1 pb-1.5 flex items-center justify-between text-[0.625rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    <span>Lullabies</span>
                    <span className="font-mono tabular-nums">
                      {activeSongs.length}/{APP_CONFIG.songs.maxSongs}
                    </span>
                  </div>

                  {activeSongs.length === 0 ? (
                    <div className="px-2.5 py-3 text-center space-y-2">
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        No songs added yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSongDropdownOpen(false);
                          onSelectSettingsSubTab('songs');
                        }}
                        className="w-full px-3 py-1.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold cursor-pointer"
                      >
                        Add Songs in Settings
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="max-h-56 overflow-y-auto space-y-1">
                        {activeSongs.map((song, index) => {
                          const isSelected = currentSong?.id === song.id;
                          const isPlayingThis = isSelected && isSongPlaying;
                          return (
                            <button
                              key={song.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                if (isSelected) {
                                  togglePlayCurrentSong();
                                } else {
                                  selectSong(song.id, true);
                                }
                                setSongDropdownOpen(false);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-stone-900 dark:text-white font-bold'
                                  : 'bg-stone-50/50 dark:bg-stone-900/40 border-transparent text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700/70'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[0.625rem] font-mono text-stone-400 tabular-nums shrink-0">
                                  {index + 1}.
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-xs break-words">
                                    {song.songName || 'Untitled song'}
                                  </span>
                                  {song.labels.length > 0 && (
                                    <span className="block text-[0.6875rem] font-medium text-stone-500 dark:text-stone-400 break-words">
                                      {song.labels.join(' · ')}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isPlayingThis ? (
                                  <Pause className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 fill-current shrink-0" />
                                ) : isSelected ? (
                                  <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 fill-current shrink-0" />
                                ) : null}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Quick Playback Controls */}
                      <div className="mt-2 pt-2 border-t border-stone-200/80 dark:border-stone-700/80 flex items-center justify-between gap-1 px-1">
                        <button
                          type="button"
                          onClick={() => {
                            // Label loop is offered once labels are picked in Settings → Lullabies.
                            const order: SongLoopMode[] =
                              songPlayerSettings.loopLabels.length > 0
                                ? ['off', 'one', 'all', 'label']
                                : ['off', 'one', 'all'];
                            const next =
                              order[(order.indexOf(songPlayerSettings.loopMode) + 1) % order.length];
                            updateSongPlayerSettings({ loopMode: next });
                          }}
                          title="Cycle loop mode (Off / One / All / Labels)"
                          className="px-2 py-1 rounded-lg text-[0.625rem] font-bold border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 flex items-center gap-1 cursor-pointer"
                        >
                          {songPlayerSettings.loopMode === 'one' ? (
                            <Repeat1 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : songPlayerSettings.loopMode === 'label' ? (
                            <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Repeat
                              className={`w-3 h-3 ${
                                songPlayerSettings.loopMode === 'all'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-stone-400'
                              }`}
                            />
                          )}
                          <span>
                            {songPlayerSettings.loopMode === 'one'
                              ? '1'
                              : songPlayerSettings.loopMode === 'all'
                                ? 'All'
                                : songPlayerSettings.loopMode === 'label'
                                  ? 'Labels'
                                  : 'Off'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const rates = APP_CONFIG.songs.playbackRates;
                            const next =
                              rates.find((r) => r > songPlayerSettings.playbackRate) ?? rates[0];
                            updateSongPlayerSettings({ playbackRate: next });
                          }}
                          title="Cycle playback speed"
                          className="px-2 py-1 rounded-lg text-[0.625rem] font-bold font-mono tabular-nums border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                        >
                          {songPlayerSettings.playbackRate}×
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            updateSongPlayerSettings({ muted: !songPlayerSettings.muted })
                          }
                          title={songPlayerSettings.muted ? 'Unmute' : 'Mute'}
                          className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                        >
                          {songPlayerSettings.muted ? (
                            <VolumeX className="w-3 h-3 text-rose-500" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSongDropdownOpen(false);
                            onSelectSettingsSubTab('songs');
                          }}
                          className="px-2 py-1 rounded-lg text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer"
                        >
                          Manage
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Light / Dark Mode Icon Toggle */}
          <button
            onClick={toggleTheme}
            title={
              isThemeOverridden
                ? `${theme === 'dark' ? 'Dark' : 'Light'} mode (Manual override · Auto by time is ${systemOrTimeTheme}). Click to toggle.`
                : `${theme === 'dark' ? 'Dark' : 'Light'} mode (Auto by system time). Click to override.`
            }
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="w-8 h-8 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 flex items-center justify-center transition-colors shadow-2xs cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-indigo-400 fill-indigo-400/20" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500 fill-amber-500/20" />
            )}
          </button>

          {/* Settings & Profiles Dropdown Button (Top-Right Corner) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfileDropdownOpen(false);
                setSongDropdownOpen(false);
                setSettingsDropdownOpen((prev) => !prev);
              }}
              title="Settings & Profiles"
              aria-label="Settings & Profiles"
              aria-expanded={settingsDropdownOpen}
              aria-haspopup="menu"
              className={`flex items-center justify-center gap-1 h-8 px-2 sm:px-2.5 text-xs font-semibold rounded-xl border transition-colors shadow-2xs whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'settings' || settingsDropdownOpen
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                  : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5 shrink-0" />
              {showSettingsLabel && <span className="text-[0.6875rem]">Settings</span>}
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                  settingsDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {settingsDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setSettingsDropdownOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Settings & Profiles sections"
                  className="bae-menu absolute right-0 mt-2 w-64 bg-white dark:bg-stone-800 rounded-2xl shadow-xl border border-stone-200 dark:border-stone-700 p-2 z-20 animate-in fade-in zoom-in-95 duration-150"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSettingsDropdownOpen(false);
                      onSelectSettingsSubTab('home');
                    }}
                    className="w-full px-2.5 pt-1 pb-1.5 flex items-center justify-between text-[0.625rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>All settings</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  <MenuScrollList visibleItems={APP_CONFIG.ui.settingsMenuVisibleItems}>
                    {settingsSubTabItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === 'settings' && settingsSubTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => {
                            setSettingsDropdownOpen(false);
                            onSelectSettingsSubTab(item.id);
                          }}
                          className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                            isActive
                              ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-stone-900 dark:text-white'
                              : 'bg-stone-50/60 dark:bg-stone-900/40 border-stone-200/70 dark:border-stone-700/70 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700/70 hover:border-stone-300 dark:hover:border-stone-600'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950'
                                  : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold leading-tight break-words">
                                {item.label}
                              </div>
                              <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 leading-tight break-words mt-0.5">
                                {item.description}
                              </div>
                            </div>
                          </div>
                          {isActive ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </MenuScrollList>

                  {/* Quick Percent Zoom Controls (Saved to Browser Cache & Cookies) */}
                  <div className="mt-2 pt-2 border-t border-stone-200/80 dark:border-stone-700/80 px-1">
                    <div className="flex items-center justify-between gap-2 mb-1.5 px-1">
                      <span className="inline-flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        <ZoomIn className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>Zoom (%)</span>
                      </span>
                      {isAnyZoomModified && (
                        <button
                          type="button"
                          onClick={resetDisplayZoom}
                          className="inline-flex items-center gap-1 text-[0.625rem] font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
                          title="Reset all zoom values to 100%"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700/70 mb-1.5">
                      {(
                        [
                          { id: 'overall', label: 'Overall', value: displayZoom.overallPct },
                          { id: 'word', label: 'Word', value: displayZoom.wordPct },
                          { id: 'figure', label: 'Figure', value: displayZoom.figurePct },
                        ] as const
                      ).map((opt) => {
                        const selected = zoomTarget === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setZoomTarget(opt.id)}
                            className={`px-1.5 py-1 rounded-lg text-[0.625rem] font-bold transition-colors cursor-pointer ${
                              selected
                                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-white shadow-2xs'
                                : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                            }`}
                          >
                            <div>{opt.label}</div>
                            <div className="text-[0.5625rem] font-semibold opacity-75 tabular-nums">
                              {opt.value}%
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-700/80 rounded-xl px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => adjustActiveZoom(-APP_CONFIG.ui.zoom.stepPct)}
                        disabled={activeZoomPct <= APP_CONFIG.ui.zoom.minPct}
                        aria-label={`Decrease ${zoomTarget} zoom`}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (zoomTarget === 'overall') updateDisplayZoom({ overallPct: 100 });
                          else if (zoomTarget === 'word') updateDisplayZoom({ wordPct: 100 });
                          else updateDisplayZoom({ figurePct: 100 });
                        }}
                        title="Click to reset this zoom to 100%"
                        className="flex-1 text-center text-xs font-black text-stone-900 dark:text-white tabular-nums hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        {activeZoomPct}%
                      </button>

                      <button
                        type="button"
                        onClick={() => adjustActiveZoom(APP_CONFIG.ui.zoom.stepPct)}
                        disabled={activeZoomPct >= APP_CONFIG.ui.zoom.maxPct}
                        aria-label={`Increase ${zoomTarget} zoom`}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Dynamic Secondary Nav Strip for Compact / Split-Screen / Zoomed Desktop */}
      {showSecondaryDesktopNav && (
        <div className="border-t border-stone-200/70 dark:border-stone-800/80 bg-stone-50/75 dark:bg-stone-900/80">
          <div className="max-w-7xl mx-auto px-2.5 sm:px-5 lg:px-8 py-1.5 flex items-center justify-center">
            <nav
              aria-label="Primary navigation"
              className="flex items-center p-1 bg-stone-100/90 dark:bg-stone-800/90 rounded-2xl border border-stone-200/60 dark:border-stone-700/60 gap-0.5 max-w-full overflow-x-auto"
            >
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;
                const displayLabel =
                  item.id === 'stages-milestones' && !showFullStagesLabel ? 'Stages' : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`px-3 py-1 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-stone-700/50'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400'
                      }`}
                    />
                    <span>{displayLabel}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </header>

    {/* Delete Profile Modal (Requirement 2) */}
    {profileToDelete && (
      <DeleteProfileModal
        isOpen={!!profileToDelete}
        onClose={() => setProfileToDelete(null)}
        profileToDelete={profileToDelete}
      />
    )}

    {/* Graduate Fetal Modal (Requirement 1 & 3) */}
    {fetalProfileToGraduate && (
      <GraduateFetalModal
        isOpen={!!fetalProfileToGraduate}
        onClose={() => setFetalProfileToGraduate(null)}
        fetalProfile={fetalProfileToGraduate}
        onGraduated={() => {
          setFetalProfileToGraduate(null);
          setActiveTab('dashboard');
        }}
      />
    )}

    {/* Attached Prenatal History Review Modal (Requirement 3) */}
    {babyProfileForHistory && (
      <Suspense fallback={null}>
        <AttachedPrenatalHistoryModal
          isOpen={!!babyProfileForHistory}
          onClose={() => setBabyProfileForHistory(null)}
          babyProfile={babyProfileForHistory}
        />
      </Suspense>
    )}
    </>
  );
};
