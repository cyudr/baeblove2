import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { parseSongUrl, type ParsedSongSource } from '../../utils/songUrlParser';
import { APP_CONFIG } from '../../appConfig';
import { repeatsCurrentSong } from '../../lib/songLabels';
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
  getCurrentTime: () => number;
  getDuration: () => number;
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

function isIPadOSBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isLegacyIPad = /iPad/i.test(ua);
  const isModernIPadOS =
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isLegacyIPad || isModernIPadOS;
}

function isSafariOrIOSBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iP(hone|ad|od)/i.test(ua) || isIPadOSBrowser();
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  return isIOS || isSafari;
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
    }, 150);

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
  if (typeof window !== 'undefined' && window.location?.origin) {
    params.set('origin', window.location.origin);
  }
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
      return 'Invalid YouTube video ID. Check the song link in Settings → Lullabies.';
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

/** Seconds left in the current YouTube track, or null when the player can't tell yet. */
function getYtSecondsLeft(player: YTPlayerInstance): number | null {
  try {
    const duration = player.getDuration();
    const current = player.getCurrentTime();
    if (!Number.isFinite(duration) || !Number.isFinite(current) || duration <= 0) return null;
    return duration - current;
  } catch {
    return null;
  }
}

export const GlobalSongPlayer: React.FC = () => {
  const {
    activeSongs,
    currentSong,
    isSongPlaying,
    setIsSongPlaying,
    songPlayerSettings,
    songPlayRequestTick,
    playNextSong,
    songPlayerStatus,
    setSongPlayerStatus,
    showSongEmbedPreview,
    setShowSongEmbedPreview,
    registerSongPlaybackController,
  } = useApp();

  const parsedSource = useMemo(
    () => (currentSong?.songURL ? parseSongUrl(currentSong.songURL) : null),
    [currentSong?.songURL]
  );

  // Loop One, or a label loop that holds only this song: it restarts without a new play request.
  const repeatsThisSong = useMemo(
    () => repeatsCurrentSong(activeSongs, songPlayerSettings, currentSong?.id ?? null),
    [activeSongs, songPlayerSettings, currentSong?.id]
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

  const isSafari = useMemo(() => isSafariOrIOSBrowser(), []);

  const mountedRef = useRef<boolean>(true);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytAttachingRef = useRef<boolean>(false);
  const loadedYtKeyRef = useRef<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const retryTimersRef = useRef<number[]>([]);
  const safariPendingUnlockRef = useRef<boolean>(false);

  // Refs to latest reactive values so YouTube callbacks & synchronous click handlers never read stale state
  const settingsRef = useRef(songPlayerSettings);
  const repeatsRef = useRef(repeatsThisSong);
  const isPlayingRef = useRef(isSongPlaying);
  const playNextRef = useRef(playNextSong);
  const parsedSourceRef = useRef(parsedSource);
  const ytSourceKeyRef = useRef(ytSourceKey);
  const lastPlayRequestAtRef = useRef<number>(0);
  const lastImperativePlayAtRef = useRef<number>(0);
  const lastEndHandledAtRef = useRef<number>(0);

  settingsRef.current = songPlayerSettings;
  repeatsRef.current = repeatsThisSong;
  isPlayingRef.current = isSongPlaying;
  playNextRef.current = playNextSong;
  parsedSourceRef.current = parsedSource;
  ytSourceKeyRef.current = ytSourceKey;

  const clearRetryTimers = useCallback(() => {
    retryTimersRef.current.forEach((id) => window.clearTimeout(id));
    retryTimersRef.current = [];
  }, []);

  const applyYtSettings = useCallback((player: YTPlayerInstance, volumeOverride?: number | null) => {
    const cfg = settingsRef.current;
    const rawVolume =
      volumeOverride !== undefined && volumeOverride !== null && Number.isFinite(volumeOverride)
        ? volumeOverride
        : cfg.volume;
    try {
      player.setVolume(Math.max(0, Math.min(100, Math.round(rawVolume))));
      if (cfg.muted) player.mute();
      else player.unMute();
      player.setPlaybackRate(cfg.playbackRate);
    } catch {
      // Ignore transient YouTube API readiness errors
    }
  }, []);

  /**
   * Background recovery sequence for Safari / iPadOS (zero YouTube popup):
   * 1. +350ms: second unmuted play trigger if iframe just finished booting.
   * 2. +1050ms: if still stuck in UNSTARTED (-1) or CUED (5), re-issue loadVideoById() to unstick iPadOS YouTube state machine.
   * 3. +2600ms: health check — if iPadOS Safari still blocked unmuted playback, reset isSongPlaying to false cleanly
   *    (so the Play button NEVER gets stuck showing Pause with silence) and arm silent next-tap recovery.
   */
  const scheduleBackgroundPlayRecovery = useCallback(
    (player: YTPlayerInstance, src: ParsedSongSource | null) => {
      clearRetryTimers();

      // Step 1 (+350ms): background second play trigger (handles ENDED/CUED stalls on loop restart)
      retryTimersRef.current.push(
        window.setTimeout(() => {
          if (!mountedRef.current || !isPlayingRef.current) return;
          try {
            const st = player.getPlayerState();
            if (st === 1 || st === 3) return;
            lastPlayRequestAtRef.current = Date.now();
            applyYtSettings(player);
            if (st === 0) {
              player.seekTo(0, true);
              sendYtPostMessage(ytIframeRef.current, 'seekTo', [0, true]);
            }
            player.playVideo();
            sendYtPostMessage(ytIframeRef.current, 'playVideo');
          } catch {
            // Ignore transient errors
          }
        }, 350)
      );

      // Step 2 (+1050ms): if still UNSTARTED (-1), ENDED (0), PAUSED (2), or CUED (5), reload from 0s
      retryTimersRef.current.push(
        window.setTimeout(() => {
          if (!mountedRef.current || !isPlayingRef.current) return;
          try {
            const st = player.getPlayerState();
            if (st === 1 || st === 3) return;
            lastPlayRequestAtRef.current = Date.now();
            if (src?.videoId && (st === -1 || st === 0 || st === 5)) {
              player.loadVideoById({ videoId: src.videoId, startSeconds: 0 });
            } else if (src?.playlistId && (st === -1 || st === 0 || st === 5)) {
              player.loadPlaylist({ list: src.playlistId, listType: 'playlist', index: 0 });
            } else {
              player.playVideo();
              sendYtPostMessage(ytIframeRef.current, 'playVideo');
            }
            applyYtSettings(player);
          } catch {
            // Ignore transient errors
          }
        }, 1050)
      );

      // Step 3 (+2600ms): final state truthfulness check so UI never stays stuck pretending to play
      retryTimersRef.current.push(
        window.setTimeout(() => {
          if (!mountedRef.current || !isPlayingRef.current) return;
          try {
            const st = player.getPlayerState();
            if (st === 1 || st === 3) return;
            // While the app is in the background (phone locked or another app open) keep the
            // "playing" intent; the visibility handler resumes the song when the app is back.
            if (typeof document !== 'undefined' && document.hidden) return;
            // Safari/iPadOS held unmuted autoplay: reset button to Play (never stuck on Pause!)
            // and arm silent next-tap unlock while keeping the YouTube player warm & ready.
            safariPendingUnlockRef.current = isSafari;
            isPlayingRef.current = false;
            setIsSongPlaying(false);
          } catch {
            // Ignore transient errors
          }
        }, 2600)
      );
    },
    [applyYtSettings, clearRetryTimers, isSafari, setIsSongPlaying]
  );

  const restartYouTubeFromStart = useCallback(
    (player: YTPlayerInstance, src: ParsedSongSource | null) => {
      lastPlayRequestAtRef.current = Date.now();
      isPlayingRef.current = true;
      safariPendingUnlockRef.current = false;
      applyYtSettings(player);
      try {
        player.seekTo(0, true);
        player.playVideo();
      } catch {
        if (src?.videoId) {
          try {
            player.loadVideoById({ videoId: src.videoId, startSeconds: 0 });
          } catch {
            // Ignore transient errors
          }
        }
      }
      sendYtPostMessage(ytIframeRef.current, 'seekTo', [0, true]);
      sendYtPostMessage(ytIframeRef.current, 'playVideo');
      scheduleBackgroundPlayRecovery(player, src);
    },
    [applyYtSettings, scheduleBackgroundPlayRecovery]
  );

  const handleYouTubeTrackEnded = useCallback(
    (player: YTPlayerInstance) => {
      const now = Date.now();
      if (now - lastEndHandledAtRef.current < 1200) return;
      lastEndHandledAtRef.current = now;

      clearRetryTimers();
      safariPendingUnlockRef.current = false;
      const cfg = settingsRef.current;
      if (repeatsRef.current) {
        restartYouTubeFromStart(player, parsedSourceRef.current);
        // Keep the app state on "playing": a stray PAUSED event at the end of the track may have
        // flipped it, which would make the play/pause effect pause the restarted song again.
        setIsSongPlaying(true);
      } else if (cfg.loopMode === 'all' || cfg.loopMode === 'label' || cfg.autoNext) {
        playNextRef.current(true);
      } else {
        isPlayingRef.current = false;
        setIsSongPlaying(false);
      }
    },
    [clearRetryTimers, restartYouTubeFromStart, setIsSongPlaying]
  );

  // Silent gesture listener for iPad/iOS Safari: if Safari held unmuted playback until a real tap,
  // the next Play tap (or touch anywhere while armed) starts the already-ready player synchronously
  // inside that touch event without ever popping up a YouTube drawer.
  useEffect(() => {
    if (!isSafari) return;
    const handleSilentUnlock = () => {
      if (!safariPendingUnlockRef.current) return;
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      safariPendingUnlockRef.current = false;
      try {
        const st = player.getPlayerState();
        if (st === 1 || st === 3) return;
        lastPlayRequestAtRef.current = Date.now();
        isPlayingRef.current = true;
        setIsSongPlaying(true);
        applyYtSettings(player);
        player.playVideo();
      } catch {
        // Ignore transient errors
      }
    };
    document.addEventListener('touchend', handleSilentUnlock, { capture: true, passive: true });
    document.addEventListener('pointerdown', handleSilentUnlock, { capture: true, passive: true });
    return () => {
      document.removeEventListener('touchend', handleSilentUnlock, { capture: true });
      document.removeEventListener('pointerdown', handleSilentUnlock, { capture: true });
    };
  }, [isSafari, applyYtSettings, setIsSongPlaying]);

  const loadYtTrack = useCallback(
    (player: YTPlayerInstance, src: ParsedSongSource, shouldPlay: boolean) => {
      const key = `${src.videoId ?? ''}|${src.playlistId ?? ''}`;
      if (!key || key === '|') return;
      try {
        if (shouldPlay) {
          lastPlayRequestAtRef.current = Date.now();
        } else {
          clearRetryTimers();
          safariPendingUnlockRef.current = false;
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
        if (shouldPlay) {
          scheduleBackgroundPlayRecovery(player, src);
        }
      } catch {
        // Ignore transient API errors
      }
    },
    [applyYtSettings, clearRetryTimers, scheduleBackgroundPlayRecovery]
  );

  // Mounts a YouTube <iframe> and attaches YT.Player immediately if the API script is already
  // cached, or once it loads. Used both for silent pre-warming (autoplay=false) and as a fallback
  // inside the user's Play tap if the pre-warmed player is not ready yet.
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
      iframe.height = '200';
      iframe.title = 'YouTube Song Player';
      iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
      iframe.setAttribute('allowfullscreen', '');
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

      const attachToYT = (YT: YTNamespace) => {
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
                    sendYtPostMessage(iframe, 'playVideo');
                  }
                  scheduleBackgroundPlayRecovery(ev.target, latestSrc);
                } catch {
                  // Ignore transient errors
                }
              } else {
                clearRetryTimers();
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
                clearRetryTimers();
                safariPendingUnlockRef.current = false;
                setSongPlayerStatus(null);
                applyYtSettings(ev.target);
                isPlayingRef.current = true;
                setIsSongPlaying(true);
              } else if (state === YT.PlayerState.PAUSED) {
                // Allow a brief 2000ms startup/loop-restart cue grace window, then reflect real PAUSED state
                if (Date.now() - lastPlayRequestAtRef.current < 2000) {
                  return;
                }
                // Some browsers (mobile Safari, the installed Home Screen app) report PAUSED right
                // as a track finishes, before or instead of ENDED. Treat that as the end of the
                // track so Loop One / Loop All / Auto Next carry on instead of stopping.
                if (isPlayingRef.current) {
                  const left = getYtSecondsLeft(ev.target);
                  if (left !== null && left <= APP_CONFIG.songs.endOfTrackPauseSec) {
                    handleYouTubeTrackEnded(ev.target);
                    return;
                  }
                }
                clearRetryTimers();
                safariPendingUnlockRef.current = false;
                isPlayingRef.current = false;
                setIsSongPlaying(false);
              } else if (state === YT.PlayerState.ENDED) {
                handleYouTubeTrackEnded(ev.target);
              }
            },
            onError: (ev) => {
              if (!mountedRef.current || ytIframeRef.current !== iframe) return;
              clearRetryTimers();
              safariPendingUnlockRef.current = false;
              isPlayingRef.current = false;
              setIsSongPlaying(false);
              setSongPlayerStatus(getYouTubeErrorMessage(ev.data));
            },
          },
        });

        ytPlayerRef.current = player;
      };

      // Attach synchronously if YT API script is already loaded (keeps iPadOS touch gesture intact!)
      if (window.YT && typeof window.YT.Player === 'function') {
        attachToYT(window.YT);
        return;
      }

      void loadYouTubeIframeApi()
        .then(attachToYT)
        .catch((err) => {
          ytAttachingRef.current = false;
          clearRetryTimers();
          if (!mountedRef.current) return;
          setSongPlayerStatus(
            err instanceof Error ? err.message : 'Unable to attach YouTube controls.'
          );
        });
    },
    [
      applyYtSettings,
      clearRetryTimers,
      handleYouTubeTrackEnded,
      loadYtTrack,
      scheduleBackgroundPlayRecovery,
      setIsSongPlaying,
      setSongPlayerStatus,
    ]
  );

  // Register synchronous play/pause methods invoked directly inside the user's click gesture
  useEffect(() => {
    registerSongPlaybackController({
      play: (
        overrideSongUrl?: string | null,
        restartFromStart = false,
        volumeOverride?: number | null
      ) => {
        const now = Date.now();
        lastPlayRequestAtRef.current = now;
        lastImperativePlayAtRef.current = now;
        isPlayingRef.current = true;
        safariPendingUnlockRef.current = false;

        if (volumeOverride !== undefined && volumeOverride !== null && Number.isFinite(volumeOverride)) {
          settingsRef.current = {
            ...settingsRef.current,
            volume: Math.max(0, Math.min(100, Math.round(volumeOverride))),
          };
        }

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
              let currentState = -1;
              try {
                currentState = ytPlayerRef.current.getPlayerState();
              } catch {
                currentState = -1;
              }
              if (restartFromStart || currentState === 0) {
                restartYouTubeFromStart(ytPlayerRef.current, targetParsed);
              } else {
                applyYtSettings(ytPlayerRef.current, volumeOverride);
                try {
                  // Call playVideo() synchronously inside the tap gesture on the already-cued player
                  ytPlayerRef.current.playVideo();
                } catch {
                  // Ignore transient errors
                }
                scheduleBackgroundPlayRecovery(ytPlayerRef.current, targetParsed);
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
              if (restartFromStart) {
                sendYtPostMessage(ytIframeRef.current, 'seekTo', [0, true]);
              }
              sendYtPostMessage(ytIframeRef.current, 'playVideo');
            }
          } else {
            // First click: create autoplay iframe synchronously inside the click gesture (no popup)
            mountAndAttachYouTubeIframe(targetParsed, true);
          }
        } else if (targetIsAudio && audioRef.current && targetParsed.normalizedUrl) {
          const audio = audioRef.current;
          const cfg = settingsRef.current;
          const effectiveVol =
            volumeOverride !== undefined && volumeOverride !== null && Number.isFinite(volumeOverride)
              ? Math.max(0, Math.min(100, Math.round(volumeOverride)))
              : cfg.volume;
          if (audio.src !== targetParsed.normalizedUrl) {
            audio.src = targetParsed.normalizedUrl;
            audio.load();
          } else if (restartFromStart || audio.ended) {
            try {
              audio.currentTime = 0;
            } catch {
              // Ignore seek errors on unready streams
            }
          }
          audio.volume = Math.max(0, Math.min(1, effectiveVol / 100));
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
        safariPendingUnlockRef.current = false;
        clearRetryTimers();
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
  }, [
    registerSongPlaybackController,
    applyYtSettings,
    clearRetryTimers,
    loadYtTrack,
    mountAndAttachYouTubeIframe,
    restartYouTubeFromStart,
    scheduleBackgroundPlayRecovery,
  ]);

  // Pause HTML5 audio if switching away from direct audio
  useEffect(() => {
    if (!isDirectAudio && audioRef.current) {
      audioRef.current.pause();
    }
  }, [isDirectAudio]);

  // Pause YouTube if switching away from YouTube
  useEffect(() => {
    if (!isYouTube) {
      clearRetryTimers();
      safariPendingUnlockRef.current = false;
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
  }, [isYouTube, clearRetryTimers]);

  // Pre-warm YouTube on every browser/device (iOS & iPadOS Safari, Android Chrome, desktop):
  // 1. Load the IFrame API script right away so YT.Player can attach synchronously.
  // 2. Shortly after, mount a silent cued player (autoplay=0). When the user taps Play, playVideo()
  //    runs synchronously on an already-ready player inside the tap gesture, which every mobile
  //    browser accepts as user-initiated unmuted playback, so a single tap is enough.
  useEffect(() => {
    if (!isYouTube || !parsedSource) return;
    if (ytIframeRef.current) return;

    if (isSongPlaying || showSongEmbedPreview) {
      mountAndAttachYouTubeIframe(parsedSource, isSongPlaying);
      return;
    }

    void loadYouTubeIframeApi().catch(() => {
      // Retried on demand when Play is tapped
    });
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prewarm = () => {
      if (!mountedRef.current || ytIframeRef.current) return;
      const latest = parsedSourceRef.current;
      if (!latest?.isValid) return;
      mountAndAttachYouTubeIframe(latest, false);
    };
    if (typeof idleWindow.requestIdleCallback === 'function') {
      const id = idleWindow.requestIdleCallback(prewarm, { timeout: 1500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(prewarm, 600);
    return () => window.clearTimeout(id);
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
          scheduleBackgroundPlayRecovery(ytPlayerRef.current, parsedSource);
        } else {
          clearRetryTimers();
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
        clearRetryTimers();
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
    clearRetryTimers,
    loadYtTrack,
    scheduleBackgroundPlayRecovery,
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

  // Safety monitor: catches YouTube ENDED state (0) even if an iframe onStateChange callback is missed
  useEffect(() => {
    if (!isYouTube || !isSongPlaying) return;
    const pollId = window.setInterval(() => {
      if (!mountedRef.current || !isPlayingRef.current) return;
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        const st = player.getPlayerState();
        if (st === 0) {
          handleYouTubeTrackEnded(player);
        }
      } catch {
        // Ignore transient API errors
      }
    }, 900);
    return () => window.clearInterval(pollId);
  }, [isYouTube, isSongPlaying, handleYouTubeTrackEnded]);

  // Loop One: jump back to the start just before the track ends, so YouTube never reaches ENDED.
  // A restart from ENDED needs a new play request, which phones refuse while the app is in the
  // background; a seek on a song that is still playing carries on without one.
  useEffect(() => {
    if (!isYouTube || !isSongPlaying) return;
    if (!repeatsThisSong || !parsedSource?.videoId) return;
    const leadSec = APP_CONFIG.songs.loopRestartLeadSec;
    const pollId = window.setInterval(() => {
      if (!mountedRef.current || !isPlayingRef.current) return;
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        if (player.getPlayerState() !== 1) return;
        const duration = player.getDuration();
        const left = getYtSecondsLeft(player);
        if (left === null || duration <= leadSec * 4 || left > leadSec) return;
        lastPlayRequestAtRef.current = Date.now();
        lastEndHandledAtRef.current = Date.now();
        player.seekTo(0, true);
      } catch {
        // Ignore transient API errors
      }
    }, 400);
    return () => window.clearInterval(pollId);
  }, [isYouTube, isSongPlaying, repeatsThisSong, parsedSource?.videoId]);

  // When the app comes back to the front (phone unlocked, back from another app), resume a song
  // that should still be playing but was stopped by the phone while in the background.
  useEffect(() => {
    if (!isYouTube) return;
    const onVisible = () => {
      if (document.hidden || !mountedRef.current || !isPlayingRef.current) return;
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        const st = player.getPlayerState();
        if (st === 1 || st === 3) return;
        if (st === 0) {
          handleYouTubeTrackEnded(player);
          return;
        }
        lastPlayRequestAtRef.current = Date.now();
        applyYtSettings(player);
        player.playVideo();
        scheduleBackgroundPlayRecovery(player, parsedSourceRef.current);
      } catch {
        // Ignore transient API errors
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isYouTube, handleYouTubeTrackEnded, applyYtSettings, scheduleBackgroundPlayRecovery]);

  // Cleanup YouTube player on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearRetryTimers();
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
  }, [clearRetryTimers]);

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
    audio.loop = repeatsThisSong;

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
    repeatsThisSong,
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
        preload={isDirectAudio ? 'auto' : 'none'}
        playsInline
        onEnded={() => {
          if (repeatsThisSong) {
            if (audioRef.current) {
              audioRef.current.currentTime = 0;
              void audioRef.current.play().catch(() => {
                // Ignore transient errors
              });
            }
            return;
          }
          if (
            songPlayerSettings.loopMode === 'all' ||
            songPlayerSettings.loopMode === 'label' ||
            songPlayerSettings.autoNext
          ) {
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

      {/* Persistent YouTube / Embed container: stays hidden in background unless user explicitly opens preview */}
      <div
        className={
          showFloatingDrawer
            ? 'fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-40 w-[21rem] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border border-stone-200 dark:border-stone-700 shadow-2xl overflow-hidden'
            : 'fixed bottom-0 right-0 w-[15rem] h-[12.5rem] opacity-[0.01] overflow-hidden pointer-events-none z-0'
        }
      >
        {showFloatingDrawer && currentSong && (
          <div className="px-3 py-2 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 bg-stone-50/90 dark:bg-stone-950/70">
            <div className="flex items-center gap-1.5 min-w-0">
              <Music2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-bold text-stone-900 dark:text-white break-words">
                {currentSong.songName || 'Untitled song'}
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
                className="bae-close -my-2 p-1 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {showFloatingDrawer && songPlayerStatus && (
          <div className="px-3 py-1.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200/70 dark:border-amber-800/60 text-[0.6875rem] font-medium text-amber-800 dark:text-amber-200">
            {songPlayerStatus}
          </div>
        )}

        {/* YouTube IFrame mount host */}
        <div
          ref={ytHostRef}
          className={
            showFloatingDrawer
              ? isYouTube
                ? 'w-full h-[11.25rem] bg-stone-950'
                : 'hidden'
              : 'w-full h-[12.5rem]'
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
