import { describe, expect, it } from 'vitest';
import {
  getSongQueue,
  listSongLabels,
  matchSongsByLabels,
  normalizeSongLabels,
  pickNextSong,
  pickPreviousSong,
  repeatsCurrentSong,
} from '../src/lib/songLabels';
import {
  mergeSharedSongPlayerSettings,
  sanitizeSongPlayerSettings,
  songPlayerSettingsToStore,
} from '../src/context/appContextHelpers';
import type { SongRecord } from '../src/types';

const song = (id: number, ...labels: string[]): SongRecord => ({
  id, created_at: '', name: null, songName: `S${id}`, songURL: null, remark: null, volume: null, profile_id: null, labels,
});
const songs = [
  song(1, 'Bedtime', 'Piano'),
  song(2, 'Playtime'),
  song(3, 'bedtime'),
  song(4, 'Piano', 'Bedtime'),
];
const loop = (loopLabels: string[], loopLabelMatch: 'all' | 'any' = 'all', shuffle = false) =>
  ({ loopMode: 'label' as const, loopLabels, loopLabelMatch, shuffle });
const ids = (list: SongRecord[]) => list.map((s) => s.id);

describe('song labels', () => {
  it('cleans labels from the database, a spreadsheet or typing', () => {
    expect(normalizeSongLabels(null)).toEqual([]);
    expect(normalizeSongLabels('Bedtime, piano ,, PIANO')).toEqual(['Bedtime', 'piano']);
    expect(normalizeSongLabels('["Nap","White  noise"]')).toEqual(['Nap', 'White noise']);
    expect(normalizeSongLabels(['a', 'b', 'c', 'd', 'e', 'f'])).toHaveLength(5);
  });

  it('counts labels, ignoring case', () => {
    expect(listSongLabels(songs)).toEqual([
      { label: 'Bedtime', count: 3 },
      { label: 'Piano', count: 2 },
      { label: 'Playtime', count: 1 },
    ]);
  });

  it('combines labels with all or any', () => {
    expect(ids(matchSongsByLabels(songs, ['Bedtime', 'Piano'], 'all'))).toEqual([1, 4]);
    expect(ids(matchSongsByLabels(songs, ['Playtime', 'Piano'], 'any'))).toEqual([1, 2, 4]);
  });

  it('goes round the matching songs only', () => {
    const s = loop(['Bedtime', 'Piano']);
    expect(pickNextSong(songs, s, 1, true)?.id).toBe(4);
    expect(pickNextSong(songs, s, 4, true)?.id).toBe(1);
    expect(pickNextSong(songs, s, 2, true)?.id).toBe(4); // current song is outside the loop
    expect(pickPreviousSong(songs, s, 1)?.id).toBe(4);
    expect(pickNextSong(songs, loop(['Bedtime', 'Piano'], 'all', true), 1, true, () => 0.99)?.id).toBe(4);
  });

  it('repeats a loop of one song and falls back to every song when nothing matches', () => {
    expect(repeatsCurrentSong(songs, loop(['Playtime']), 2)).toBe(true);
    expect(repeatsCurrentSong(songs, loop(['Playtime']), 1)).toBe(false);
    expect(getSongQueue(songs, loop(['Playtime', 'Piano']))).toHaveLength(4);
    expect(getSongQueue(songs, loop(['Gone', 'Piano']))).toHaveLength(2);
  });

  it('keeps the other loop modes as they were', () => {
    const s = { loopLabels: [], loopLabelMatch: 'all' as const, shuffle: false };
    expect(pickNextSong(songs, { ...s, loopMode: 'off' }, 4, true)).toBeNull();
    expect(pickNextSong(songs, { ...s, loopMode: 'off' }, 4, false)?.id).toBe(1);
    expect(pickNextSong(songs, { ...s, loopMode: 'all' }, 4, true)?.id).toBe(1);
    expect(pickPreviousSong(songs, { ...s, loopMode: 'all' }, 1)?.id).toBe(4);
  });
});

describe('song player settings', () => {
  it('reads older saved settings and keeps in-between speeds', () => {
    expect(sanitizeSongPlayerSettings({ loopMode: 'all', playbackRate: 1.75 })).toMatchObject({
      loopMode: 'all', playbackRate: 1.75, loopLabels: [], loopLabelMatch: 'all',
    });
    expect(sanitizeSongPlayerSettings({ playbackRate: 1.1 }).playbackRate).toBe(1.1);
    expect(sanitizeSongPlayerSettings({ playbackRate: 9 }).playbackRate).toBe(2);
    expect(sanitizeSongPlayerSettings(null).playbackRate).toBe(1);
  });
});

describe('song player settings shared between devices', () => {
  const mine = sanitizeSongPlayerSettings({
    loopMode: 'label',
    loopLabels: ['Bedtime'],
    loopLabelMatch: 'any',
    selectedSongId: 4,
    sleepTimerMin: 30,
    volume: 40,
    playbackRate: 1,
  });

  it('saves everything before the first play', () => {
    const next = { ...mine, loopMode: 'all' as const };
    expect(songPlayerSettingsToStore(mine, next, null, false)).toEqual(next);
  });

  it('after play starts, saves only speed and mute and leaves the stored song and loop alone', () => {
    const stored = sanitizeSongPlayerSettings({ loopMode: 'one', selectedSongId: 2 });
    const otherSong = { ...mine, selectedSongId: 5, loopMode: 'all' as const };
    expect(songPlayerSettingsToStore(mine, otherSong, stored, true)).toBeNull();
    expect(
      songPlayerSettingsToStore(otherSong, { ...otherSong, playbackRate: 0.75 }, stored, true)
    ).toEqual({ ...stored, playbackRate: 0.75 });
  });

  it('keeps this device\'s song, loop, volume and sleep timer when another device saves', () => {
    const fullRowFromOlderVersion = sanitizeSongPlayerSettings({
      loopMode: 'all',
      selectedSongId: 9,
      volume: 90,
      playbackRate: 1.5,
      muted: true,
    });
    expect(mergeSharedSongPlayerSettings(mine, fullRowFromOlderVersion)).toEqual({
      ...mine,
      playbackRate: 1.5,
      muted: true,
    });
    expect(mergeSharedSongPlayerSettings(mine, {})).toEqual(mine);
  });
});
