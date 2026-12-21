import React, { useEffect, useCallback } from 'react';
import {
  SongRecord,
  SongPlayerSettings,
  MilkStashItem,
  MedicineCourse,
} from '../types';

export interface UseSongPlaybackInput {
  activeSongs: SongRecord[];
  currentSong: SongRecord;
  isSongPlayingRef: React.RefObject<boolean>;
  medicineCourses: MedicineCourse[];
  milkStashItems: MilkStashItem[];
  resolvedProfileId: string;
  setIsSongPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setSleepTimerEndsAtMs: React.Dispatch<React.SetStateAction<number | null>>;
  setSongPlayRequestTick: React.Dispatch<React.SetStateAction<number>>;
  setSongPlayerSettingsState: React.Dispatch<React.SetStateAction<SongPlayerSettings>>;
  setSongPlayerStatus: React.Dispatch<React.SetStateAction<string | null>>;
  songPausedByAlarmRef: React.RefObject<boolean>;
  songPlaybackControllerRef: React.RefObject<{
        play: (songUrl?: string | null, restartFromStart?: boolean, volumeOverride?: number | null) => void;
        pause: () => void;
    } | null>;
  songPlayerSettings: SongPlayerSettings;
  updateSongPlayerSettings: (updates: Partial<SongPlayerSettings>) => void;
}

