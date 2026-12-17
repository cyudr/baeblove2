import React, { useEffect, useMemo, useState } from 'react';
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
import { CaregiverChips } from '../common/CaregiverChips';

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
    sleepTimerEndsAtMs,
    showSongEmbedPreview,
    setShowSongEmbedPreview,
    selectSong,
    togglePlayCurrentSong,
    stopSongPlayback,
    playNextSong,
    playPreviousSong,
  } = useApp();

  // The countdown ticks here only, while this screen is open.
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  useEffect(() => {
    if (sleepTimerEndsAtMs === null) {
      setSleepTimerRemainingSec(null);
      return;
    }
    const tick = () => setSleepTimerRemainingSec(Math.max(0, Math.ceil((sleepTimerEndsAtMs - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAtMs]);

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
        setFormSuccess('Song updated.');
        resetForm();
        setIsAddSongExpanded(false);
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
        setFormSuccess('Song added to your lullabies.');
        resetForm();
        setIsAddSongExpanded(false);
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

  const openAddSong = () => {
    resetForm();
    setFormSuccess(null);
    setIsAddSongExpanded(true);
  };

  return (
    <div className="space-y-3">
      {/* Now playing */}
      <section className="rounded-3xl bg-stone-900 dark:bg-stone-950 border border-stone-900 dark:border-stone-800 text-stone-50 p-4 space-y-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlayCurrentSong}
            disabled={!currentSong}
            aria-label={isSongPlaying ? 'Pause' : 'Play'}
            className="w-13 h-13 rounded-full bg-amber-400 text-stone-900 hover:bg-amber-300 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isSongPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-2 flex-wrap">
              <span>{isSongPlaying ? 'Now playing' : currentSong ? 'Paused' : 'Nothing selected'}</span>
              {sleepTimerRemainingSec !== null && sleepTimerRemainingSec > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-stone-300">
                  <Moon className="w-3 h-3" />
                  {formatCountdown(sleepTimerRemainingSec)}
                </span>
              )}
            </div>
            <div className="text-base font-bold break-words line-clamp-2">
              {currentSong?.songName || (activeSongs.length > 0 ? 'Pick a song below' : 'Add a song to start')}
            </div>
            {currentSong && (
              <div className="text-xs text-stone-400">{currentSongSource?.label || 'Link'}</div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={playPreviousSong}
              disabled={activeSongs.length === 0}
              aria-label="Previous song"
              className="w-10 h-10 rounded-xl border border-stone-700 text-stone-200 hover:bg-stone-800 disabled:opacity-40 flex items-center justify-center cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => playNextSong(false)}
              disabled={activeSongs.length === 0}
              aria-label="Next song"
              className="w-10 h-10 rounded-xl border border-stone-700 text-stone-200 hover:bg-stone-800 disabled:opacity-40 flex items-center justify-center cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>

        {songPlayerStatus && (
          <div className="px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-800/80 text-xs text-amber-100 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>{songPlayerStatus}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs text-stone-400">Sleep timer</div>
          <div className="flex flex-wrap gap-1.5">
            {APP_CONFIG.songs.sleepTimerPresetsMin.map((mins) => {
              const on = songPlayerSettings.sleepTimerMin === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={on}
                  onClick={() => updateSongPlayerSettings({ sleepTimerMin: mins })}
                  className={`h-9 px-3 rounded-xl border text-xs font-bold tabular-nums cursor-pointer ${on ? 'bg-amber-400 text-stone-900 border-amber-400' : 'bg-transparent text-stone-100 border-stone-600 hover:bg-stone-800'}`}
                >
                  {mins === 0 ? 'Off' : `${mins} min`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-stone-400">Loop</div>
          <div className="grid grid-cols-3 gap-1.5">
            {APP_CONFIG.songs.loopModes.map((opt) => {
              const on = songPlayerSettings.loopMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => updateSongPlayerSettings({ loopMode: opt.value })}
                  className={`h-9 px-2 rounded-xl border text-xs font-bold cursor-pointer ${on ? 'bg-amber-400 text-stone-900 border-amber-400' : 'bg-transparent text-stone-100 border-stone-600 hover:bg-stone-800'}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-stone-400">Speed</div>
          <div className="flex flex-wrap gap-1.5">
            {APP_CONFIG.songs.playbackRates.map((rate) => {
              const on = songPlayerSettings.playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={on}
                  onClick={() => updateSongPlayerSettings({ playbackRate: rate })}
                  className={`h-9 px-3 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer ${on ? 'bg-amber-400 text-stone-900 border-amber-400' : 'bg-transparent text-stone-100 border-stone-600 hover:bg-stone-800'}`}
                >
                  {rate}×
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsControlsExpanded((prev) => !prev)}
          aria-expanded={isControlsExpanded}
          className="w-full min-h-10 pt-2 border-t border-stone-800 flex items-center justify-between text-sm font-bold text-stone-100 cursor-pointer"
        >
          <span>More: volume, shuffle, player</span>
          {isControlsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </section>

      {isControlsExpanded && (
        <section
          onInput={resetControlsAutoFold}
          onFocusCapture={resetControlsAutoFold}
          onPointerDownCapture={resetControlsAutoFold}
          className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 space-y-3"
        >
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
                  <span className="text-[0.625rem] font-medium text-stone-400 dark:text-stone-500">
                    {isSavingTrackVolume ? 'Saving…' : '· Saved per track'}
                  </span>
                )}
              </span>
              <span className="text-xs font-black text-stone-700 dark:text-stone-200 font-mono tabular-nums">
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

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={songPlayerSettings.shuffle}
              onClick={() => updateSongPlayerSettings({ shuffle: !songPlayerSettings.shuffle })}
              className={`h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                songPlayerSettings.shuffle
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            <button
              type="button"
              aria-pressed={songPlayerSettings.autoNext}
              onClick={() => updateSongPlayerSettings({ autoNext: !songPlayerSettings.autoNext })}
              className={`h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                songPlayerSettings.autoNext
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
              }`}
            >
              Play next automatically
            </button>
            {currentSong && (
              <button
                type="button"
                onClick={() => setShowSongEmbedPreview((prev) => !prev)}
                className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {showSongEmbedPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showSongEmbedPreview ? 'Hide video player' : 'Show video player'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void stopSongPlayback()}
              disabled={!isSongPlaying}
              className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              onClick={resetSongPlayerSettings}
              className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset controls</span>
            </button>
          </div>
        </section>
      )}

      {(formSuccess || formError) && !isAddSongExpanded && (
        <div
          className={`px-4 py-2.5 rounded-2xl border text-xs font-semibold ${
            formError
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {formError || formSuccess}
        </div>
      )}

      {/* ================================================================== */}
      {/* CARD 3: SAVED SONGS LIST                                           */}
      {/* ================================================================== */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white">
            Playlist
          </h3>
          <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            Tap a song to play it here or from the top bar
          </span>
        </div>

        {activeSongs.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Music2 className="w-7 h-7 mx-auto text-stone-300 dark:text-stone-600" />
            <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
              No songs saved yet
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Add up to {maxSongs} YouTube, YouTube Music or audio links so you can play lullabies or white noise right from the top bar.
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
                          <span className="text-[0.6875rem] font-mono font-bold text-stone-400 dark:text-stone-500 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-stone-900 dark:text-white break-words">
                            {song.songName || 'Untitled Song'}
                          </span>
                          <span className="text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-400">
                            {parsed.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                          {song.songURL && (
                            <span className="break-words [overflow-wrap:anywhere] font-mono text-[0.6875rem]">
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
                        className="flex-1 min-w-[7.5rem] accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[0.6875rem] font-bold transition-colors cursor-pointer disabled:opacity-50"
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
                          className="bae-close -my-2 p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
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

      <button
        type="button"
        onClick={openAddSong}
        disabled={isAtCapacity}
        className="w-full h-12 rounded-2xl border-2 border-dashed border-stone-300 dark:border-stone-700 text-sm font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-900 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-4 h-4" />
        <span>{isAtCapacity ? `Playlist full (${maxSongs} songs)` : 'Add a song link'}</span>
      </button>

      {isAddSongExpanded && (
        <div className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-label={editingSongId !== null ? 'Edit song' : 'Add a song'}>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              setIsAddSongExpanded(false);
              resetForm();
            }}
            className="absolute inset-0 bg-stone-950/45 cursor-default"
          />
          <div
            onInput={resetAddSongAutoFold}
            onFocusCapture={resetAddSongAutoFold}
            onPointerDownCapture={resetAddSongAutoFold}
            className="bae-panel relative w-full max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-2 pb-3">
              <div>
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  {editingSongId !== null ? 'Edit song' : 'Add a song'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  YouTube, YouTube Music, MP3/WAV/OGG links, Spotify, SoundCloud or Vimeo
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddSongExpanded(false);
                  resetForm();
                }}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          <form onSubmit={handleSubmit} className="space-y-3.5">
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
                    className={`text-[0.625rem] font-semibold ${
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
              <CaregiverChips value={loggedBy} onChange={setLoggedBy} disabled={isAtCapacity} />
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
              <div className="h-[2.125rem] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 flex items-center">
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
            <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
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
          </div>
        </div>
      )}
    </div>
  );
};
