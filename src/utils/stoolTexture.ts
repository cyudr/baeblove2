import { APP_CONFIG } from '../appConfig.ts';
import type { RoutineRecord } from '../types';
import { formatStoolWord } from './care/routineValues.ts';

/**
 * How the stool was (watery, loose, soft, firm, hard), next to its colour (Dec 27 2026: the family
 * could only type "very watery" as a remark, so it could not be counted or compared).
 */
const TEXTURES = APP_CONFIG.diaper.stoolTextures;

/** Written by the app at the start of a remark while the database has no texture column yet. */
const REMARK_START = new RegExp(`^(${TEXTURES.map((t) => t.label).join('|')}) stool(?: · |$)`);

/** The app's own words at the start of a remark, taken apart. */
export function splitTextureRemark(remark: string | null | undefined): { texture: string; rest: string } {
  const text = remark ?? '';
  const m = REMARK_START.exec(text);
  return m
    ? { texture: TEXTURES.find((t) => t.label === m[1])?.id ?? '', rest: text.slice(m[0].length) }
    : { texture: '', rest: text };
}

export function withTextureRemark(remark: string | null | undefined, texture: string | null | undefined): string {
  const { rest } = splitTextureRemark(remark);
  const label = TEXTURES.find((t) => t.id === texture)?.label;
  return [label ? `${label} stool` : '', rest.trim()].filter(Boolean).join(' · ');
}

type StoolRow = Pick<RoutineRecord, 'stool' | 'stool_texture' | 'remark'>;

/** The picked texture's id, or '' when none was picked. */
export const stoolTextureOf = (r: Pick<RoutineRecord, 'stool_texture' | 'remark'>): string =>
  r.stool_texture || splitTextureRemark(r.remark).texture;

/** "Green, watery", "Green" or "Watery"; '' without stool details. */
export function stoolWords(r: StoolRow): string {
  const colour = formatStoolWord(r.stool);
  const id = stoolTextureOf(r);
  const texture = TEXTURES.find((t) => t.id === id)?.label ?? id;
  return colour && texture ? `${colour}, ${texture.toLowerCase()}` : colour || texture;
}

/** Watery by the picked texture, or in the person's own words ("Very watery"). */
export function isWateryStool(r: Pick<RoutineRecord, 'stool_texture' | 'remark'>): boolean {
  const picked = stoolTextureOf(r);
  if (picked) return picked === 'watery';
  const text = r.remark ?? '';
  return /\bwatery\b/i.test(text) && !/\b(not|no longer|less|isn't|non)[\s-]+(\w+\s+)?watery\b/i.test(text);
}
