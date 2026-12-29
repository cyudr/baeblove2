import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { readActivityTimer, writeActivityTimer } from '../../../lib/activityTimerStore';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { playIdeaFor } from '../../../lib/playIdea';
import { announceStorageChange } from '../../../lib/sharedState';
import type { SkillGroups } from '../../../lib/skills';

/** One play idea for today, for a skill not seen yet. Start runs the Activity timer of the Routine tab. */
export const PlayIdeaCard: React.FC<{ groups: SkillGroups }> = ({ groups }) => {
  const { activeProfile } = useApp();
  const profileId = activeProfile?.id;
  const [running, setRunning] = useState(() => readActivityTimer(profileId, 'activity'));
  useEffect(() => {
    const read = () => setRunning(readActivityTimer(profileId, 'activity'));
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, [profileId]);

  const today = new Date();
  const dayNumber = Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000);
  const pick = playIdeaFor(groups, dayNumber);
  if (!pick) return null;
  const { skill, idea } = pick;
  const style = DATA_KINDS.activity;

  const start = () => {
    if (!profileId) return;
    writeActivityTimer(profileId, 'activity', { startMs: Date.now(), activity: idea.activity });
    // Shows the timer pill at once instead of at its next check.
    announceStorageChange(APP_CONFIG.activities.timerStorageKey);
  };

  return (
    <div className={`rounded-2xl p-3 flex items-center gap-3 ${style.soft}`}>
      <div className="min-w-0 flex-1">
        <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">Play idea for today: {skill.title.toLowerCase()}</div>
        <div className="mt-0.5 text-sm font-bold text-stone-900 dark:text-white">{idea.title}</div>
        <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-200">{idea.how}</p>
      </div>
      {running ? (
        <span className={`shrink-0 text-xs font-bold ${style.text}`}>Timer running</span>
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={!profileId}
          aria-label={`Start the timer for ${idea.title}`}
          className={`shrink-0 min-h-11 px-4 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${style.solid}`}
        >
          <Play className="w-4 h-4" />
          Start
        </button>
      )}
    </div>
  );
};
