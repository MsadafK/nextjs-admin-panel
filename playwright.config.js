import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
const port = new URL(baseURL).port || '3000';
const browserChannel = process.env.PLAYWRIGHT_CHANNEL;
const isolatedDistDir = `.next-playwright-${port}-${process.pid}`;
const serverCommand = port === '3000'
  ? `npm run dev -- --port ${port}`
  : `cross-env NEXT_DIST_DIR=${isolatedDistDir} npm run dev -- --port ${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 2,
  reporter: 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(browserChannel ? { channel: browserChannel } : {}),
      },
    },
  ],
  webServer: {
    command: serverCommand,
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
