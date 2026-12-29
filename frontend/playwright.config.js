import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests in a real browser (the installed Chrome) against a separate copy of the app:
 * its own build and demo data, port 3048, no Data-Hub, no Teams. It never touches the app on 3045.
 *
 *   npm run test:e2e
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  timeout: 120_000, // generous: a laptop on battery is several times slower
  expect: { timeout: 20_000 },
  workers: 1, // the glass and 3D effects already keep a laptop busy with one browser
  forbidOnly: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3048',
    channel: 'chrome',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'login', testMatch: /login\.setup\.js/ },
    { name: 'app', testMatch: /\.spec\.js/, dependencies: ['login'] },
  ],
  webServer: { command: 'node e2e/startApp.mjs', url: 'http://localhost:3048/api/v1/health', timeout: 240_000, reuseExistingServer: false },
});
