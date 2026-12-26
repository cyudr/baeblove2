/**
 * The app's version number, #.##.###x (owner, Dec 26 2026), made at build time by vite.config.ts so
 * nobody has to raise it by hand. Every merged pull request is a release and its number gives the
 * digits: 329 is 1.00.329a. A commit made straight on main (AI Studio) moves the letter on: b, c ...
 */
export interface Release {
  /** Number of the newest merged pull request. */
  number: number;
  /** Commits made on main after it. */
  commitsAfter: number;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export function versionFromRelease({ number, commitsAfter }: Release): string {
  const major = 1 + Math.floor(number / 100_000);
  const minor = String(Math.floor(number / 1000) % 100).padStart(2, '0');
  const patch = String(number % 1000).padStart(3, '0');
  return `${major}.${minor}.${patch}${LETTERS[Math.min(commitsAfter, LETTERS.length - 1)]}`;
}

/** The release that a list of commit titles on main (newest first) stands at, else null. */
export function releaseFromCommitTitles(titles: string[]): Release | null {
  for (const [commitsAfter, title] of titles.entries()) {
    const m = /^Merge pull request #(\d+)\b/.exec(title) ?? /\(#(\d+)\)\s*$/.exec(title);
    if (m) return { number: Number(m[1]), commitsAfter };
  }
  return null;
}
