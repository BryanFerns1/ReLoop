import { defineConfig, devices } from '@playwright/test';

const API_PORT = Number(process.env.E2E_API_PORT || 8000);
const WEB_PORT = Number(process.env.E2E_WEB_PORT || 5173);
const DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'postgresql+psycopg://reloop:reloop@127.0.0.1:5432/reloop';
const DEV_SECRET = process.env.E2E_DEV_AUTH_SECRET || 'e2e-local-dev-secret-at-least-32-characters';
// Local Windows checkouts use .venv/Scripts; Linux CI uses .venv/bin.
const PYTHON =
  process.env.E2E_PYTHON ||
  (process.platform === 'win32' ? './.venv/Scripts/python.exe' : './.venv/bin/python');

/**
 * End-to-end staging gate.
 *
 * Starts the real FastAPI backend (local env, dev auth, local document storage)
 * and the Vite dev server, then drives the actual UI. Records created by the
 * suite are labelled "(E2E)".
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `"${PYTHON}" -m uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: 'backend',
      url: `http://127.0.0.1:${API_PORT}/health`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: {
        APP_ENV: 'local',
        AUTH_MODE: 'dev',
        DEV_AUTH_SECRET: DEV_SECRET,
        DATABASE_URL,
        ALLOWED_ORIGINS: `["http://127.0.0.1:${WEB_PORT}","http://localhost:${WEB_PORT}"]`,
        STORAGE_BACKEND: 'local',
        STORAGE_LOCAL_PATH: 'var/e2e-documents',
        AI_PROVIDER: 'disabled',
        ROUTING_PROVIDER: 'disabled',
        LOG_JSON: 'false',
        LOG_LEVEL: 'WARNING',
        SEED_DEMO_DATA: 'false',
        PLATFORM_REVIEWER_SUBJECTS: '["dev:reviewer@e2e.reloop.local"]',
      },
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: {
        ...process.env,
        VITE_API_BASE_URL: `http://127.0.0.1:${API_PORT}`,
        VITE_AUTH_MODE: 'dev',
      },
    },
  ],
});
