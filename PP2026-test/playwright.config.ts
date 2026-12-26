import { defineConfig, devices } from '@playwright/test';
import path from 'path';

const BASE_URL = process.env.BASE_URL || 'http://localhost:4200';
const AUTH_STATE_PATH = path.join(__dirname, 'auth-state.json');

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,          // Sequential to avoid overloading live site
  forbidOnly: !!process.env.CI,
  retries: 1,                    // One retry for flaky network
  workers: 1,                    // Single worker for live site tests
  timeout: 60_000,               // 60s per test (generous for live site)
  expect: { timeout: 15_000 },   // 15s for assertions

  reporter: [
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['list'],
  ],

  use: {
    baseURL: BASE_URL,
    channel: process.env.PW_CHANNEL || undefined,
    headless: true,
    screenshot: 'only-on-failure',
    video: 'off',
    trace: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    locale: 'en-US',
    ignoreHTTPSErrors: true,
  },

  projects: [
    // --- Public pages (no auth needed) ---
    {
      name: 'public',
      testMatch: [
        '01-page-loading.spec.ts',
        '02-navigation.spec.ts',
        '04-info-desk.spec.ts',
        '07-editing-tool.spec.ts',
        '08-translate.spec.ts',
        '09-feedback.spec.ts',
        '10-responsive.spec.ts',
        '11-accessibility.spec.ts',
        '12-error-handling.spec.ts',
        '13-api-health.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'] },
    },
    // --- Authenticated pages ---
    {
      name: 'authenticated',
      testMatch: [
        '03-auth.spec.ts',
        '05-chat.spec.ts',
        '06-pp-documents.spec.ts',
      ],
      use: {
        ...devices['Desktop Chrome'],
        storageState: AUTH_STATE_PATH,
      },
    },
  ],
});
