import { describe, expect, it } from 'vitest';
import { backupsToRemove } from '../api/_backup';
import { signUpItem } from '../api/diagnostics';

const file = (day: string) => `baelove-backup-${day}.json.gz`;

describe('backupsToRemove', () => {
  it('keeps the newest files and the first of every month', () => {
    const names = ['2026-01-03', '2026-01-04', '2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04'].map(file);
    expect(backupsToRemove(names, 2)).toEqual([file('2026-01-04'), file('2026-02-02')]);
  });

  it('never touches other files, such as the photo folder', () => {
    expect(backupsToRemove(['photos', 'notes.txt', file('2026-01-01')], 0)).toEqual([]);
  });
});

describe('signUpItem', () => {
  it('is fine only when sign-ups are closed', () => {
    expect(signUpItem({ disable_signup: true }).state).toBe('ok');
    expect(signUpItem({ disable_signup: false }).state).toBe('problem');
    expect(signUpItem({ disable_signup: false, external: { anonymous_users: true } }).note).toContain('anonymous');
    expect(signUpItem(null).state).toBe('problem');
  });
});
