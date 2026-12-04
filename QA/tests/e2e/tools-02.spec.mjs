import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-02: Инструмент «Профиль клиента»: отказ входа, затем успешный вход', async ({ mini }) => {
  await mini.host({ auth: 'refused' });
  const page = await mini.open(`${P.tool}?id=identity`);
  const run = page.getByText('Получить профиль', { exact: true });

  await run.click();
  await expect(page.getByText('Не получилось', { exact: true })).toBeVisible();
  await mini.shot('refused');
  expect(await mini.text(P.tool)).not.toContain('[object Object]');

  await mini.host({ auth: 'ok' });
  await run.click();
  await expect(page.getByText(/\+\d{11} · bankUserId: \S+/)).toBeVisible();
  await expect(page.getByText('Не получилось', { exact: true })).toHaveCount(0);
  await mini.shot('profile');
  expect(await mini.text(P.tool)).not.toMatch(/undefined|null/);
  expect(await signIns(mini)).toHaveLength(2);
});
