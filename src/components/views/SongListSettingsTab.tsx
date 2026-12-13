import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';
import type { SongRecord } from '../../types';
import { parseSongUrl } from '../../utils/songUrlParser';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Moon,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

function formatCountdown(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SongListSettingsTab: React.FC = () => {
  const {
    activeSongs,
    addSongRecord,
    editSongRecord,
    removeSongRecord,
    songPlayerSettings,
    updateSongPlayerSettings,
    resetSongPlayerSettings,
    currentSong,
    isSongPlaying,
    songPlayerStatus,
    sleepTimerRemainingSec,
    showSongEmbedPreview,
    setShowSongEmbedPreview,
    selectSong,
    togglePlayCurrentSong,
    stopSongPlayback,
    playNextSong,
    playPreviousSong,
  } = useApp();

  const defaultSongVolume = APP_CONFIG.songs.defaultPlayerSettings.volume;
  const [editingSongId, setEditingSongId] = useState<number | null>(null);
  const [songName, setSongName] = useState('');
  const [songURL, setSongURL] = useState('');
  const [loggedBy, setLoggedBy] = useState(APP_CONFIG.songs.defaultLoggedBy);
  const [remark, setRemark] = useState('');
  const [songVolume, setSongVolume] = useState<number>(defaultSongVolume);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Per-song inline volume adjuster in Saved Songs list
  const [volumeEditorSongId, setVolumeEditorSongId] = useState<number | null>(null);
  const [volumeEditorValue, setVolumeEditorValue] = useState<number>(defaultSongVolume);
  const [isSavingInlineVolume, setIsSavingInlineVolume] = useState(false);
  const [isSavingTrackVolume, setIsSavingTrackVolume] = useState(false);

  const [isControlsExpanded, setIsControlsExpanded] = useState(false);
  const { resetAutoFoldTimer: resetControlsAutoFold } = useAutoFoldTimer(
    isControlsExpanded,
    () => setIsControlsExpanded(false)
  );

  const [isAddSongExpanded, setIsAddSongExpanded] = useState(false);
  const { resetAutoFoldTimer: resetAddSongAutoFold } = useAutoFoldTimer(
    isAddSongExpanded,
    () => setIsAddSongExpanded(false)
  );

  const maxSongs = APP_CONFIG.songs.maxSongs;
  const isAtCapacity = activeSongs.length >= maxSongs && editingSongId === null;

  const urlPreview = useMemo(() => {
    if (!songURL.trim()) return null;
    return parseSongUrl(songURL);
  }, [songURL]);

  const currentSongSource = useMemo(
    () => (currentSong?.songURL ? parseSongUrl(currentSong.songURL) : null),
    [currentSong?.songURL]
  );

  const persistCurrentSongVolume = async (nextVol: number) => {
    if (!currentSong) return;
    const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
    if (currentSong.volume === clamped) return;
    setIsSavingTrackVolume(true);
    try {
      await editSongRecord(currentSong.id, { volume: clamped });
    } finally {
      setIsSavingTrackVolume(false);
    }
  };

  const resetForm = () => {
    setEditingSongId(null);
    setSongName('');
    setSongURL('');
    setLoggedBy(APP_CONFIG.songs.defaultLoggedBy);
    setRemark('');
    setSongVolume(defaultSongVolume);
    setFormError(null);
  };

  const handleStartEdit = (song: SongRecord) => {
    setEditingSongId(song.id);
    setSongName(song.songName ?? '');
    setSongURL(song.songURL ?? '');
    setLoggedBy(song.name ?? APP_CONFIG.songs.defaultLoggedBy);
    setRemark(song.remark ?? '');
    setSongVolume(
      song.volume !== null && song.volume !== undefined && Number.isFinite(song.volume)
        ? Math.max(0, Math.min(100, Math.round(song.volume)))
        : defaultSongVolume
    );
    setFormError(null);
    setFormSuccess(null);
    setIsAddSongExpanded(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!songName.trim()) {
      setFormError('Please enter a custom song name.');
      return;
    }
    const parsed = parseSongUrl(songURL);
    if (!parsed.isValid) {
      setFormError(parsed.error || 'Please enter a valid song URL.');
      return;
    }

    const clampedVolume = Math.max(0, Math.min(100, Math.round(songVolume)));

    setIsSaving(true);
    try {
      if (editingSongId !== null) {
        const res = await editSongRecord(editingSongId, {
          songName: songName.trim(),
          songURL: parsed.normalizedUrl,
          name: loggedBy.trim() || APP_CONFIG.songs.defaultLoggedBy,
          remark: remark.trim() || null,
          volume: clampedVolume,
        });
        if (res.error) {
          setFormError(res.error);
          return;
        }
        setFormSuccess('Song updated in Supabase.');
        resetForm();
      } else {
        const res = await addSongRecord({
          songName: songName.trim(),
          songURL: parsed.normalizedUrl,
          name: loggedBy.trim() || APP_CONFIG.songs.defaultLoggedBy,
          remark: remark.trim() || null,
          volume: clampedVolume,
        });
        if (res.error) {
          setFormError(res.error);
          return;
        }
        setFormSuccess('Song added to your Song List.');
        resetForm();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSong = async (song: SongRecord) => {
    setFormError(null);
    setFormSuccess(null);
    const res = await removeSongRecord(song.id);
    if (res.error) {
      setFormError(res.error);
    } else {
      if (editingSongId === song.id) resetForm();
      setFormSuccess(`Removed "${song.songName || 'song'}".`);
    }
  };

  return (
    <div className="space-y-4">
      {/* ================================================================== */}
      {/* CARD 1: NOW PLAYING & PLAYBACK SETTINGS                            */}
      {/* ================================================================== */}
      <section
        onInput={resetControlsAutoFold}
        onFocusCapture={resetControlsAutoFold}
        onPointerDownCapture={resetControlsAutoFold}
        className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
      >
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isControlsExpanded}
          title={
            isControlsExpanded
              ? `Fold card (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
              : 'Expand card'
          }
          onClick={() => setIsControlsExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsControlsExpanded((prev) => !prev);
            }
          }}
          className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer select-none ${
            isControlsExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-52">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Music2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                Song List &amp; Playback Controls
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                {activeSongs.length} / {maxSongs} songs saved · Synced to Supabase
              </p>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center justify-end gap-2 ml-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {isControlsExpanded && currentSong && (
              <button
                type="button"
                onClick={() => setShowSongEmbedPreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                {showSongEmbedPreview ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide Player</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show Player</span>
                  </>
                )}
              </button>
            )}
            {isControlsExpanded && (
              <button
                type="button"
                onClick={resetSongPlayerSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                title="Reset loop, speed, volume, shuffle, and sleep timer to defaults"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Controls</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsControlsExpanded((prev) => !prev)}
              aria-label={
                isControlsExpanded
                  ? 'Fold Song List & Playback Controls'
                  : 'Expand Song List & Playback Controls'
              }
              className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {isControlsExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {isControlsExpanded && (
        <>
        {/* Now Playing Transport Bar */}
        <div className="p-5 border-b border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-950/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 flex items-center gap-2">
                <span>{isSongPlaying ? 'Now Playing' : 'Selected Song'}</span>
                {sleepTimerRemainingSec !== null && sleepTimerRemainingSec > 0 && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono tabular-nums normal-case">
                    <Moon className="w-3 h-3" />
                    <span>Sleep in {formatCountdown(sleepTimerRemainingSec)}</span>
                  </span>
                )}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-white break-words mt-0.5">
                {currentSong?.songName || 'No song selected yet'}
              </div>
              {currentSong && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {currentSongSource?.label || 'Link'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{songPlayerSettings.playbackRate}×</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {songPlayerSettings.loopMode === 'one'
                      ? 'Loop One'
                      : songPlayerSettings.loopMode === 'all'
                        ? 'Loop All'
                        : 'No Loop'}
                  </span>
                  {currentSong.remark && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="break-words [overflow-wrap:anywhere]">{currentSong.remark}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={playPreviousSong}
                disabled={activeSongs.length === 0}
                aria-label="Previous song"
                title="Previous song"
                className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayCurrentSong}
                disabled={!currentSong}
                aria-label={isSongPlaying ? 'Pause song' : 'Play song'}
                className={`h-9 px-4 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 shadow-xs ${
                  isSongPlaying
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950'
                    : 'bg-stone-900 hover:bg-stone-800 text-white dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900'
                }`}
              >
                {isSongPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={stopSongPlayback}
                disabled={!isSongPlaying}
                aria-label="Stop playback"
                title="Stop playback"
                className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => playNextSong(false)}
                disabled={activeSongs.length === 0}
                aria-label="Next song"
                title="Next song"
                className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>

          {songPlayerStatus && (
            <div className="mt-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{songPlayerStatus}</span>
            </div>
          )}
        </div>

        {/* Playback Settings Controls */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Loop Mode */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
              {songPlayerSettings.loopMode === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Repeat className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>Looping</span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
              {APP_CONFIG.songs.loopModes.map((opt) => {
                const active = songPlayerSettings.loopMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateSongPlayerSettings({ loopMode: opt.value })}
                    className={`px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playback Speed */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Playback Speed</span>
              </span>
              <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                {songPlayerSettings.playbackRate}×
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {APP_CONFIG.songs.playbackRates.map((rate) => {
                const active = songPlayerSettings.playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => updateSongPlayerSettings({ playbackRate: rate })}
                    className={`px-2 py-1 text-xs font-bold rounded-lg border font-mono tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </div>

          {/* Volume & Mute */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                {songPlayerSettings.muted || songPlayerSettings.volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>Volume</span>
                {currentSong && (
                  <span className="text-[10px] font-medium text-stone-400 dark:text-stone-500">
                    {isSavingTrackVolume ? 'Saving…' : '· Saved per track'}
                  </span>
                )}
              </span>
              <span className="text-xs font-extrabold text-stone-700 dark:text-stone-200 font-mono tabular-nums">
                {songPlayerSettings.muted ? 'Muted' : `${songPlayerSettings.volume}%`}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => updateSongPlayerSettings({ muted: !songPlayerSettings.muted })}
                aria-label={songPlayerSettings.muted ? 'Unmute' : 'Mute'}
                className="w-8 h-8 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 flex items-center justify-center shrink-0 cursor-pointer"
              >
                {songPlayerSettings.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={songPlayerSettings.muted ? 0 : songPlayerSettings.volume}
                onChange={(e) =>
                  updateSongPlayerSettings({ volume: Number(e.target.value), muted: false })
                }
                onMouseUp={(e) =>
                  void persistCurrentSongVolume(Number((e.target as HTMLInputElement).value))
                }
                onTouchEnd={(e) =>
                  void persistCurrentSongVolume(Number((e.target as HTMLInputElement).value))
                }
                onKeyUp={(e) =>
                  void persistCurrentSongVolume(Number((e.target as HTMLInputElement).value))
                }
                aria-label="Song playback volume"
                className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
              />
            </div>
          </div>

          {/* Sleep Timer, Shuffle & Auto-Next */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                <Moon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Sleep Timer &amp; Queue</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateSongPlayerSettings({ shuffle: !songPlayerSettings.shuffle })}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                    songPlayerSettings.shuffle
                      ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950'
                      : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <Shuffle className="w-3 h-3" />
                  <span>Shuffle</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSongPlayerSettings({ autoNext: !songPlayerSettings.autoNext })
                  }
                  className={`px-2 py-0.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                    songPlayerSettings.autoNext
                      ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950'
                      : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  Auto-Next
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {APP_CONFIG.songs.sleepTimerPresetsMin.map((mins) => {
                const active = songPlayerSettings.sleepTimerMin === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => updateSongPlayerSettings({ sleepTimerMin: mins })}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border font-mono tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                    }`}
                  >
                    {mins === 0 ? 'Off' : `${mins}m`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </>
        )}
      </section>

      {/* ================================================================== */}
      {/* CARD 2: ADD / EDIT SONG FORM                                       */}
      {/* ================================================================== */}
      <section
        onInput={resetAddSongAutoFold}
        onFocusCapture={resetAddSongAutoFold}
        onPointerDownCapture={resetAddSongAutoFold}
        className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
      >
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isAddSongExpanded}
          title={
            isAddSongExpanded
              ? `Fold card (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
              : 'Expand card'
          }
          onClick={() => setIsAddSongExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsAddSongExpanded((prev) => !prev);
            }
          }}
          className={`px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer select-none ${
            isAddSongExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">
              {editingSongId !== null ? 'Edit Saved Song' : 'Add Song to Playlist'}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Supports YouTube, YouTube Music, direct MP3/WAV/OGG audio links, Spotify, SoundCloud, and Vimeo (up to {maxSongs} songs)
            </p>
          </div>
          <div
            className="flex items-center gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {editingSongId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-xl cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAddSongExpanded((prev) => !prev)}
              aria-label={
                isAddSongExpanded
                  ? 'Fold Add Song to Playlist'
                  : 'Expand Add Song to Playlist'
              }
              className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {isAddSongExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {isAddSongExpanded && (
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="song-custom-name"
                className="block text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                Song Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="song-custom-name"
                type="text"
                value={songName}
                onChange={(e) => setSongName(e.target.value)}
                placeholder="e.g. Brahms Lullaby, Rain White Noise"
                maxLength={100}
                disabled={isAtCapacity}
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="song-url-input"
                className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                <span>
                  Song URL <span className="text-rose-500">*</span>
                </span>
                {urlPreview && (
                  <span
                    className={`text-[10px] font-semibold ${
                      urlPreview.isValid
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {urlPreview.isValid ? `Detected: ${urlPreview.label}` : urlPreview.label}
                  </span>
                )}
              </label>
              <input
                id="song-url-input"
                type="url"
                value={songURL}
                onChange={(e) => setSongURL(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://music.youtube.com/..."
                disabled={isAtCapacity}
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="song-logged-by"
                className="block text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                Caregiver
              </label>
              <input
                id="song-logged-by"
                type="text"
                value={loggedBy}
                onChange={(e) => setLoggedBy(e.target.value)}
                placeholder="Mum"
                maxLength={60}
                disabled={isAtCapacity}
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="song-volume-input"
                className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                <span className="inline-flex items-center gap-1">
                  {songVolume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>Track Volume</span>
                </span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {songVolume}%
                </span>
              </label>
              <div className="h-[34px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 flex items-center">
                <input
                  id="song-volume-input"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={songVolume}
                  onChange={(e) => setSongVolume(Number(e.target.value))}
                  disabled={isAtCapacity}
                  aria-label="Track playback volume"
                  className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer disabled:opacity-50"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="song-remark"
                className="block text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                Remark (Optional)
              </label>
              <input
                id="song-remark"
                type="text"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="e.g. Helps baby settle during night feeds"
                maxLength={200}
                disabled={isAtCapacity}
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
              />
            </div>
          </div>

          {formError && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{formSuccess}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
              {isAtCapacity
                ? `Limit of ${maxSongs} songs reached — delete or edit an existing song.`
                : `${maxSongs - activeSongs.length} of ${maxSongs} slots available`}
            </span>
            <button
              type="submit"
              disabled={isSaving || isAtCapacity}
              className="px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {editingSongId !== null ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Update Song'}</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Add Song'}</span>
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </section>

      {/* ================================================================== */}
      {/* CARD 3: SAVED SONGS LIST                                           */}
      {/* ================================================================== */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white">
            Saved Songs ({activeSongs.length}/{maxSongs})
          </h3>
          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            Click Play on any track or select from the top bar
          </span>
        </div>

        {activeSongs.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Music2 className="w-7 h-7 mx-auto text-stone-300 dark:text-stone-600" />
            <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
              No songs saved yet
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Add up to {maxSongs} YouTube, YouTube Music, or audio URLs above so you can play soothing lullabies or white noise right from the top bar.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {activeSongs.map((song, idx) => {
              const isSelected = currentSong?.id === song.id;
              const isPlayingThis = isSelected && isSongPlaying;
              const parsed = parseSongUrl(song.songURL);
              const resolvedTrackVolume =
                song.volume !== null && song.volume !== undefined && Number.isFinite(song.volume)
                  ? Math.max(0, Math.min(100, Math.round(song.volume)))
                  : defaultSongVolume;
              const isVolumeEditorOpen = volumeEditorSongId === song.id;

              return (
                <div
                  key={song.id}
                  className={`px-5 py-3.5 transition-colors ${
                    isSelected ? 'bg-emerald-50/50 dark:bg-emerald-950/25' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            togglePlayCurrentSong();
                          } else {
                            selectSong(song.id, true);
                          }
                        }}
                        aria-label={isPlayingThis ? `Pause ${song.songName}` : `Play ${song.songName}`}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isPlayingThis
                            ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950 shadow-xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 hover:text-emerald-800 dark:hover:text-emerald-300'
                        }`}
                      >
                        {isPlayingThis ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-stone-400 dark:text-stone-500 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-stone-900 dark:text-white break-words">
                            {song.songName || 'Untitled Song'}
                          </span>
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {parsed.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                          {song.songURL && (
                            <span className="break-words [overflow-wrap:anywhere] font-mono text-[11px]">
                              {song.songURL}
                            </span>
                          )}
                          {song.remark && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-stone-600 dark:text-stone-300">{song.remark}</span>
                            </>
                          )}
                          {song.name && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>by {song.name}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => {
                          if (isVolumeEditorOpen) {
                            setVolumeEditorSongId(null);
                          } else {
                            setVolumeEditorSongId(song.id);
                            setVolumeEditorValue(resolvedTrackVolume);
                          }
                        }}
                        title="Adjust volume for this song"
                        aria-label={`Adjust volume for ${song.songName || 'song'} (${resolvedTrackVolume}%)`}
                        aria-expanded={isVolumeEditorOpen}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer font-mono tabular-nums ${
                          isVolumeEditorOpen
                            ? 'bg-emerald-100 dark:bg-emerald-900/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                            : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-stone-100 dark:hover:bg-stone-700'
                        }`}
                      >
                        {resolvedTrackVolume === 0 ? (
                          <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>{resolvedTrackVolume}%</span>
                      </button>
                      {parsed.isValid && parsed.normalizedUrl && (
                        <a
                          href={parsed.normalizedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open song link"
                          aria-label={`Open ${song.songName} in new tab`}
                          className="p-2 text-stone-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStartEdit(song)}
                        aria-label={`Edit ${song.songName}`}
                        title="Edit song"
                        className="px-2.5 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSong(song)}
                        aria-label={`Delete ${song.songName}`}
                        title="Delete song"
                        className="p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isVolumeEditorOpen && (
                    <div className="mt-3 p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-200 shrink-0">
                        {volumeEditorValue === 0 ? (
                          <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>Song Volume</span>
                        <span className="font-mono tabular-nums w-9 text-right">
                          {volumeEditorValue}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={volumeEditorValue}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setVolumeEditorValue(nextVal);
                          if (isSelected) {
                            updateSongPlayerSettings({ volume: nextVal, muted: false });
                          }
                        }}
                        aria-label={`Adjust volume for ${song.songName || 'song'}`}
                        className="flex-1 min-w-[120px] accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isSavingInlineVolume}
                          onClick={async () => {
                            setIsSavingInlineVolume(true);
                            try {
                              const clamped = Math.max(
                                0,
                                Math.min(100, Math.round(volumeEditorValue))
                              );
                              await editSongRecord(song.id, { volume: clamped });
                              if (isSelected) {
                                updateSongPlayerSettings({ volume: clamped, muted: false });
                              }
                              setVolumeEditorSongId(null);
                            } finally {
                              setIsSavingInlineVolume(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isSavingInlineVolume ? 'Saving...' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              updateSongPlayerSettings({ volume: resolvedTrackVolume });
                            }
                            setVolumeEditorSongId(null);
                          }}
                          aria-label="Close volume adjuster"
                          className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
