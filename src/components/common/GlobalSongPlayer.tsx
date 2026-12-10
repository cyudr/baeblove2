import React, { useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { parseSongUrl } from '../../utils/songUrlParser';
import { ExternalLink, Music2, X } from 'lucide-react';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  loadVideoById: (opts: string | { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: string | { videoId: string; startSeconds?: number }) => void;
  loadPlaylist: (opts: { list: string; listType: 'playlist'; index?: number }) => void;
  cuePlaylist: (opts: { list: string; listType: 'playlist'; index?: number }) => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube Player API.'));
      };
      document.head.appendChild(script);
    }

    // Safety polling fallback in case the callback fired before attachment
    const poll = window.setInterval(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        window.clearInterval(poll);
        resolve(window.YT);
      }
    }, 250);

    window.setTimeout(() => {
      window.clearInterval(poll);
    }, 15_000);
  });

  return ytApiPromise;
}

function getYouTubeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID. Check the song URL in Settings → Song List.';
    case 5:
      return 'Browser player could not play this YouTube stream.';
    case 100:
      return 'This YouTube video was removed or is private.';
    case 101:
    case 150:
      return 'The video owner disabled embedded playback. Try another YouTube upload of this song.';
    default:
      return 'Could not start playback for this YouTube link.';
  }
}

