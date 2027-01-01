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
  /** Full commit id. */
  id?: string;
  /** When it reached main, as an ISO time. */
  at?: string;
}

/** One line of the version history, as it is saved in the `app_versions` table. */
export interface AppRelease {
  version: string;
  released_at: string | null;
  kind: 'big change' | 'feature' | 'fix';
  title: string;
  pull_request: number | null;
  commit_id: string | null;
}

/** The title that describes a commit on main: for a merge, the pull request's title (its body). */
function releaseTitle({ subject, body }: MainCommit): string {
  return /^Merge pull request #\d+\b/.test(subject) ? body.split('\n')[0] : subject;
}

const pullRequestOf = ({ subject }: MainCommit): number | null =>
  Number(/^Merge pull request #(\d+)\b/.exec(subject)?.[1] ?? /\(#(\d+)\)$/.exec(subject)?.[1]) || null;

/** One release for each of these commits, oldest first, counted from 1.0.0. */
export function releasesFromCommits(commits: MainCommit[]): AppRelease[] {
  let [major, minor, patch] = [1, 0, 0];
  return commits.map((commit) => {
    const title = releaseTitle(commit);
    const mark = /^([a-z]+)(?:\([^)]*\))?(!)?:/i.exec(title);
    let kind: AppRelease['kind'] = 'fix';
    if (mark?.[2]) [major, minor, patch, kind] = [major + 1, 0, 0, 'big change'];
    else if (mark?.[1].toLowerCase() === 'feat') [minor, patch, kind] = [minor + 1, 0, 'feature'];
    else patch += 1;
    return {
      version: `${major}.${minor}.${patch}`,
      released_at: commit.at ?? null,
      kind,
      title: title || commit.subject,
      pull_request: pullRequestOf(commit),
      commit_id: commit.id ?? null,
    };
  });
}

/** The version after these commits, oldest first, counted from 1.0.0. */
export function versionFromCommits(commits: MainCommit[]): string {
  return releasesFromCommits(commits).at(-1)?.version ?? '1.0.0';
}
