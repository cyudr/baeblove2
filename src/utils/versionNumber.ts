/**
 * The app's version number, x.xx.xx (owner, Dec 26 2026). Every merged pull request is a release, so
 * its number gives the version and nobody has to raise it by hand: 328 is 1.03.28. Used by
 * vite.config.ts at build time.
 */
const MAJOR = 1;

export function versionFromRelease(release: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const major = MAJOR + Math.floor(release / 10_000);
  return `${major}.${pad(Math.floor(release / 100) % 100)}.${pad(release % 100)}`;
}

/** Pull request number of the newest merge in a list of commit titles (newest first), else null. */
export function releaseFromCommitTitles(titles: string[]): number | null {
  for (const title of titles) {
    const m = /^Merge pull request #(\d+)\b/.exec(title) ?? /\(#(\d+)\)\s*$/.exec(title);
    if (m) return Number(m[1]);
  }
  return null;
}
