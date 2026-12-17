import { defineConfig } from 'vitest/config';

// Unit tests for pure helpers and the server-side password check. Run with `bun run test`.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
