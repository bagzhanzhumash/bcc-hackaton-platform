// Тесты Preflight. BCCGalaxy запускается только в одном экземпляре, поэтому один поток.
// Два проекта — два мобильных профиля: устройство симулятора выбирает фикстура mini.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  // tests/e2e — сценарии, которые проходят. tests/known-bugs — сценарии, упавшие из-за багов приложения:
  // запуск PF_DIR=tests/known-bugs npx playwright test; после исправления бага тест переносится в tests/e2e.
  testDir: process.env.PF_DIR || 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 5 * 60_000, // запуск IDE и симулятора занимает до минуты
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'runs/playwright-report' }], ['json', { outputFile: process.env.PF_JSON || 'runs/test-results/results.json' }]],
  outputDir: 'runs/test-results',
  projects: [
    { name: 'ios', use: { profile: 'ios' } }, // iPhone 13, 390×844
    { name: 'android', use: { profile: 'android' } } // 360×800
  ]
});
