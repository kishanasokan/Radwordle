import { defineConfig, devices } from '@playwright/test';
import { FAKE_SUPABASE_PORT, FAKE_SUPABASE_URL } from './e2e/fixtures/fakeSupabaseAddress';

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: undefined,
  reporter: process.env.CI ? 'blob' : 'html',
  globalTeardown: './e2e/fixtures/globalTeardown.ts',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Everything outside this machine goes to the fake server, which refuses it and fails the run.
    proxy: { server: FAKE_SUPABASE_URL, bypass: 'localhost,127.0.0.1' },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // Runs the site on made-up data, whatever .env.local says, so the tests never use a real database.
    command: 'pnpm dev:fake',
    env: { FAKE_SUPABASE_PORT: String(FAKE_SUPABASE_PORT) },
    url: 'http://localhost:3000',
    // Never reuse a dev server that is already running: it may be connected to the live database.
    reuseExistingServer: false,
    timeout: 60000,
  },
});
