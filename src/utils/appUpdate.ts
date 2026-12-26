/** Path of the app's main script in a page's HTML. Its name changes with every version. */
export function entryScriptOf(html: string): string | null {
  return /<script\b[^>]*\bsrc="([^"]*\/assets\/[^"]+\.js)"/i.exec(html)?.[1] ?? null;
}

export interface UpdateMoment {
  now: number;
  /** Last time the app came back on screen. */
  shownAt: number;
  /** Last tap, key press or scroll. */
  lastInputAt: number;
  /** How long the screen must be left alone before a reload while it stays open. */
  idleMs: number;
}

/** A reload goes unnoticed right after the app is opened again, or when nobody has touched it for a while. */
export function isQuietMoment({ now, shownAt, lastInputAt, idleMs }: UpdateMoment): boolean {
  return lastInputAt < shownAt || now - lastInputAt >= idleMs;
}
