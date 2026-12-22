import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { useAutoFoldTimer } from '../../../hooks/useAutoFoldTimer';
import {
  getSongQueue,
  listSongLabels,
  matchSongsByLabels,
  songLabelKey,
  usableLoopLabels,
} from '../../../lib/songLabels';
import type { SongPlayerSettings } from '../../../types';

function formatCountdown(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const pill = (on: boolean) =>
  `h-9 px-3 rounded-xl border text-xs font-bold tabular-nums inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
    on
      ? 'bg-amber-400 text-stone-900 border-amber-400'
      : 'bg-transparent text-stone-100 border-stone-600 hover:bg-stone-800'
  }`;

const SECTION_LABEL = 'text-xs text-stone-400';

/** The dark "now playing" card in Settings, Lullabies: transport, sleep timer, loop, speed and volume. */
export const SongPlayerCard: React.FC = () => {
  const {
    activeSongs,
    editSongRecord,
    songPlayerSettings,
    updateSongPlayerSettings,
    resetSongPlayerSettings,
    currentSong,
    isSongPlaying,
    songPlayerStatus,
    sleepTimerEndsAtMs,
    showSongEmbedPreview,
    setShowSongEmbedPreview,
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
    const tick = () =>
      setSleepTimerRemainingSec(Math.max(0, Math.ceil((sleepTimerEndsAtMs - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAtMs]);

  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const { resetAutoFoldTimer } = useAutoFoldTimer(isMoreOpen, () => setIsMoreOpen(false));

  // Speed is shown while dragging and saved once, when the drag ends.
  const [draftRate, setDraftRate] = useState<number | null>(null);
  const shownRate = draftRate ?? songPlayerSettings.playbackRate;
  const commitRate = () => {
    if (draftRate === null) return;
    if (draftRate !== songPlayerSettings.playbackRate) {
      updateSongPlayerSettings({ playbackRate: draftRate });
    }
    setDraftRate(null);
  };

  const { loopMode, loopLabels, loopLabelMatch } = songPlayerSettings;
  const allLabels = useMemo(() => listSongLabels(activeSongs), [activeSongs]);
  const pickedLabels = usableLoopLabels(activeSongs, loopLabels);
  const pickedKeys = new Set(pickedLabels.map(songLabelKey));
  const matchCount = matchSongsByLabels(activeSongs, pickedLabels, loopLabelMatch).length;

  /** Changes the loop; when nothing plays, also lines up a song that is in the new loop. */
  const changeLoop = (
    updates: Partial<Pick<SongPlayerSettings, 'loopMode' | 'loopLabels' | 'loopLabelMatch'>>
  ) => {
    const queue = getSongQueue(activeSongs, { ...songPlayerSettings, ...updates });
    const first = queue[0];
    const lineUp = !isSongPlaying && first && !queue.some((s) => s.id === currentSong?.id);
    updateSongPlayerSettings({
      ...updates,
      ...(lineUp
        ? { selectedSongId: first.id, ...(first.volume !== null ? { volume: first.volume } : {}) }
        : {}),
    });
  };

  const toggleLoopLabel = (label: string) => {
    const key = songLabelKey(label);
    changeLoop({
      loopLabels: pickedKeys.has(key)
        ? pickedLabels.filter((l) => songLabelKey(l) !== key)
        : [...pickedLabels, label],
    });
  };

  const persistCurrentSongVolume = (value: number) => {
    const volume = Math.max(0, Math.min(100, Math.round(value)));
    if (currentSong && currentSong.volume !== volume) void editSongRecord(currentSong.id, { volume });
  };
  const saveVolumeFromEvent = (e: React.SyntheticEvent<HTMLInputElement>) =>
    persistCurrentSongVolume(Number(e.currentTarget.value));

  const { min: minRate, max: maxRate, step: rateStep } = APP_CONFIG.songs.playbackRateRange;
  const isSilent = songPlayerSettings.muted || songPlayerSettings.volume === 0;

  return (
    <section className="rounded-3xl bg-stone-900 dark:bg-stone-950 border border-stone-900 dark:border-stone-800 text-stone-50 p-4 space-y-3.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlayCurrentSong}
          disabled={!currentSong}
          aria-label={isSongPlaying ? 'Pause' : 'Play'}
          className="w-13 h-13 rounded-full bg-amber-400 text-stone-900 hover:bg-amber-300 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {isSongPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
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
            {currentSong?.songName ||
              (activeSongs.length > 0 ? 'Pick a song below' : 'Add a song to start')}
          </div>
          {currentSong && currentSong.labels.length > 0 && (
            <div className="text-xs text-stone-400 break-words">{currentSong.labels.join(' · ')}</div>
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
        <div className={SECTION_LABEL}>Loop</div>
        <div className="grid grid-cols-4 gap-1.5">
          {APP_CONFIG.songs.loopModes.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={loopMode === opt.value}
              onClick={() => changeLoop({ loopMode: opt.value })}
              className={pill(loopMode === opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {loopMode === 'label' &&
          (allLabels.length === 0 ? (
            <p className="text-xs text-stone-300">
              No labels yet. Tap the pencil on a song below to add some. All songs loop until then.
            </p>
          ) : (
            <div className="rounded-2xl bg-stone-800/70 p-3 space-y-2.5">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Labels to loop">
                {allLabels.map(({ label, count }) => {
                  const on = pickedKeys.has(songLabelKey(label));
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleLoopLabel(label)}
                      className={pill(on)}
                    >
                      <span>{label}</span>
                      <span className="font-mono font-medium opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-stone-300" aria-live="polite">
                  {pickedLabels.length === 0
                    ? 'Pick labels. All songs loop until then.'
                    : matchCount === 0
                      ? 'No song has all of these, so all songs loop.'
                      : `Looping ${matchCount} of ${activeSongs.length} songs`}
                </span>
                {pickedLabels.length > 1 && (
                  <div className="flex gap-1.5" role="group" aria-label="How to combine labels">
                    {APP_CONFIG.songs.labelMatchModes.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={loopLabelMatch === opt.value}
                        onClick={() => changeLoop({ loopLabelMatch: opt.value })}
                        className={pill(loopLabelMatch === opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
      </div>

      <div className="space-y-1.5">
        <div className={SECTION_LABEL}>Sleep timer</div>
        <div className="grid grid-cols-5 gap-1.5">
          {APP_CONFIG.songs.sleepTimerPresetsMin.map((mins) => (
            <button
              key={mins}
              type="button"
              aria-pressed={songPlayerSettings.sleepTimerMin === mins}
              onClick={() => updateSongPlayerSettings({ sleepTimerMin: mins })}
              className={`${pill(songPlayerSettings.sleepTimerMin === mins)} px-0!`}
            >
              {mins === 0 ? 'Off' : `${mins} min`}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className={SECTION_LABEL}>Speed</span>
          <span className="text-xs font-bold font-mono tabular-nums">{shownRate}x</span>
        </div>
        <input
          type="range"
          min={minRate}
          max={maxRate}
          step={rateStep}
          value={shownRate}
          onChange={(e) => setDraftRate(Number(e.target.value))}
          onPointerUp={commitRate}
          onTouchEnd={commitRate}
          onKeyUp={commitRate}
          onBlur={commitRate}
          aria-label="Play speed"
          aria-valuetext={`${shownRate}x`}
          className="block w-full h-8 accent-amber-400 cursor-pointer"
        />
        <div className="grid grid-cols-6 gap-1.5">
          {APP_CONFIG.songs.playbackRates.map((rate) => (
            <button
              key={rate}
              type="button"
              aria-pressed={shownRate === rate}
              onClick={() => {
                setDraftRate(null);
                updateSongPlayerSettings({ playbackRate: rate });
              }}
              className={`${pill(shownRate === rate)} px-0! font-mono`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>

      <div
        className="border-t border-stone-800 pt-2"
        onInput={resetAutoFoldTimer}
        onFocusCapture={resetAutoFoldTimer}
        onPointerDownCapture={resetAutoFoldTimer}
      >
        <button
          type="button"
          onClick={() => setIsMoreOpen((prev) => !prev)}
          aria-expanded={isMoreOpen}
          className="w-full min-h-10 flex items-center justify-between text-sm font-bold text-stone-100 cursor-pointer"
        >
          <span>More: volume, shuffle, player</span>
          {isMoreOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {isMoreOpen && (
          <div className="pt-2 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={SECTION_LABEL}>
                  {currentSong ? 'Volume, saved for this song' : 'Volume'}
                </span>
                <span className="text-xs font-bold font-mono tabular-nums">
                  {songPlayerSettings.muted ? 'Muted' : `${songPlayerSettings.volume}%`}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => updateSongPlayerSettings({ muted: !songPlayerSettings.muted })}
                  aria-label={songPlayerSettings.muted ? 'Unmute' : 'Mute'}
                  className={`${pill(false)} w-9 px-0! shrink-0`}
                >
                  {isSilent ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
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
                  onMouseUp={saveVolumeFromEvent}
                  onTouchEnd={saveVolumeFromEvent}
                  onKeyUp={saveVolumeFromEvent}
                  aria-label="Song playback volume"
                  className="w-full h-8 accent-amber-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={songPlayerSettings.shuffle}
                onClick={() => updateSongPlayerSettings({ shuffle: !songPlayerSettings.shuffle })}
                className={pill(songPlayerSettings.shuffle)}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Shuffle</span>
              </button>
              {loopMode === 'off' && (
                <button
                  type="button"
                  aria-pressed={songPlayerSettings.autoNext}
                  onClick={() => updateSongPlayerSettings({ autoNext: !songPlayerSettings.autoNext })}
                  className={pill(songPlayerSettings.autoNext)}
                >
                  Play next automatically
                </button>
              )}
              {currentSong && (
                <button
                  type="button"
                  onClick={() => setShowSongEmbedPreview((prev) => !prev)}
                  className={pill(false)}
                >
                  {showSongEmbedPreview ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>{showSongEmbedPreview ? 'Hide video player' : 'Show video player'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void stopSongPlayback()}
                disabled={!isSongPlaying}
                className={pill(false)}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
              <button type="button" onClick={resetSongPlayerSettings} className={pill(false)}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset controls</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
