import type { QuickLogKind } from './quickLogIntent';

/**
 * Addresses that open a log form directly, for example `/?log=diaper`. The long-press menu of the
 * installed app uses the first four (public/manifest.webmanifest). `timer`: starts a timer, or
 * shows the running one.
 */
export const LOG_LINKS: Partial<Record<QuickLogKind, { timer?: boolean }>> = {
  feed: {},
  diaper: {},
  sleep: { timer: true },
  fussy: { timer: true },
  medicine: {},
  bath: {},
  activity: {},
  latch: {},
  pump: {},
  weight: {},
  temperature: {},
  note: {},
};

export function logLinkKind(search: string): QuickLogKind | null {
  const value = new URLSearchParams(search).get('log')?.toLowerCase() ?? '';
  return Object.hasOwn(LOG_LINKS, value) ? (value as QuickLogKind) : null;
}

let taken: QuickLogKind | null | undefined;

/** The form asked for in the address. Taken out of the address, so a reload does not open it again. */
export function takeLogLink(): QuickLogKind | null {
  if (taken === undefined) taken = readLogLink();
  return taken;
}

function readLogLink(): QuickLogKind | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('log')) return null;
  const kind = logLinkKind(url.search);
  url.searchParams.delete('log');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  return kind;
}
