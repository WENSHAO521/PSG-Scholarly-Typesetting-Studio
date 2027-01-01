import { defineConfig, devices } from '@playwright/test';

/** Runs against the production build served by Cloudflare's own Pages emulator, so public/_headers applies. Build first. */
const PORT = 8788;
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: 0,
  workers: process.env.CI ? 3 : undefined,
  fullyParallel: true,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-GB',
    timezoneId: 'Asia/Seoul',
    // Snapshots would fetch the pictures in the page, which the app's own policy refuses and the tests report.
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: true },
  },
  webServer: { command: `npx wrangler pages dev --ip localhost --port ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: !process.env.CI, timeout: 60_000, env: { WRANGLER_SEND_METRICS: 'false' } },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // The other engines run what depends on them most: typesetting, the pages and the PDF files.
    { name: 'firefox', testMatch: 'preview.spec.ts', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', testMatch: 'preview.spec.ts', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
  ],
});
