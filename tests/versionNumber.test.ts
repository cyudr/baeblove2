import { describe, expect, it } from 'vitest';
import { releaseFromCommitTitles, versionFromRelease } from '../src/utils/versionNumber';

describe('app version number', () => {
  it('is always x.xx.xx and only goes up', () => {
    expect(versionFromRelease(7)).toBe('1.00.07');
    expect(versionFromRelease(328)).toBe('1.03.28');
    expect(versionFromRelease(400)).toBe('1.04.00');
    expect(versionFromRelease(9999)).toBe('1.99.99');
    expect(versionFromRelease(10_000)).toBe('2.00.00');
  });
  it('reads the newest merged pull request, past direct commits', () => {
    expect(releaseFromCommitTitles(['Update meals card', 'Merge pull request #328 from a/b', 'Merge pull request #327 from a/c'])).toBe(328);
    expect(releaseFromCommitTitles(['Milk card fixes (#330)'])).toBe(330);
    expect(releaseFromCommitTitles(['Fix #12 in the chart'])).toBeNull();
  });
});
