import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bridges-02: Отказываюсь от входа — в журнале понятная ошибка', async ({ mini }) => {
  await mini.host({ auth: 'refused' });
  const page = await mini.open(P.bridges);

  await page.getByText('Войти', { exact: true }).click();
  await expect(page.getByText(/вход ✗ .+/)).toBeVisible();
  await page.getByText('Пользователь', { exact: true }).click();
  await expect(page.getByText(/identity ✗ .+/)).toBeVisible();
  await mini.shot('refused');

  const text = await mini.text(P.bridges);
  expect(text).not.toContain('[object Object]');
  expect(text).not.toMatch(/вход → ok/);

  // Экран не завис: мост геопозиции отвечает.
  await page.getByText('geoBridge.getLocation()').click();
  await expect(page.getByText(/geo → \{"status":"granted"/)).toBeVisible();
  await mini.shot('still-works');
});
