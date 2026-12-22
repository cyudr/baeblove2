import { APP_CONFIG } from '../appConfig';
import type { SongLabelMatch, SongPlayerSettings, SongRecord } from '../types';

/** Song labels and which song plays next. Pure helpers, no screen. */

type LoopSettings = Pick<SongPlayerSettings, 'loopMode' | 'loopLabels' | 'loopLabelMatch' | 'shuffle'>;

export const songLabelKey = (label: string): string => label.trim().toLowerCase();

/** Cleans any stored or typed value into a label list: trimmed, no repeats (case ignored). */
export function cleanLabelList(raw: unknown): string[] {
  let list: unknown = raw;
  if (typeof list === 'string') {
    const text = list.trim();
    if (text.startsWith('[')) {
      try {
        list = JSON.parse(text);
      } catch {
        list = text;
      }
    }
    // Spreadsheets and typed text hold the labels as "Bedtime, Piano".
    if (typeof list === 'string') list = list.split(',');
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const label = item
      .replace(/,/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, APP_CONFIG.songs.maxLabelLength)
      .trim();
    const key = songLabelKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** The labels of one song: cleaned and limited to the allowed number. */
export const normalizeSongLabels = (raw: unknown): string[] =>
  cleanLabelList(raw).slice(0, APP_CONFIG.songs.maxLabelsPerSong);

export const sameSongLabels = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((label, i) => label === b[i]);

/** Every label used in the list, A to Z, with the number of songs that have it. */
export function listSongLabels(songs: SongRecord[]): Array<{ label: string; count: number }> {
  const byKey = new Map<string, { label: string; count: number }>();
  for (const song of songs) {
    for (const label of song.labels) {
      const found = byKey.get(songLabelKey(label));
      if (found) found.count += 1;
      else byKey.set(songLabelKey(label), { label, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Songs that have all (or any) of the labels. No labels means no match. */
export function matchSongsByLabels(
  songs: SongRecord[],
  labels: string[],
  match: SongLabelMatch
): SongRecord[] {
  const wanted = labels.map(songLabelKey);
  if (wanted.length === 0) return [];
  return songs.filter((song) => {
    const own = new Set(song.labels.map(songLabelKey));
    return match === 'any' ? wanted.some((k) => own.has(k)) : wanted.every((k) => own.has(k));
  });
}

/** The picked loop labels that at least one song still has (others are ignored). */
export function usableLoopLabels(songs: SongRecord[], labels: string[]): string[] {
  const inUse = new Set(songs.flatMap((s) => s.labels.map(songLabelKey)));
  return labels.filter((l) => inUse.has(songLabelKey(l)));
}

/** The songs that play in turn. A label loop that matches nothing falls back to every song. */
export function getSongQueue(songs: SongRecord[], settings: LoopSettings): SongRecord[] {
  if (settings.loopMode !== 'label') return songs;
  const matches = matchSongsByLabels(
    songs,
    usableLoopLabels(songs, settings.loopLabels),
    settings.loopLabelMatch
  );
  return matches.length > 0 ? matches : songs;
}

/** True when the current song simply repeats: Loop One, or a loop that holds only this song. */
export function repeatsCurrentSong(
  songs: SongRecord[],
  settings: LoopSettings,
  currentId: number | null
): boolean {
  if (settings.loopMode === 'one') return true;
  if (settings.loopMode === 'off' || currentId === null) return false;
  const queue = getSongQueue(songs, settings);
  return queue.length === 1 && queue[0].id === currentId;
}

/** The song after the current one, or null when playback should stop at the end of the list. */
export function pickNextSong(
  songs: SongRecord[],
  settings: LoopSettings,
  currentId: number | null,
  fromAutoEnd: boolean,
  random: () => number = Math.random
): SongRecord | null {
  const queue = getSongQueue(songs, settings);
  if (queue.length === 0) return null;
  if (settings.shuffle && queue.length > 1) {
    const others = queue.filter((s) => s.id !== currentId);
    return others[Math.floor(random() * others.length)];
  }
  // The current song may be outside the label loop: carry on from its place in the full list.
  const inQueue = new Set(queue.map((s) => s.id));
  const from = songs.findIndex((s) => s.id === currentId);
  const later = songs.slice(from + 1).find((s) => inQueue.has(s.id));
  if (later) return later;
  if (fromAutoEnd && settings.loopMode !== 'all' && settings.loopMode !== 'label') return null;
  return queue[0];
}

/** The song before the current one, going round to the last. */
export function pickPreviousSong(
  songs: SongRecord[],
  settings: LoopSettings,
  currentId: number | null
): SongRecord | null {
  const queue = getSongQueue(songs, settings);
  if (queue.length === 0) return null;
  const inQueue = new Set(queue.map((s) => s.id));
  const from = songs.findIndex((s) => s.id === currentId);
  const earlier = songs.slice(0, Math.max(0, from)).filter((s) => inQueue.has(s.id));
  return earlier[earlier.length - 1] ?? queue[queue.length - 1];
}