export const GlobalSongPlayer: React.FC = () => {
  const {
    currentSong,
    isSongPlaying,
    setIsSongPlaying,
    songPlayerSettings,
    songPlayRequestTick,
    playNextSong,
    setSongPlayerStatus,
    showSongEmbedPreview,
    setShowSongEmbedPreview,
  } = useApp();

  const parsedSource = useMemo(
    () => (currentSong?.songURL ? parseSongUrl(currentSong.songURL) : null),
    [currentSong?.songURL]
  );

  const isYouTube =
    parsedSource?.isValid &&
    (parsedSource.provider === 'youtube' || parsedSource.provider === 'youtube-music');
  const isDirectAudio =
    parsedSource?.isValid &&
    (parsedSource.provider === 'audio' || parsedSource.provider === 'external');
  const isIframeWidget =
    parsedSource?.isValid &&
    (parsedSource.provider === 'spotify' ||
      parsedSource.provider === 'soundcloud' ||
      parsedSource.provider === 'vimeo');

  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const loadedYtKeyRef = useRef<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Refs to latest callback/state values for YouTube event handlers
  const settingsRef = useRef(songPlayerSettings);
  const isPlayingRef = useRef(isSongPlaying);
  const playNextRef = useRef(playNextSong);
  settingsRef.current = songPlayerSettings;
  isPlayingRef.current = isSongPlaying;
  playNextRef.current = playNextSong;

  const ytSourceKey = isYouTube
    ? `${parsedSource?.videoId ?? ''}|${parsedSource?.playlistId ?? ''}`
    : '';

  // Pause HTML5 audio if switching away from direct audio
  useEffect(() => {
    if (!isDirectAudio && audioRef.current) {
      audioRef.current.pause();
    }
  }, [isDirectAudio]);

  // Pause YouTube if switching away from YouTube
  useEffect(() => {
    if (!isYouTube && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // Ignore teardown errors
      }
    }
  }, [isYouTube]);

  // Initialize & drive YouTube IFrame API player
  useEffect(() => {
    if (!isYouTube || !parsedSource) return;

    let cancelled = false;
    const videoId = parsedSource.videoId;
    const playlistId = parsedSource.playlistId;

    const applyYtSettings = (player: YTPlayerInstance) => {
      const cfg = settingsRef.current;
      try {
        player.setVolume(Math.max(0, Math.min(100, Math.round(cfg.volume))));
        if (cfg.muted) player.mute();
        else player.unMute();
        player.setPlaybackRate(cfg.playbackRate);
      } catch {
        // Ignore transient YouTube API readiness errors
      }
    };

    const loadCurrentTrack = (player: YTPlayerInstance, shouldPlay: boolean) => {
      try {
        if (videoId) {
          if (shouldPlay) player.loadVideoById(videoId);
          else player.cueVideoById(videoId);
        } else if (playlistId) {
          if (shouldPlay) player.loadPlaylist({ list: playlistId, listType: 'playlist' });
          else player.cuePlaylist({ list: playlistId, listType: 'playlist' });
        }
        loadedYtKeyRef.current = ytSourceKey;
        applyYtSettings(player);
      } catch {
        // Ignore transient API errors
      }
    };

    if (ytPlayerRef.current && ytReadyRef.current) {
      if (loadedYtKeyRef.current !== ytSourceKey) {
        loadCurrentTrack(ytPlayerRef.current, isSongPlaying);
      } else {
        applyYtSettings(ytPlayerRef.current);
        try {
          if (isSongPlaying) {
            ytPlayerRef.current.playVideo();
          } else {
            ytPlayerRef.current.pauseVideo();
          }
        } catch {
          // Ignore transient errors
        }
      }
      return;
    }

    // Only bootstrap YouTube IFrame API when user plays or opens preview
    if (!isSongPlaying && !showSongEmbedPreview) return;

    setSongPlayerStatus('Loading YouTube player...');
    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) return;
        if (ytPlayerRef.current) return;

        const targetEl = document.createElement('div');
        ytHostRef.current.replaceChildren(targetEl);

        const playerVars: Record<string, string | number> = {
          autoplay: isPlayingRef.current ? 1 : 0,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
        };
        if (!videoId && playlistId) {
          playerVars.listType = 'playlist';
          playerVars.list = playlistId;
        }

        const player = new YT.Player(targetEl, {
          height: '180',
          width: '320',
          videoId: videoId ?? undefined,
          playerVars,
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              loadedYtKeyRef.current = ytSourceKey;
              applyYtSettings(ev.target);
              setSongPlayerStatus(null);
              if (isPlayingRef.current) {
                ev.target.playVideo();
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const state = ev.data;
              if (state === YT.PlayerState.PLAYING) {
                setSongPlayerStatus(null);
                applyYtSettings(ev.target);
                setIsSongPlaying(true);
              } else if (state === YT.PlayerState.PAUSED) {
                setIsSongPlaying(false);
              } else if (state === YT.PlayerState.ENDED) {
                const cfg = settingsRef.current;
                if (cfg.loopMode === 'one') {
                  ev.target.seekTo(0, true);
                  ev.target.playVideo();
                } else if (cfg.loopMode === 'all' || cfg.autoNext) {
                  playNextRef.current(true);
                } else {
                  setIsSongPlaying(false);
                }
              }
            },
            onError: (ev) => {
              if (cancelled) return;
              setIsSongPlaying(false);
              setSongPlayerStatus(getYouTubeErrorMessage(ev.data));
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch((err) => {
        if (cancelled) return;
        setIsSongPlaying(false);
        setSongPlayerStatus(
          err instanceof Error ? err.message : 'Unable to load YouTube playback engine.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    isYouTube,
    parsedSource,
    ytSourceKey,
    isSongPlaying,
    songPlayRequestTick,
    showSongEmbedPreview,
    setIsSongPlaying,
    setSongPlayerStatus,
  ]);

  // Apply live YouTube volume / mute / speed changes without reloading video
  useEffect(() => {
    if (!isYouTube || !ytPlayerRef.current || !ytReadyRef.current) return;
    try {
      ytPlayerRef.current.setVolume(Math.max(0, Math.min(100, Math.round(songPlayerSettings.volume))));
      if (songPlayerSettings.muted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
      ytPlayerRef.current.setPlaybackRate(songPlayerSettings.playbackRate);
    } catch {
      // Ignore transient player state
    }
  }, [
    isYouTube,
    songPlayerSettings.volume,
    songPlayerSettings.muted,
    songPlayerSettings.playbackRate,
  ]);

  // Cleanup YouTube player on unmount
  useEffect(() => {
    return () => {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
    };
  }, []);

  // Drive HTML5 <audio> element for direct audio links
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isDirectAudio || !parsedSource?.normalizedUrl) return;

    if (audio.src !== parsedSource.normalizedUrl) {
      audio.src = parsedSource.normalizedUrl;
      audio.load();
    }
    audio.volume = Math.max(0, Math.min(1, songPlayerSettings.volume / 100));
    audio.muted = songPlayerSettings.muted;
    audio.playbackRate = songPlayerSettings.playbackRate;
    audio.loop = songPlayerSettings.loopMode === 'one';

    if (isSongPlaying) {
      setSongPlayerStatus(null);
      void audio.play().catch(() => {
        setIsSongPlaying(false);
        setSongPlayerStatus(
          'Browser blocked direct audio playback or this URL is not a direct audio stream.'
        );
      });
    } else {
      audio.pause();
    }
  }, [
    isDirectAudio,
    parsedSource?.normalizedUrl,
    isSongPlaying,
    songPlayRequestTick,
    songPlayerSettings.volume,
    songPlayerSettings.muted,
    songPlayerSettings.playbackRate,
    songPlayerSettings.loopMode,
    setIsSongPlaying,
    setSongPlayerStatus,
  ]);

  // Notify user for Spotify / SoundCloud / Vimeo widgets (controlled via embedded widget)
  useEffect(() => {
    if (isIframeWidget && isSongPlaying) {
      setShowSongEmbedPreview(true);
      setSongPlayerStatus(
        `${parsedSource?.label ?? 'Embedded'} player opened — use its player controls if playback requires a tap.`
      );
    }
  }, [isIframeWidget, isSongPlaying, parsedSource?.label, setShowSongEmbedPreview, setSongPlayerStatus]);

  const showFloatingDrawer = showSongEmbedPreview && Boolean(currentSong && parsedSource?.isValid);

  return (
    <>
      {/* Persistent HTML5 Audio element */}
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => {
          if (songPlayerSettings.loopMode === 'one') return;
          if (songPlayerSettings.loopMode === 'all' || songPlayerSettings.autoNext) {
            playNextSong(true);
          } else {
            setIsSongPlaying(false);
          }
        }}
        onError={() => {
          if (isDirectAudio && isSongPlaying) {
            setIsSongPlaying(false);
            setSongPlayerStatus(
              'Unable to play this audio URL directly. Use a YouTube, YouTube Music, or direct MP3/WAV link.'
            );
          }
        }}
        className="hidden"
      />

      {/* Persistent YouTube / Embed container: stays mounted off-screen when hidden so audio never interrupts */}
      <div
        className={
          showFloatingDrawer
            ? 'fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-40 w-[336px] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border border-stone-200 dark:border-stone-700 shadow-2xl overflow-hidden'
            : 'fixed -left-[9999px] -top-[9999px] w-[320px] h-[180px] opacity-0 pointer-events-none'
        }
        aria-hidden={!showFloatingDrawer}
      >
        {showFloatingDrawer && currentSong && (
          <div className="px-3 py-2 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 bg-stone-50/90 dark:bg-stone-950/70">
            <div className="flex items-center gap-1.5 min-w-0">
              <Music2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-bold text-stone-900 dark:text-white truncate">
                {currentSong.songName || 'Untitled Song'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {parsedSource?.normalizedUrl && (
                <a
                  href={parsedSource.normalizedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open source link in new tab"
                  className="p-1 rounded-lg text-stone-500 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowSongEmbedPreview(false)}
                title="Minimize player (keeps playing in background)"
                aria-label="Minimize song player"
                className="p-1 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* YouTube IFrame API mount host */}
        <div
          ref={ytHostRef}
          className={isYouTube ? 'w-full h-[180px] bg-stone-950' : 'hidden'}
        />

        {/* Allowlisted third-party embed (Spotify / SoundCloud / Vimeo) */}
        {showFloatingDrawer && isIframeWidget && parsedSource?.embedUrl && (
          <iframe
            key={parsedSource.embedUrl}
            src={parsedSource.embedUrl}
            title={currentSong?.songName || 'Song Player'}
            width="100%"
            height="152"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="border-0 block bg-stone-950"
          />
        )}
      </div>
    </>
  );
};
