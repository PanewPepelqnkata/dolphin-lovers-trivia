import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Stale npm recovery directories and build output are not test sources;
    // sweeping them pulls in thousands of vendored test files.
    exclude: ['**/node_modules/**', '**/.node_modules-recovery-*/**', '**/dist/**'],
  },
});
