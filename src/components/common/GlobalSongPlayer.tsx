import React, { useCallback, useEffect, useMemo, useRef } from 'react';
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

    const poll = window.setInterval(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        window.clearInterval(poll);
        resolve(window.YT);
      }
    }, 200);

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
    registerSongPlaybackController,
  } = useApp();

  const parsedSource = useMemo(
    () => (currentSong?.songURL ? parseSongUrl(currentSong.songURL) : null),
    [currentSong?.songURL]
  );

  const isYouTube = Boolean(
    parsedSource?.isValid &&
      (parsedSource.provider === 'youtube' || parsedSource.provider === 'youtube-music')
  );
  const isDirectAudio = Boolean(
    parsedSource?.isValid &&
      (parsedSource.provider === 'audio' || parsedSource.provider === 'external')
  );
  const isIframeWidget = Boolean(
    parsedSource?.isValid &&
      (parsedSource.provider === 'spotify' ||
        parsedSource.provider === 'soundcloud' ||
        parsedSource.provider === 'vimeo')
  );

  const ytSourceKey = isYouTube
    ? `${parsedSource?.videoId ?? ''}|${parsedSource?.playlistId ?? ''}`
    : '';

  const mountedRef = useRef<boolean>(true);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytInitializingRef = useRef<boolean>(false);
  const loadedYtKeyRef = useRef<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Refs to latest reactive values so YouTube callbacks & synchronous click handlers never read stale state
  const settingsRef = useRef(songPlayerSettings);
  const isPlayingRef = useRef(isSongPlaying);
  const playNextRef = useRef(playNextSong);
  const isYouTubeRef = useRef(isYouTube);
  const isDirectAudioRef = useRef(isDirectAudio);
  const parsedSourceRef = useRef(parsedSource);
  const ytSourceKeyRef = useRef(ytSourceKey);
  const lastPlayRequestAtRef = useRef<number>(0);
  const lastImperativePlayAtRef = useRef<number>(0);

  settingsRef.current = songPlayerSettings;
  isPlayingRef.current = isSongPlaying;
  playNextRef.current = playNextSong;
  isYouTubeRef.current = isYouTube;
  isDirectAudioRef.current = isDirectAudio;
  parsedSourceRef.current = parsedSource;
  ytSourceKeyRef.current = ytSourceKey;

  const applyYtSettings = useCallback((player: YTPlayerInstance) => {
    const cfg = settingsRef.current;
    try {
      player.setVolume(Math.max(0, Math.min(100, Math.round(cfg.volume))));
      if (cfg.muted) player.mute();
      else player.unMute();
      player.setPlaybackRate(cfg.playbackRate);
    } catch {
      // Ignore transient YouTube API readiness errors
    }
  }, []);

  const loadYtTrack = useCallback(
    (player: YTPlayerInstance, shouldPlay: boolean) => {
      const src = parsedSourceRef.current;
      const key = ytSourceKeyRef.current;
      if (!src || !key) return;
      try {
        if (shouldPlay) {
          lastPlayRequestAtRef.current = Date.now();
        }
        if (src.videoId) {
          if (shouldPlay) player.loadVideoById(src.videoId);
          else player.cueVideoById(src.videoId);
        } else if (src.playlistId) {
          if (shouldPlay) player.loadPlaylist({ list: src.playlistId, listType: 'playlist' });
          else player.cuePlaylist({ list: src.playlistId, listType: 'playlist' });
        }
        loadedYtKeyRef.current = key;
        applyYtSettings(player);
      } catch {
        // Ignore transient API errors
      }
    },
    [applyYtSettings]
  );

  // Register synchronous play/pause methods invoked directly inside the user's click gesture
  // so browsers never block first-click audio playback due to async effect timing.
  useEffect(() => {
    registerSongPlaybackController({
      play: (overrideSongUrl?: string | null) => {
        const now = Date.now();
        lastPlayRequestAtRef.current = now;
        lastImperativePlayAtRef.current = now;

        const targetParsed = overrideSongUrl ? parseSongUrl(overrideSongUrl) : parsedSourceRef.current;
        if (!targetParsed?.isValid) return;

        const targetIsYt =
          targetParsed.provider === 'youtube' || targetParsed.provider === 'youtube-music';
        const targetIsAudio =
          targetParsed.provider === 'audio' || targetParsed.provider === 'external';

        if (targetIsYt && ytPlayerRef.current && ytReadyRef.current) {
          const targetKey = `${targetParsed.videoId ?? ''}|${targetParsed.playlistId ?? ''}`;
          if (loadedYtKeyRef.current !== targetKey) {
            try {
              if (targetParsed.videoId) {
                ytPlayerRef.current.loadVideoById(targetParsed.videoId);
              } else if (targetParsed.playlistId) {
                ytPlayerRef.current.loadPlaylist({
                  list: targetParsed.playlistId,
                  listType: 'playlist',
                });
              }
              loadedYtKeyRef.current = targetKey;
              applyYtSettings(ytPlayerRef.current);
            } catch {
              // Ignore transient errors
            }
          } else {
            applyYtSettings(ytPlayerRef.current);
            try {
              ytPlayerRef.current.playVideo();
            } catch {
              // Ignore transient errors
            }
          }
        } else if (targetIsAudio && audioRef.current && targetParsed.normalizedUrl) {
          const audio = audioRef.current;
          const cfg = settingsRef.current;
          if (audio.src !== targetParsed.normalizedUrl) {
            audio.src = targetParsed.normalizedUrl;
            audio.load();
          }
          audio.volume = Math.max(0, Math.min(1, cfg.volume / 100));
          audio.muted = cfg.muted;
          audio.playbackRate = cfg.playbackRate;
          audio.loop = cfg.loopMode === 'one';
          void audio.play().catch(() => {
            // Handled gracefully by effect if browser requires fallback
          });
        }
      },
      pause: () => {
        lastPlayRequestAtRef.current = 0;
        if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore transient errors
          }
        }
        if (audioRef.current) {
          audioRef.current.pause();
        }
      },
    });
    return () => registerSongPlaybackController(null);
  }, [registerSongPlaybackController, applyYtSettings]);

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

  // Lazy-initialize the YouTube IFrame API & player ONLY when user plays or opens preview
  // (no background pre-warming). Uses component-lifetime mountedRef and a startup grace window
  // so the warm-up gap and YouTube's initial cue/pause transition stay invisible to the user.
  useEffect(() => {
    if (!isYouTube || !parsedSource) return;
    if (!isSongPlaying && !showSongEmbedPreview) return;
    if (ytPlayerRef.current || ytInitializingRef.current) return;

    ytInitializingRef.current = true;
    const initialVideoId = parsedSource.videoId;
    const initialPlaylistId = parsedSource.playlistId;
    const initialKey = ytSourceKey;

    if (isPlayingRef.current) {
      lastPlayRequestAtRef.current = Date.now();
    }

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (!mountedRef.current || !ytHostRef.current) {
          ytInitializingRef.current = false;
          return;
        }
        if (ytPlayerRef.current) {
          ytInitializingRef.current = false;
          return;
        }

        const targetEl = document.createElement('div');
        ytHostRef.current.replaceChildren(targetEl);

        const playerVars: Record<string, string | number> = {
          autoplay: isPlayingRef.current ? 1 : 0,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        };
        if (!initialVideoId && initialPlaylistId) {
          playerVars.listType = 'playlist';
          playerVars.list = initialPlaylistId;
        }

        const player = new YT.Player(targetEl, {
          height: '180',
          width: '320',
          videoId: initialVideoId ?? undefined,
          playerVars,
          events: {
            onReady: (ev) => {
              if (!mountedRef.current) return;
              ytReadyRef.current = true;
              ytInitializingRef.current = false;
              loadedYtKeyRef.current = initialKey;
              applyYtSettings(ev.target);
              setSongPlayerStatus(null);

              // Sync seamlessly if user switched songs or pressed Play during warm-up
              if (ytSourceKeyRef.current && ytSourceKeyRef.current !== initialKey) {
                loadYtTrack(ev.target, isPlayingRef.current);
              } else if (isPlayingRef.current) {
                lastPlayRequestAtRef.current = Date.now();
                try {
                  ev.target.playVideo();
                } catch {
                  // Ignore transient errors
                }
                // Silent safety nudge in case YouTube finishes cueing right after onReady
                window.setTimeout(() => {
                  if (!mountedRef.current || !isPlayingRef.current || !ytPlayerRef.current) return;
                  try {
                    const st = ev.target.getPlayerState();
                    if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) {
                      lastPlayRequestAtRef.current = Date.now();
                      ev.target.playVideo();
                    }
                  } catch {
                    // Ignore transient errors
                  }
                }, 450);
              }
            },
            onStateChange: (ev) => {
              if (!mountedRef.current) return;
              const state = ev.data;
              if (state === YT.PlayerState.PLAYING) {
                setSongPlayerStatus(null);
                applyYtSettings(ev.target);
                setIsSongPlaying(true);
              } else if (state === YT.PlayerState.PAUSED) {
                // Hide transient startup PAUSED emitted while YouTube warms up / cues the track
                if (Date.now() - lastPlayRequestAtRef.current < 2500) {
                  return;
                }
                setIsSongPlaying(false);
              } else if (state === YT.PlayerState.ENDED) {
                const cfg = settingsRef.current;
                if (cfg.loopMode === 'one') {
                  lastPlayRequestAtRef.current = Date.now();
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
              if (!mountedRef.current) return;
              setIsSongPlaying(false);
              setSongPlayerStatus(getYouTubeErrorMessage(ev.data));
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch((err) => {
        ytInitializingRef.current = false;
        if (!mountedRef.current) return;
        setIsSongPlaying(false);
        setSongPlayerStatus(
          err instanceof Error ? err.message : 'Unable to load YouTube playback engine.'
        );
      });
  }, [
    isYouTube,
    parsedSource,
    ytSourceKey,
    isSongPlaying,
    showSongEmbedPreview,
    applyYtSettings,
    loadYtTrack,
    setIsSongPlaying,
    setSongPlayerStatus,
  ]);

  // Drive track changes & reactive play/pause on the already-initialized YouTube player
  useEffect(() => {
    if (!isYouTube || !ytPlayerRef.current || !ytReadyRef.current) return;

    if (loadedYtKeyRef.current !== ytSourceKey) {
      loadYtTrack(ytPlayerRef.current, isSongPlaying);
      return;
    }

    // Avoid duplicate playVideo() when imperative click handler already triggered playback
    if (isSongPlaying && Date.now() - lastImperativePlayAtRef.current < 180) {
      return;
    }

    applyYtSettings(ytPlayerRef.current);
    try {
      if (isSongPlaying) {
        lastPlayRequestAtRef.current = Date.now();
        ytPlayerRef.current.playVideo();
      } else {
        ytPlayerRef.current.pauseVideo();
      }
    } catch {
      // Ignore transient errors
    }
  }, [
    isYouTube,
    ytSourceKey,
    isSongPlaying,
    songPlayRequestTick,
    applyYtSettings,
    loadYtTrack,
  ]);

  // Apply live YouTube volume / mute / speed changes without reloading video
  useEffect(() => {
    if (!isYouTube || !ytPlayerRef.current || !ytReadyRef.current) return;
    applyYtSettings(ytPlayerRef.current);
  }, [
    isYouTube,
    songPlayerSettings.volume,
    songPlayerSettings.muted,
    songPlayerSettings.playbackRate,
    applyYtSettings,
  ]);

  // Cleanup YouTube player on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
        ytInitializingRef.current = false;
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
      if (!audio.paused) {
        setSongPlayerStatus(null);
        return;
      }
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
