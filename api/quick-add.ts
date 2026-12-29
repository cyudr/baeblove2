import type { ServerResponse } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { stampNewRow } from '../src/lib/gmtTimes.ts';
import { utcMsToZoned } from '../src/lib/timeZone.ts';
import { loadFamily, pickChild, type Child } from './_mcpData.ts';
import { db, getPushConfig, readJsonBody, sendJson, type ApiRequest } from './_push.ts';

/**
 * POST /api/quick-add   (header x-log-key: BAEBLOVE_LOG_KEY, body {"say": "wet diaper", "by": "Mum"})
 *
 * Voice logging through the iPhone Shortcuts app ("Hey Siri, wet diaper"). Off until the owner sets
 * the key. It can only ADD a diaper or a bottle to `routine`: it never edits or deletes a row, and
 * its answer holds nothing but the entry it was just given. Keep it that way: the key sits on a phone.
 */

export const MIN_KEY_LENGTH = 24;
const WRONG_KEY_DELAY_MS = 1000;
const MAX_ML = 400;
const MAX_MINUTES_AGO = 180;
const EXAMPLES = 'Try "wet diaper", "dirty diaper" or "90 formula".';

export interface SpokenLog {
  diaper: 'Wet' | 'Dirty' | 'Mixed' | null;
  ebmMl: number | null;
  formulaMl: number | null;
  minutesAgo: number;
}

