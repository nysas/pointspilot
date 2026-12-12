/**
 * End-to-end journeys (J1–J5 and failure cases) against the dev servers in mock-LLM mode,
 * so they need no API keys and give the same answers every run.
 * Locally an already-running `npm run dev` is reused; CI starts its own.
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 5173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false, // one seeded wallet on one server: journeys run in order
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      MOCK_LLM: 'true',
      MOCK_TOKEN_DELAY_MS: '18',
      RATE_LIMIT_PER_MIN: '500',
      LOG_LEVEL: 'warn',
    },
  },
});
