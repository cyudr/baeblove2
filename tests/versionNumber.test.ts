import { describe, expect, it } from 'vitest';
import { releaseFromCommitTitles, versionFromRelease } from '../src/utils/versionNumber';

describe('app version number', () => {
  it('is always #.##.###x', () => {
    const v = (number: number, commitsAfter = 0) => versionFromRelease({ number, commitsAfter });
    expect(v(7)).toBe('1.00.007a');
    expect(v(329)).toBe('1.00.329a');
    expect(v(329, 2)).toBe('1.00.329c');
    expect(v(329, 40)).toBe('1.00.329z');
    expect(v(1000)).toBe('1.01.000a');
    expect(v(100_000)).toBe('2.00.000a');
  });
  it('reads the newest merged pull request and counts direct commits after it', () => {
    expect(releaseFromCommitTitles(['Merge pull request #328 from a/b'])).toEqual({ number: 328, commitsAfter: 0 });
    expect(releaseFromCommitTitles(['Update meals card', 'Merge pull request #328 from a/b', 'Merge pull request #327 from a/c'])).toEqual({
      number: 328,
      commitsAfter: 1,
    });
    expect(releaseFromCommitTitles(['Milk card fixes (#330)'])).toEqual({ number: 330, commitsAfter: 0 });
    expect(releaseFromCommitTitles(['Fix #12 in the chart'])).toBeNull();
  });
  it('does not go down when an older pull request is merged late', () => {
    expect(releaseFromCommitTitles(['Merge pull request #328 from a/b', 'Merge pull request #329 from a/c'])).toEqual({ number: 329, commitsAfter: 1 });
  });
});
