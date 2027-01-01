import { RecentlyDeleted } from '../common/RecentlyDeleted';
import React, { useState } from 'react';
import { Music2, Pause, Pencil, Play, Plus, Repeat } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { matchSongsByLabels, usableLoopLabels } from '../../lib/songLabels';
import type { SongRecord } from '../../types';
import { SongFormSheet } from './settings/SongFormSheet';
import { SongPlayerCard } from './settings/SongPlayerCard';

/** Settings, Lullabies: the player on top, the playlist under it. */
export const SongListSettingsTab: React.FC = () => {
  const {
    activeSongs,
    currentSong,
    isSongPlaying,
    selectSong,
    songPlayerSettings,
    togglePlayCurrentSong,
  } = useApp();

  /** The open form: a song to edit, 'new' to add one, or null when closed. */
  const [formSong, setFormSong] = useState<SongRecord | 'new' | null>(null);
  const [notice, setNotice] = useState<{ text: string; isWarning: boolean } | null>(null);

  const maxSongs = APP_CONFIG.songs.maxSongs;
  const isFull = activeSongs.length >= maxSongs;
  const inLabelLoop = new Set(
    songPlayerSettings.loopMode === 'label'
      ? matchSongsByLabels(
          activeSongs,
          usableLoopLabels(activeSongs, songPlayerSettings.loopLabels),
          songPlayerSettings.loopLabelMatch
        ).map((s) => s.id)
      : []
  );

  const openForm = (target: SongRecord | 'new') => {
    setNotice(null);
    setFormSong(target);
  };

  return (
    <div className="space-y-3">
      <SongPlayerCard />

      {notice && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-2xl border text-xs font-semibold ${
            notice.isWarning
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Playlist</h3>
        </div>

        {activeSongs.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Music2 className="w-7 h-7 mx-auto text-stone-300 dark:text-stone-600" />
            <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
              No songs saved yet
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Add up to {maxSongs} YouTube, YouTube Music or audio links and play them from the top bar.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {activeSongs.map((song) => {
              const isSelected = currentSong?.id === song.id;
              const isPlayingThis = isSelected && isSongPlaying;
              const title = song.songName || 'Untitled song';
              return (
                <li
                  key={song.id}
                  className={`flex items-center pr-2 ${
                    isSelected ? 'bg-emerald-50/50 dark:bg-emerald-950/25' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      isSelected ? togglePlayCurrentSong() : selectSong(song.id, true)
                    }
                    aria-label={`${isPlayingThis ? 'Pause' : 'Play'} ${title}`}
                    className="flex-1 min-w-0 pl-4 pr-2 py-2.5 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPlayingThis
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      {isPlayingThis ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </span>
                    <span className="min-w-0 space-y-1">
                      <span className="block text-sm font-bold text-stone-900 dark:text-white break-words">
                        {title}
                        {inLabelLoop.has(song.id) && (
                          <Repeat
                            role="img"
                            aria-label="In the label loop"
                            className="inline-block w-3.5 h-3.5 ml-1.5 -mt-0.5 text-amber-600 dark:text-amber-400"
                          />
                        )}
                      </span>
                      {song.labels.length > 0 && (
                        <span className="flex flex-wrap gap-1">
                          {song.labels.map((label) => (
                            <span
                              key={label}
                              className="px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300"
                            >
                              {label}
                            </span>
                          ))}
                        </span>
                      )}
                      {song.remark && (
                        <span className="block text-xs text-stone-500 dark:text-stone-400 break-words">
                          {song.remark}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openForm(song)}
                    aria-label={`Edit ${title}`}
                    className="w-10 h-10 rounded-xl text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <button
        type="button"
        onClick={() => openForm('new')}
        disabled={isFull}
        className="w-full h-12 rounded-2xl border-2 border-dashed border-stone-300 dark:border-stone-700 text-sm font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-900 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-4 h-4" />
        <span>{isFull ? `Playlist full (${maxSongs} songs)` : 'Add a song'}</span>
      </button>

      <RecentlyDeleted sources={['songs']} card />

      {formSong !== null && (
        <SongFormSheet
          song={formSong === 'new' ? null : formSong}
          onClose={() => setFormSong(null)}
          onDone={(text, isWarning = false) => {
            setFormSong(null);
            setNotice({ text, isWarning });
          }}
        />
      )}
    </div>
  );
};
