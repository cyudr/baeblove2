import { describe, expect, it } from 'vitest';
import { confirmDelete, withDeleteConfirm } from '../src/lib/deleteConfirm';

// Reads the open request through the store's own hook getter is React-only, so resolve via a fresh request.
describe('confirmDelete', () => {
  it('resolves false for an earlier request when a new one opens', async () => {
    const first = confirmDelete('first');
    const second = confirmDelete('second');
    await expect(first).resolves.toBe(false);
    // Close the second by opening a third, then check run is not called for a cancelled one.
    let ran = false;
    withDeleteConfirm('third', () => {
      ran = true;
    });
    await expect(second).resolves.toBe(false);
    confirmDelete('fourth');
    await Promise.resolve();
    await Promise.resolve();
    expect(ran).toBe(false);
  });
});
