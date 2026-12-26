import { APP_CONFIG } from '../appConfig';
import { parseFeedTimer } from '../lib/feedTimerStore';
import { hasPendingDeletes } from '../lib/undoStore';

/**
 * What a page reload would interrupt right now. Shared by the page auto-refresh (AppContext) and
 * the reload into a new version (hooks/useAppUpdate.ts), so neither loses anything being entered.
 */

function isMediaPlaying(isSongPlaying: boolean): boolean {
  if (isSongPlaying) return true;
  return Array.from(document.querySelectorAll('audio')).some((el) => !el.paused && !el.ended);
}

/** A feed being timed (running or paused in the feed form): a reload would close the form. */
function isFeedTimerActive(): boolean {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.feedTimer.storageKey);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return Object.values(all).some((v) => parseFeedTimer(v) !== null);
  } catch {
    return false;
  }
}

/** A log form or any other pop-up is open: what was entered in it would be lost. */
function isFormOpen(): boolean {
  if (document.querySelector('[data-bae-open-form]')) return true;
  return Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0')).some((el) => el.getClientRects().length > 0);
}

/** True while a reload would stop a song, close a form or drop a delete that waits for Undo. */
export function isReloadUnsafe(isSongPlaying: boolean): boolean {
  return isMediaPlaying(isSongPlaying) || isFeedTimerActive() || isFormOpen() || hasPendingDeletes();
}

/** True while the cursor is in a field. */
export function isTypingInField(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLSelectElement) return !el.disabled;
  return (el as HTMLElement).isContentEditable === true;
}
