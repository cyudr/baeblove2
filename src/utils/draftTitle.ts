import { DATA_KINDS } from '../lib/dataKinds';
import type { TimerDraft } from '../lib/timerDrafts';

/** What a timer was for: "Night sleep", "Nap", "Tummy time", "Feed". */
export function draftTitle(d: TimerDraft): string {
  const f = d.fields;
  if (d.form === 'sleep') return f.type === 'night' ? 'Night sleep' : f.type === 'nap' ? 'Nap' : 'Sleep';
  if (d.form === 'bath' || d.form === 'activity') {
    const name = typeof f.activity === 'string' ? f.activity.trim() : '';
    return name || DATA_KINDS[d.form].label;
  }
  return DATA_KINDS[d.form].label;
}
