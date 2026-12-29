import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import { PLAY_IDEAS } from '../src/data/playIdeas';
import { playIdeaFor } from '../src/lib/playIdea';
import { SKILLS, groupSkills } from '../src/lib/skills';
import { isTummyTime, minutesSince } from '../src/utils/activitySummary';
import type { ActivityRecord } from '../src/types';

const row = (r: Partial<ActivityRecord>) => ({ id: 1, kind: 'activity', ...r }) as ActivityRecord;

describe('play ideas', () => {
  it('belong to a skill of the list and an activity of the pick list', () => {
    const ids = new Set(SKILLS.map((s) => s.id));
    for (const [id, idea] of Object.entries(PLAY_IDEAS)) {
      expect(ids.has(id), id).toBe(true);
      expect(APP_CONFIG.activities.activityKinds).toContain(idea.activity);
    }
  });

  it('are for a skill not seen yet, and change by the day', () => {
    const groups = groupSkills(1.9, []);
    const ids = [0, 1, 2].map((d) => playIdeaFor(groups, d)!.skill.id);
    expect(new Set(ids).size).toBe(3);
    ids.forEach((id) => expect(groups.next.some((s) => s.id === id)).toBe(true));
    expect(playIdeaFor({ next: [], late: [] }, 0)).toBeNull();
  });
});

describe('tummy time today', () => {
  it('counts tummy time and tummy exercise, only from the start of the day', () => {
    const rows = [
      row({ activity: 'Tummy time', date: '2026-12-28', time: '23:55', end_date: '2026-12-29', end_time: '00:05' }),
      row({ activity: 'Tummy exercise', date: '2026-12-29', time: '10:30', end_date: '2026-12-29', end_time: '10:35' }),
      row({ activity: 'Play', date: '2026-12-29', time: '11:00', end_date: '2026-12-29', end_time: '11:30' }),
    ].filter(isTummyTime);
    expect(rows).toHaveLength(2);
    expect(minutesSince(rows, new Date('2026-12-29T00:00').getTime(), new Date('2026-12-29T16:00').getTime())).toBe(10);
  });
});
