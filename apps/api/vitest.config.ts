import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    include: ['test/**/*.test.ts'],
    // Every file has its own database, so files can run side by side. Four at a time keeps the computer usable.
    maxWorkers: 4,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: { NODE_ENV: 'test', KEYCLOAK_ADMIN_SYNC: 'false', AUDIT_RETENTION_DAYS: '1', AUDIT_ARCHIVE_INTERVAL_MIN: '0' },
  },
});
