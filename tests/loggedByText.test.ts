import { describe, expect, it } from 'vitest';
import { loggedByText } from '../src/utils/caregiver';

describe('loggedByText', () => {
  it('names one caregiver once', () => {
    expect(loggedByText(['Mum', 'Mum', null])).toBe('Logged by Mum');
  });
  it('counts several caregivers, most first', () => {
    expect(loggedByText(['Dad', 'Mum', 'Mum', ' '])).toBe('Logged by Mum (2), Dad (1)');
  });
  it('is null when nobody was saved', () => {
    expect(loggedByText([null, '', undefined])).toBeNull();
  });
});
