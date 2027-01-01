import { describe, expect, it } from 'vitest';
import { releasesFromCommits, versionFromCommits } from '../src/utils/versionNumber';

const direct = (subject: string) => ({ subject, body: '' });
const merge = (title: string) => ({ subject: 'Merge pull request #331 from a/b', body: `${title}\n\nfeat: not the title` });

describe('app version number', () => {
  it('starts at 1.0.0', () => {
    expect(versionFromCommits([])).toBe('1.0.0');
  });
  it('raises the middle number for a feature and the last for anything else', () => {
    expect(versionFromCommits([merge('feat: new card')])).toBe('1.1.0');
    expect(versionFromCommits([merge('feat: new card'), merge('fix: chart'), direct('docs: guide (#333)')])).toBe('1.1.2');
    expect(versionFromCommits([direct('feat(charts): new line'), merge('Milk card without a mark'), merge('')])).toBe('1.1.2');
  });
  it('sets the numbers after the raised one back to 0', () => {
    expect(versionFromCommits([merge('fix: a'), merge('Feat: b')])).toBe('1.1.0');
    expect(versionFromCommits([merge('feat: a'), merge('fix: b'), merge('feat(app)!: c')])).toBe('2.0.0');
  });
  it('never pads with zeros and goes past 9', () => {
    expect(versionFromCommits(Array.from({ length: 12 }, () => merge('feat: x')))).toBe('1.12.0');
  });
  it('is not fooled by words that only look like a mark', () => {
    expect(versionFromCommits([merge('Feature list: shorter'), merge('Rhythms Feed: bigger')])).toBe('1.0.2');
  });
});

describe('version history', () => {
  it('has one release per commit with its title, kind, time and pull request', () => {
    const at = '2027-01-01T11:40:09+08:00';
    expect(releasesFromCommits([{ ...merge('feat: new card'), id: 'abc', at }, direct('docs: guide (#333)'), direct('Update colours'), merge('feat!: new look')])).toEqual([
      { version: '1.1.0', released_at: at, kind: 'feature', title: 'feat: new card', pull_request: 331, commit_id: 'abc' },
      { version: '1.1.1', released_at: null, kind: 'fix', title: 'docs: guide (#333)', pull_request: 333, commit_id: null },
      { version: '1.1.2', released_at: null, kind: 'fix', title: 'Update colours', pull_request: null, commit_id: null },
      { version: '2.0.0', released_at: null, kind: 'big change', title: 'feat!: new look', pull_request: 331, commit_id: null },
    ]);
  });
});
