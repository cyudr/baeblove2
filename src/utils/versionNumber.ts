/**
 * The app's version number, by Semantic Versioning (https://semver.org; owner, Dec 26 2026):
 * big change . new feature . fix. vite.config.ts makes it at build time from the history of main,
 * so nobody raises it by hand. Each merged pull request, and each commit made straight on main, is
 * one release. Its title says which number goes up (https://www.conventionalcommits.org):
 *   "feat!: ..."  big change, only when the owner decides   1.4.2 -> 2.0.0
 *   "feat: ..."   something new for the user                1.4.2 -> 1.5.0
 *   anything else ("fix: ...", "docs: ...", no mark)        1.4.2 -> 1.4.3
 */

/** Where counting starts: the commit on main that is version 1.0.0 (pull request 330). */
export const FIRST_VERSION_COMMIT = '02f36a71517a1624795c0fe893c0654ac3c090de';

export interface MainCommit {
  subject: string;
  body: string;
}

/** The title that describes a commit on main: for a merge, the pull request's title (its body). */
function releaseTitle({ subject, body }: MainCommit): string {
  return /^Merge pull request #\d+\b/.test(subject) ? body.trim().split('\n')[0] : subject;
}

/** The version after these commits, oldest first, counted from 1.0.0. */
export function versionFromCommits(commits: MainCommit[]): string {
  let [major, minor, patch] = [1, 0, 0];
  for (const commit of commits) {
    const mark = /^([a-z]+)(?:\([^)]*\))?(!)?:/i.exec(releaseTitle(commit));
    if (mark?.[2]) [major, minor, patch] = [major + 1, 0, 0];
    else if (mark?.[1].toLowerCase() === 'feat') [minor, patch] = [minor + 1, 0];
    else patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}
