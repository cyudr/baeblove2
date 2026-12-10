import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { parseSongUrl, type ParsedSongSource } from '../../utils/songUrlParser';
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

function buildYouTubeEmbedSrc(
  src: ParsedSongSource,
  autoplay: boolean,
  muted: boolean
): string | null {
  const params = new URLSearchParams({
    enablejsapi: '1',
    autoplay: autoplay ? '1' : '0',
    playsinline: '1',
    rel: '0',
    controls: '1',
  });
  if (muted) {
    params.set('mute', '1');
  }
  if (src.videoId) {
    return `https://www.youtube.com/embed/${encodeURIComponent(src.videoId)}?${params.toString()}`;
  }
  if (src.playlistId) {
    params.set('list', src.playlistId);
    return `https://www.youtube.com/embed/videoseries?${params.toString()}`;
  }
  return null;
}

function sendYtPostMessage(iframe: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  try {
    iframe?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*'
    );
  } catch {
    // Ignore cross-origin transient errors
  }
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
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytAttachingRef = useRef<boolean>(false);
  const loadedYtKeyRef = useRef<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Refs to latest reactive values so YouTube callbacks & synchronous click handlers never read stale state
  const settingsRef = useRef(songPlayerSettings);
  const isPlayingRef = useRef(isSongPlaying);
  const playNextRef = useRef(playNextSong);
  const parsedSourceRef = useRef(parsedSource);
  const ytSourceKeyRef = useRef(ytSourceKey);
  const lastPlayRequestAtRef = useRef<number>(0);
  const lastImperativePlayAtRef = useRef<number>(0);

  settingsRef.current = songPlayerSettings;
  isPlayingRef.current = isSongPlaying;
  playNextRef.current = playNextSong;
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
    (player: YTPlayerInstance, src: ParsedSongSource, shouldPlay: boolean) => {
      const key = `${src.videoId ?? ''}|${src.playlistId ?? ''}`;
      if (!key || key === '|') return;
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

  // Mounts a fresh YouTube <iframe> synchronously inside the user's click gesture (zero background
  // pre-warming!) so `autoplay=1` starts playing immediately on the first click, then silently
  // attaches the YouTube IFrame API for volume, speed, loop, pause, and next-track control.
  const mountAndAttachYouTubeIframe = useCallback(
    (src: ParsedSongSource, autoplay: boolean) => {
      if (!ytHostRef.current) return;
      const embedSrc = buildYouTubeEmbedSrc(src, autoplay, settingsRef.current.muted);
      if (!embedSrc) return;

      const key = `${src.videoId ?? ''}|${src.playlistId ?? ''}`;
      const iframe = document.createElement('iframe');
      iframe.id = 'baelove-yt-player-iframe';
      iframe.src = embedSrc;
      iframe.width = '320';
      iframe.height = '180';
      iframe.title = 'YouTube Song Player';
      iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
      iframe.style.border = '0';
      iframe.style.width = '100%';
      iframe.style.height = '100%';
      iframe.style.display = 'block';

      ytHostRef.current.replaceChildren(iframe);
      ytIframeRef.current = iframe;
      loadedYtKeyRef.current = key;
      ytReadyRef.current = false;

      if (ytAttachingRef.current) return;
      ytAttachingRef.current = true;

      void loadYouTubeIframeApi()
        .then((YT) => {
          if (!mountedRef.current || ytIframeRef.current !== iframe) {
            ytAttachingRef.current = false;
            return;
          }
          if (ytPlayerRef.current) {
            ytAttachingRef.current = false;
            return;
          }

          const player = new YT.Player(iframe, {
            events: {
              onReady: (ev) => {
                if (!mountedRef.current || ytIframeRef.current !== iframe) return;
                ytReadyRef.current = true;
                ytAttachingRef.current = false;
                applyYtSettings(ev.target);
                setSongPlayerStatus(null);

                const latestSrc = parsedSourceRef.current;
                const latestKey = ytSourceKeyRef.current;
                if (latestSrc && latestKey && latestKey !== loadedYtKeyRef.current) {
                  loadYtTrack(ev.target, latestSrc, isPlayingRef.current);
                  return;
                }

                if (isPlayingRef.current) {
                  try {
                    const st = ev.target.getPlayerState();
                    if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) {
                      lastPlayRequestAtRef.current = Date.now();
                      ev.target.playVideo();
                    }
                  } catch {
                    // Ignore transient errors
                  }
                } else {
                  try {
                    ev.target.pauseVideo();
                  } catch {
                    // Ignore transient errors
                  }
                }
              },
              onStateChange: (ev) => {
                if (!mountedRef.current || ytIframeRef.current !== iframe) return;
                const state = ev.data;
                if (state === YT.PlayerState.PLAYING) {
                  setSongPlayerStatus(null);
                  applyYtSettings(ev.target);
                  setIsSongPlaying(true);
                } else if (state === YT.PlayerState.PAUSED) {
                  // Hide transient startup PAUSED while YouTube buffers/cues after Play click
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
                if (!mountedRef.current || ytIframeRef.current !== iframe) return;
                setIsSongPlaying(false);
                setSongPlayerStatus(getYouTubeErrorMessage(ev.data));
              },
            },
          });

          ytPlayerRef.current = player;
        })
        .catch((err) => {
          ytAttachingRef.current = false;
          if (!mountedRef.current) return;
          setSongPlayerStatus(
            err instanceof Error ? err.message : 'Unable to attach YouTube controls.'
          );
        });
    },
    [applyYtSettings, loadYtTrack, setIsSongPlaying, setSongPlayerStatus]
  );

  // Register synchronous play/pause methods invoked directly inside the user's click gesture
  useEffect(() => {
    registerSongPlaybackController({
      play: (overrideSongUrl?: string | null) => {
        const now = Date.now();
        lastPlayRequestAtRef.current = now;
        lastImperativePlayAtRef.current = now;
        isPlayingRef.current = true;

        const targetParsed = overrideSongUrl ? parseSongUrl(overrideSongUrl) : parsedSourceRef.current;
        if (!targetParsed?.isValid) return;

        const targetIsYt =
          targetParsed.provider === 'youtube' || targetParsed.provider === 'youtube-music';
        const targetIsAudio =
          targetParsed.provider === 'audio' || targetParsed.provider === 'external';

        if (targetIsYt) {
          const targetKey = `${targetParsed.videoId ?? ''}|${targetParsed.playlistId ?? ''}`;
          parsedSourceRef.current = targetParsed;
          ytSourceKeyRef.current = targetKey;
          if (ytPlayerRef.current && ytReadyRef.current) {
            if (loadedYtKeyRef.current !== targetKey) {
              loadYtTrack(ytPlayerRef.current, targetParsed, true);
            } else {
              applyYtSettings(ytPlayerRef.current);
              try {
                ytPlayerRef.current.playVideo();
              } catch {
                // Ignore transient errors
              }
            }
          } else if (ytIframeRef.current) {
            // Iframe exists while YT API is attaching
            if (loadedYtKeyRef.current !== targetKey) {
              const nextSrc = buildYouTubeEmbedSrc(targetParsed, true, settingsRef.current.muted);
              if (nextSrc) {
                ytIframeRef.current.src = nextSrc;
                loadedYtKeyRef.current = targetKey;
              }
            } else {
              sendYtPostMessage(ytIframeRef.current, 'playVideo');
            }
          } else {
            // First click: create autoplay iframe synchronously inside the click gesture
            mountAndAttachYouTubeIframe(targetParsed, true);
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
            // Fallback handled in audio effect
          });
        }
      },
      pause: () => {
        isPlayingRef.current = false;
        lastPlayRequestAtRef.current = 0;
        if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore transient errors
          }
        } else if (ytIframeRef.current) {
          sendYtPostMessage(ytIframeRef.current, 'pauseVideo');
        }
        if (audioRef.current) {
          audioRef.current.pause();
        }
      },
    });
    return () => registerSongPlaybackController(null);
  }, [registerSongPlaybackController, applyYtSettings, loadYtTrack, mountAndAttachYouTubeIframe]);

  // Pause HTML5 audio if switching away from direct audio
  useEffect(() => {
    if (!isDirectAudio && audioRef.current) {
      audioRef.current.pause();
    }
  }, [isDirectAudio]);

  // Pause YouTube if switching away from YouTube
  useEffect(() => {
    if (!isYouTube) {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // Ignore teardown errors
        }
      } else if (ytIframeRef.current) {
        sendYtPostMessage(ytIframeRef.current, 'pauseVideo');
      }
    }
  }, [isYouTube]);

  // Mount YouTube iframe lazily if user opens preview drawer before pressing Play,
  // or if playback was triggered reactively (e.g. auto-next from another provider)
  useEffect(() => {
    if (!isYouTube || !parsedSource) return;
    if (!isSongPlaying && !showSongEmbedPreview) return;
    if (ytIframeRef.current) return;

    mountAndAttachYouTubeIframe(parsedSource, isSongPlaying);
  }, [
    isYouTube,
    parsedSource,
    isSongPlaying,
    showSongEmbedPreview,
    mountAndAttachYouTubeIframe,
  ]);

  // Drive reactive track changes & play/pause on the already-initialized YouTube player
  useEffect(() => {
    if (!isYouTube || !parsedSource) return;

    if (ytPlayerRef.current && ytReadyRef.current) {
      if (loadedYtKeyRef.current !== ytSourceKey) {
        loadYtTrack(ytPlayerRef.current, parsedSource, isSongPlaying);
        return;
      }

      // Skip redundant playVideo() right after synchronous click handler already fired
      if (isSongPlaying && Date.now() - lastImperativePlayAtRef.current < 250) {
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
      return;
    }

    // If iframe exists while YT API is still attaching, keep track/pause synced
    if (ytIframeRef.current) {
      if (loadedYtKeyRef.current !== ytSourceKey) {
        const nextSrc = buildYouTubeEmbedSrc(parsedSource, isSongPlaying, settingsRef.current.muted);
        if (nextSrc) {
          ytIframeRef.current.src = nextSrc;
          loadedYtKeyRef.current = ytSourceKey;
        }
      } else if (!isSongPlaying) {
        sendYtPostMessage(ytIframeRef.current, 'pauseVideo');
      }
    }
  }, [
    isYouTube,
    parsedSource,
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
      }
      ytIframeRef.current = null;
      ytReadyRef.current = false;
      ytAttachingRef.current = false;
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

      {/* Persistent YouTube / Embed container: kept at >=200x200 inside viewport when minimized so YouTube/browsers never reject or throttle playback */}
      <div
        className={
          showFloatingDrawer
            ? 'fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-40 w-[336px] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border border-stone-200 dark:border-stone-700 shadow-2xl overflow-hidden'
            : 'fixed bottom-0 right-0 w-[240px] h-[200px] opacity-[0.001] overflow-hidden pointer-events-none -z-10'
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

        {/* YouTube IFrame mount host */}
        <div
          ref={ytHostRef}
          className={
            showFloatingDrawer
              ? isYouTube
                ? 'w-full h-[180px] bg-stone-950'
                : 'hidden'
              : 'w-full h-[200px]'
          }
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
