export type SongSourceProvider =
  | 'youtube'
  | 'youtube-music'
  | 'audio'
  | 'spotify'
  | 'soundcloud'
  | 'vimeo'
  | 'external'
  | 'invalid';

export interface ParsedSongSource {
  provider: SongSourceProvider;
  label: string;
  normalizedUrl: string;
  videoId?: string;
  playlistId?: string;
  embedUrl?: string;
  supportsProgrammaticControls: boolean;
  isValid: boolean;
  error?: string;
}

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)(\?.*)?$/i;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Validates and classifies a user-supplied song URL.
 * Explicitly restricts schemes to https:/http: and validates extracted IDs against strict allowlists.
 */
export function parseSongUrl(rawInput: string | null | undefined): ParsedSongSource {
  const trimmed = (rawInput ?? '').trim();
  if (!trimmed) {
    return {
      provider: 'invalid',
      label: 'Invalid',
      normalizedUrl: '',
      supportsProgrammaticControls: false,
      isValid: false,
      error: 'Please enter a song URL.',
    };
  }

  let parsed: URL;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(candidate);
  } catch {
    return {
      provider: 'invalid',
      label: 'Invalid URL',
      normalizedUrl: '',
      supportsProgrammaticControls: false,
      isValid: false,
      error: 'Enter a valid http(s) URL (e.g. YouTube, YouTube Music, or direct MP3 link).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      provider: 'invalid',
      label: 'Unsupported',
      normalizedUrl: '',
      supportsProgrammaticControls: false,
      isValid: false,
      error: 'Only http:// and https:// URLs are supported.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const normalizedUrl = parsed.toString();

  // 1. YouTube & YouTube Music
  if (YOUTUBE_HOSTS.has(host)) {
    const isYtMusic = host === 'music.youtube.com';
    let videoId: string | undefined;
    let playlistId: string | undefined;

    const listParam = parsed.searchParams.get('list');
    if (listParam && YOUTUBE_PLAYLIST_ID_RE.test(listParam)) {
      playlistId = listParam;
    }

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg && YOUTUBE_VIDEO_ID_RE.test(seg)) {
        videoId = seg;
      }
    } else {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_VIDEO_ID_RE.test(vParam)) {
        videoId = vParam;
      } else {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (
          parts.length >= 2 &&
          (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') &&
          YOUTUBE_VIDEO_ID_RE.test(parts[1])
        ) {
          videoId = parts[1];
        }
      }
    }

    if (!videoId && !playlistId) {
      return {
        provider: 'invalid',
        label: isYtMusic ? 'YouTube Music' : 'YouTube',
        normalizedUrl,
        supportsProgrammaticControls: false,
        isValid: false,
        error: 'Could not find a valid YouTube video or playlist ID in this link.',
      };
    }

    const embedUrl = videoId
      ? `https://www.youtube.com/embed/${videoId}?enablejsapi=1`
      : `https://www.youtube.com/embed/videoseries?list=${playlistId}&enablejsapi=1`;

    return {
      provider: isYtMusic ? 'youtube-music' : 'youtube',
      label: isYtMusic ? 'YT Music' : 'YouTube',
      normalizedUrl,
      videoId,
      playlistId,
      embedUrl,
      supportsProgrammaticControls: true,
      isValid: true,
    };
  }

  // 2. Direct HTML5 Audio URL
  if (AUDIO_EXT_RE.test(parsed.pathname)) {
    return {
      provider: 'audio',
      label: 'Direct Audio',
      normalizedUrl,
      supportsProgrammaticControls: true,
      isValid: true,
    };
  }

  // 3. Spotify
  if (host === 'open.spotify.com') {
    const match = parsed.pathname.match(/^\/(track|album|playlist|episode)\/([A-Za-z0-9]{10,40})/);
    if (match) {
      return {
        provider: 'spotify',
        label: 'Spotify',
        normalizedUrl,
        embedUrl: `https://open.spotify.com/embed/${match[1]}/${match[2]}`,
        supportsProgrammaticControls: false,
        isValid: true,
      };
    }
  }

  // 4. SoundCloud
  if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
    const embedUrl = `https://w.soundcloud.com/player/?url=${encodeURIComponent(normalizedUrl)}&auto_play=true&visual=false`;
    return {
      provider: 'soundcloud',
      label: 'SoundCloud',
      normalizedUrl,
      embedUrl,
      supportsProgrammaticControls: false,
      isValid: true,
    };
  }

  // 5. Vimeo
  if (host === 'vimeo.com' || host === 'www.vimeo.com') {
    const vimeoMatch = parsed.pathname.match(/^\/(\d{4,15})/);
    if (vimeoMatch) {
      return {
        provider: 'vimeo',
        label: 'Vimeo',
        normalizedUrl,
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
        supportsProgrammaticControls: false,
        isValid: true,
      };
    }
  }

  // 6. Other valid http(s) URL (attempted as audio stream or external link)
  return {
    provider: 'external',
    label: 'Audio / Link',
    normalizedUrl,
    supportsProgrammaticControls: true,
    isValid: true,
  };
}