/** What was said, as a log. Anything that is not clear is refused, so nothing wrong is saved. */
export function parseSpokenLog(said: string): SpokenLog | { error: string } {
  let text = ` ${said.toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (text.trim().length === 0 || text.length > 200) return { error: `Nothing saved. ${EXAMPLES}` };
  if (/\b(no|not|dry|delete|remove|undo|cancel|change)\b|n't\b/.test(text)) {
    return { error: 'Nothing saved. Voice can only add a diaper or a bottle. Use the app for anything else.' };
  }

  let minutesAgo = 0;
  const ago = text.match(/\b(\d+)\s*min(?:ute)?s?\s+ago\b/);
  if (ago) {
    minutesAgo = Number(ago[1]);
    text = text.replace(ago[0], ' ');
  }
  if (minutesAgo > MAX_MINUTES_AGO || /\b(ago|yesterday)\b/.test(text)) {
    return { error: `Nothing saved. Say the time as "20 minutes ago", up to ${MAX_MINUTES_AGO} minutes.` };
  }

  const wet = /\b(wet|pee|wee)\b/.test(text);
  const dirty = /\b(dirty|poo|poop|poopy|soiled|stool)\b/.test(text);
  const mixed = /\bmixed\b/.test(text);
  const diaper = mixed || (wet && dirty) ? 'Mixed' : wet ? 'Wet' : dirty ? 'Dirty' : null;

  const amounts = { ebm: null as number | null, formula: null as number | null };
  const KIND = '(formula|ebm|breast ?milk|expressed milk)';
  const UNIT = '(?:ml|mls|mil|mils|millilit(?:er|re)s?)?';
  const take = (kind: string, value: string): boolean => {
    const key = kind === 'formula' ? 'formula' : 'ebm';
    if (amounts[key] !== null) return false;
    amounts[key] = Math.round(Number(value) * 10) / 10;
    return true;
  };
  let clear = true;
  text = text.replace(new RegExp(`(\\d+(?:\\.\\d+)?) ?${UNIT} (?:of )?${KIND}\\b`, 'g'), (_, value, kind) => {
    clear = take(kind, value) && clear;
    return ' ';
  });
  text = text.replace(new RegExp(`\\b${KIND} (\\d+(?:\\.\\d+)?) ?${UNIT}`, 'g'), (_, kind, value) => {
    clear = take(kind, value) && clear;
    return ' ';
  });
  const given = [amounts.ebm, amounts.formula].filter((v): v is number => v !== null);
  if (!clear || /\d/.test(text) || new RegExp(`\\b${KIND}\\b`).test(text)) {
    return { error: 'Nothing saved. Say one amount for each milk, for example "90 formula" or "60 breast milk and 30 formula".' };
  }
  if (given.some((v) => v <= 0 || v > MAX_ML)) return { error: `Nothing saved. An amount must be between 1 and ${MAX_ML} mL.` };
  if (!diaper && given.length === 0) return { error: `Nothing saved. ${EXAMPLES}` };
  return { diaper, ebmMl: amounts.ebm, formulaMl: amounts.formula, minutesAgo };
}

/** The same words in the same minute give the same label, so a request sent twice is saved once. */
function labelFor(parts: unknown[]): string {
  const h = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const describe = (log: SpokenLog): string =>
  [
    log.formulaMl !== null ? `${log.formulaMl} mL formula` : null,
    log.ebmMl !== null ? `${log.ebmMl} mL breast milk` : null,
    log.diaper ? (log.diaper === 'Mixed' ? 'wet and dirty diaper' : `${log.diaper.toLowerCase()} diaper`) : null,
  ]
    .filter(Boolean)
    .join(' and ');

const digest = (value: string) => createHash('sha256').update(value).digest();

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const reply = (status: number, message: string) => sendJson(res, status, { ok: status === 200, message });
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(405, 'Use POST.');
    }
    const key = (process.env.BAEBLOVE_LOG_KEY ?? '').trim();
    const cfg = getPushConfig();
    if (key.length < MIN_KEY_LENGTH || !cfg.supabaseUrl || !cfg.serviceKey) {
      return reply(503, `Voice logging is off. Set BAEBLOVE_LOG_KEY (${MIN_KEY_LENGTH} characters or more) in Vercel and redeploy.`);
    }
    const header = req.headers['x-log-key'];
    const given = (Array.isArray(header) ? header[0] : header ?? '').trim();
    if (!timingSafeEqual(digest(given), digest(key))) {
      await new Promise((done) => setTimeout(done, WRONG_KEY_DELAY_MS));
      return reply(401, 'Nothing saved. The key in the shortcut is not right.');
    }

    const body = await readJsonBody(req);
    const said = typeof body.say === 'string' ? body.say : '';
    const by = typeof body.by === 'string' ? body.by.trim().slice(0, 40) : '';
    const log = parseSpokenLog(said);
    if ('error' in log) return reply(400, log.error);

    const family = await loadFamily();
    let child: Child;
    try {
      child = pickChild(family);
    } catch {
      return reply(409, 'Nothing saved. Open the child in the app once, then try again.');
    }
    if (child.type !== 'baby') return reply(409, 'Nothing saved. The profile open in the app is a pregnancy.');

    const at = utcMsToZoned(Date.now() - log.minutesAgo * 60_000, family.zone);
    const time = at.time.slice(0, 5);
    const row = {
      profile_id: Number(child.numericIds[0]),
      date: at.date,
      time: `${time}:00`,
      emb_mL: log.ebmMl,
      formula_mL: log.formulaMl,
      diaper: log.diaper,
      'diaper load': log.diaper ? 1 : null,
      feeding_method: log.ebmMl !== null || log.formulaMl !== null ? 'bottle' : null,
      name: by || null,
      remark: 'Added by voice',
      client_id: labelFor([child.id, at.date, time, log.diaper, log.ebmMl, log.formulaMl]),
    };
    const words = describe(log);
    const saved = await db(cfg, 'routine', { method: 'POST', body: stampNewRow('routine', row, family.zone), prefer: 'return=minimal' });
    if (saved.ok) return reply(200, `Saved: ${words}, ${time}.`);
    if ((saved.data as { code?: string } | null)?.code === '23505') return reply(200, `Already saved: ${words}, ${time}.`);
    console.error('quick-add: the database refused the row', saved.status, (saved.data as { code?: string } | null)?.code);
    return reply(502, 'Not saved. The database did not accept it. Log it in the app.');
  } catch (err) {
    console.error('quick-add failed', err instanceof Error ? err.message : 'unknown');
    return reply(500, 'Not saved. Try again, or log it in the app.');
  }
}
