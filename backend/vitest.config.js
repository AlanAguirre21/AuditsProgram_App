import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Every file has its own in-memory database and stand-in Data-Hub (tests/helpers).
    setupFiles: ['tests/helpers/setup.js'],
    maxWorkers: 4,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
      // Never inherit the plant's Data-Hub or the real local file from the developer's .env.
      DATAHUB_URL: '',
      LOCAL_DB_PATH: ':memory:',
      ALLOWED_EMAIL_DOMAINS: 'zf.com',
      TEAMS_2FA_WEBHOOK_URL: '',
      TEAMS_NOTIFY_WEBHOOK_URL: '',
      NOTIFICATIONS_DRY_RUN: 'true',
      APP_BASE_URL: 'https://auditorias.test',
      // Never inherit the fixed admin / login alias from the developer's .env.
      ADMIN_EMAIL: '',
      ADMIN_USERNAME: '',
      ADMIN_PASSWORD: '',
    },
  },
});
