import { describe, expect, it } from 'vitest';
import { CDC_MILESTONES, LEGACY_MILESTONES } from '../src/data/milestonesData';
import { SG_DEV_ITEM_BY_ID } from '../src/data/sgChildHealthBooklet';
import { SKILLS, groupSkills } from '../src/lib/skills';

const tick = (milestoneId: string, dateAchieved = '2026-12-20') => ({ milestoneId, profileId: 'p', dateAchieved });
const twoMonthTicks = CDC_MILESTONES.filter((m) => m.ageMonthBracket === 2).map((m) => tick(m.id));

describe('SKILLS', () => {
  it('holds every CDC and booklet item exactly once', () => {
    const ids = SKILLS.flatMap((s) => s.ids);
    expect(new Set(ids).size).toBe(ids.length);
    [...CDC_MILESTONES.map((m) => m.id), ...SG_DEV_ITEM_BY_ID.keys()].forEach((id) => expect(ids).toContain(id));
    const known = new Set([...CDC_MILESTONES, ...LEGACY_MILESTONES].map((m) => m.id).concat([...SG_DEV_ITEM_BY_ID.keys()]));
    ids.forEach((id) => expect(known.has(id)).toBe(true));
  });
  it('has a real age for every skill', () => {
    SKILLS.forEach((s) => {
      expect(s.fromMonths).toBeGreaterThan(0);
      expect(s.byMonths).toBeGreaterThanOrEqual(s.fromMonths);
    });
  });
});

describe('groupSkills', () => {
  it('lists the nearest unseen skill first at 8 weeks', () => {
    const { next, late } = groupSkills(57 / 30.4375, twoMonthTicks);
    expect(next.slice(0, 3).map((s) => s.title)).toEqual([
      'Follows an object past the middle',
      'Holds head up 45 degrees',
      'Brings hands together',
    ]);
    expect(late.map((s) => s.title)).toEqual(['Follows an object to the middle']);
  });
  it('counts a skill once, whichever list it was ticked on', () => {
    const { seen, next, late } = groupSkills(2, [tick('sg-smiles'), tick('m2_soc_2')]);
    expect(seen).toHaveLength(1);
    expect(seen[0].records).toHaveLength(2);
    expect([...next, ...late].some((s) => s.ids.includes('m2_soc_2'))).toBe(false);
  });
  it('stops asking for an easier step once a harder one is seen', () => {
    const { next, late } = groupSkills(2, [tick('sg-follows180')]);
    expect([...next, ...late].some((s) => s.ids[0].startsWith('sg-follows'))).toBe(false);
  });
  it('keeps ticks from the older CDC list visible', () => {
    const { seen } = groupSkills(5, LEGACY_MILESTONES.map((m) => tick(m.id)));
    expect(seen).toHaveLength(LEGACY_MILESTONES.length);
  });
});
