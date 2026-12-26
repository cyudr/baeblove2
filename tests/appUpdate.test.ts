import { describe, expect, it } from 'vitest';
import { entryScriptOf, isQuietMoment } from '../src/utils/appUpdate';

describe('entryScriptOf', () => {
  it('reads the built main script', () => {
    expect(entryScriptOf('<head><script type="module" crossorigin src="/assets/index-6nFeJ_Ge.js"></script>')).toBe('/assets/index-6nFeJ_Ge.js');
  });
  it('finds nothing in the development page or an error page', () => {
    expect(entryScriptOf('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
    expect(entryScriptOf('<h1>Not found</h1>')).toBeNull();
  });
});

describe('isQuietMoment', () => {
  const idleMs = 60_000;
  it('is quiet right after the app is opened again, until the first touch', () => {
    expect(isQuietMoment({ now: 101_000, shownAt: 100_000, lastInputAt: 90_000, idleMs })).toBe(true);
    expect(isQuietMoment({ now: 101_000, shownAt: 100_000, lastInputAt: 100_500, idleMs })).toBe(false);
  });
  it('is quiet once the screen has been left alone', () => {
    expect(isQuietMoment({ now: 160_500, shownAt: 100_000, lastInputAt: 100_500, idleMs })).toBe(true);
  });
});