/** Song player actions: select, play and pause, next and previous, and pausing for an alarm. Moved out of AppProvider with the code unchanged; AppProvider calls this hook at the same place. */
export function useSongPlayback({
  activeSongs,
  currentSong,
  isSongPlayingRef,
  medicineCourses,
  milkStashItems,
  resolvedProfileId,
  setIsSongPlaying,
  setSleepTimerEndsAtMs,
  setSongPlayRequestTick,
  setSongPlayerSettingsState,
  setSongPlayerStatus,
  songPausedByAlarmRef,
  songPlaybackControllerRef,
  songPlayerSettings,
  updateSongPlayerSettings,
}: UseSongPlaybackInput) {
  // Keep live player volume anchored to the currently selected song's saved `volume` column whenever
  // the user switches songs or the song's saved volume updates from settings / realtime sync.
  useEffect(() => {
    if (!currentSong) return;
    if (currentSong.volume === null || currentSong.volume === undefined) return;
    const clampedVol = Math.max(0, Math.min(100, Math.round(currentSong.volume)));
    setSongPlayerSettingsState((prev) => {
      if (prev.volume === clampedVol) return prev;
      return { ...prev, volume: clampedVol };
    });
  }, [currentSong?.id, currentSong?.volume]);

  const selectSong = useCallback(
    (songId: number | null, autoPlay = false) => {
      setSongPlayerStatus(null);
      const target = songId !== null ? activeSongs.find((s) => s.id === songId) : undefined;
      const targetVolume =
        target?.volume !== null && target?.volume !== undefined && Number.isFinite(target.volume)
          ? Math.max(0, Math.min(100, Math.round(target.volume)))
          : undefined;
      updateSongPlayerSettings(
        targetVolume !== undefined
          ? { selectedSongId: songId, volume: targetVolume }
          : { selectedSongId: songId }
      );
      if (autoPlay && songId !== null) {
        isSongPlayingRef.current = true;
        setIsSongPlaying(true);
        setSongPlayRequestTick((t) => t + 1);
        songPlaybackControllerRef.current?.play(target?.songURL ?? null, false, targetVolume ?? null);
      }
    },
    [activeSongs, updateSongPlayerSettings]
  );

  const togglePlayCurrentSong = useCallback(() => {
    if (!currentSong) return;
    songPausedByAlarmRef.current = false;
    setSongPlayerStatus(null);
    const songVol =
      currentSong.volume !== null && currentSong.volume !== undefined && Number.isFinite(currentSong.volume)
        ? Math.max(0, Math.min(100, Math.round(currentSong.volume)))
        : undefined;
    if (songPlayerSettings.selectedSongId !== currentSong.id) {
      updateSongPlayerSettings(
        songVol !== undefined
          ? { selectedSongId: currentSong.id, volume: songVol }
          : { selectedSongId: currentSong.id }
      );
    }
    const nextPlaying = !isSongPlayingRef.current;
    isSongPlayingRef.current = nextPlaying;
    setIsSongPlaying(nextPlaying);
    if (nextPlaying) {
      setSongPlayRequestTick((t) => t + 1);
      songPlaybackControllerRef.current?.play(currentSong.songURL ?? null, false, songVol ?? null);
    } else {
      songPlaybackControllerRef.current?.pause();
    }
  }, [currentSong, songPlayerSettings.selectedSongId, updateSongPlayerSettings]);

  // In-app alarms interrupt the song: pause it while the alarm rings, resume after Dismiss/Snooze.
  const pauseSongForAlarm = useCallback(() => {
    if (!isSongPlayingRef.current) return;
    songPausedByAlarmRef.current = true;
    isSongPlayingRef.current = false;
    setIsSongPlaying(false);
    songPlaybackControllerRef.current?.pause();
    setSongPlayerStatus('Paused for alarm — resumes when the alarm is dismissed or snoozed.');
  }, []);

  const resumeSongAfterAlarm = useCallback(() => {
    if (!songPausedByAlarmRef.current) return;
    songPausedByAlarmRef.current = false;
    setSongPlayerStatus(null);
    if (!currentSong || isSongPlayingRef.current) return;
    const songVol =
      currentSong.volume !== null && currentSong.volume !== undefined && Number.isFinite(currentSong.volume)
        ? Math.max(0, Math.min(100, Math.round(currentSong.volume)))
        : undefined;
    isSongPlayingRef.current = true;
    setIsSongPlaying(true);
    setSongPlayRequestTick((t) => t + 1);
    // Called synchronously inside the Dismiss/Snooze tap, so mobile browsers allow unmuted playback.
    songPlaybackControllerRef.current?.play(currentSong.songURL ?? null, false, songVol ?? null);
  }, [currentSong]);

  const stopSongPlayback = useCallback(() => {
    songPausedByAlarmRef.current = false;
    isSongPlayingRef.current = false;
    setIsSongPlaying(false);
    setSleepTimerEndsAtMs(null);
    songPlaybackControllerRef.current?.pause();
  }, []);

  const playNextSong = useCallback(
    (fromAutoEnd = false) => {
      if (activeSongs.length === 0) {
        isSongPlayingRef.current = false;
        setIsSongPlaying(false);
        return;
      }
      const currentIdx = currentSong ? activeSongs.findIndex((s) => s.id === currentSong.id) : -1;
      let nextIdx: number;

      if (songPlayerSettings.shuffle && activeSongs.length > 1) {
        let candidate = currentIdx;
        while (candidate === currentIdx) {
          candidate = Math.floor(Math.random() * activeSongs.length);
        }
        nextIdx = candidate;
      } else {
        const candidate = currentIdx + 1;
        if (candidate >= activeSongs.length) {
          if (fromAutoEnd && songPlayerSettings.loopMode !== 'all') {
            isSongPlayingRef.current = false;
            setIsSongPlaying(false);
            return;
          }
          nextIdx = 0;
        } else {
          nextIdx = candidate;
        }
      }

      const target = activeSongs[nextIdx];
      if (target) {
        const targetVol =
          target.volume !== null && target.volume !== undefined && Number.isFinite(target.volume)
            ? Math.max(0, Math.min(100, Math.round(target.volume)))
            : undefined;
        updateSongPlayerSettings(
          targetVol !== undefined
            ? { selectedSongId: target.id, volume: targetVol }
            : { selectedSongId: target.id }
        );
        isSongPlayingRef.current = true;
        setIsSongPlaying(true);
        setSongPlayRequestTick((t) => t + 1);
        songPlaybackControllerRef.current?.play(target.songURL ?? null, true, targetVol ?? null);
      }
    },
    [
      activeSongs,
      currentSong,
      songPlayerSettings.shuffle,
      songPlayerSettings.loopMode,
      updateSongPlayerSettings,
    ]
  );

  const playPreviousSong = useCallback(() => {
    if (activeSongs.length === 0) return;
    const currentIdx = currentSong ? activeSongs.findIndex((s) => s.id === currentSong.id) : 0;
    const prevIdx = currentIdx <= 0 ? activeSongs.length - 1 : currentIdx - 1;
    const target = activeSongs[prevIdx];
    if (target) {
      const targetVol =
        target.volume !== null && target.volume !== undefined && Number.isFinite(target.volume)
          ? Math.max(0, Math.min(100, Math.round(target.volume)))
          : undefined;
      updateSongPlayerSettings(
        targetVol !== undefined
          ? { selectedSongId: target.id, volume: targetVol }
          : { selectedSongId: target.id }
      );
      isSongPlayingRef.current = true;
      setIsSongPlaying(true);
      setSongPlayRequestTick((t) => t + 1);
      songPlaybackControllerRef.current?.play(target.songURL ?? null, true, targetVol ?? null);
    }
  }, [activeSongs, currentSong, updateSongPlayerSettings]);

  const activeMilkStashItems = milkStashItems
    .filter((item) => item.profileId === resolvedProfileId)
    .sort((a, b) => {
      const aKey = `${a.expressedDate}T${a.expressedTime || '00:00'}`;
      const bKey = `${b.expressedDate}T${b.expressedTime || '00:00'}`;
      return aKey.localeCompare(bKey); // FIFO: oldest first
    });

  const activeMedicineCourses = medicineCourses
    .filter((c) => c.profileId === resolvedProfileId)
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

  return {
    activeMedicineCourses,
    activeMilkStashItems,
    pauseSongForAlarm,
    playNextSong,
    playPreviousSong,
    resumeSongAfterAlarm,
    selectSong,
    stopSongPlayback,
    togglePlayCurrentSong,
  };
}
