import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * E2E BCC Preflight. Запуск: npx playwright test (или npm run test:e2e).
 *
 * Одни и те же спецификации гоняются на двух фронтах:
 *   - проект v1 — apps/web (bcc-design), http://localhost:5173;
 *   - проект v2 — apps/web-v2 (дизайн v2 «Табло»), http://localhost:5174.
 * Только один фронт: npx playwright test --project=v1 (или --project=v2).
 *
 * Поднимает api (8787, мок-прогон 8 с, отдельная база e2e/.data/db.json), web (5173) и web-v2 (5174).
 * Если серверы уже запущены (npm run dev / dev:v2), они переиспользуются — тогда длительность
 * прогона берётся из их окружения (для быстрых тестов запускайте api с PREFLIGHT_RUN_SECONDS=8).
 *
 * Тесты меняют общее состояние API, поэтому идут строго последовательно (workers: 1, проекты —
 * один за другим), и каждый файл начинает со сброса демо (POST /api/demo/reset).
 */
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    testIdAttribute: 'data-pw',
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    timezoneId: 'Asia/Almaty',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'v1', use: { ...desktop, baseURL: 'http://localhost:5173' } },
    { name: 'v2', use: { ...desktop, baseURL: 'http://localhost:5174' } },
  ],
  webServer: [
    {
      command: 'npm run start -w apps/api',
      url: 'http://localhost:8787/api/health',
      reuseExistingServer: true,
      timeout: 60_000,
      env: { PREFLIGHT_RUN_SECONDS: '8', PREFLIGHT_DB_FILE: resolve('e2e/.data/db.json'), PORT: '8787' },
    },
    {
      command: 'npm run dev -w apps/web',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w apps/web-v2',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
