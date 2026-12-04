import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bridges-01: Вхожу, получаю профиль и выхожу на «Мостах платформы»', async ({ mini }) => {
  await mini.host({ auth: 'ok' });
  const page = await mini.open(P.bridges);
  await expect(page.getByText('Пока пусто')).toBeVisible();

  await page.getByText('Войти', { exact: true }).click();
  await expect(page.getByText(/вход → ok/)).toBeVisible();
  await mini.shot('signed-in');

  await page.getByText('Пользователь', { exact: true }).click();
  await expect(page.getByText(/identity → \{.*"bankUserId":".+".*"phoneNumber":"\d{11}".*"firstName":".+"/)).toBeVisible();
  await mini.shot('identity');

  await page.getByText('Выйти', { exact: true }).click();
  await expect(page.getByText(/выход → ok/)).toBeVisible();

  // После выхода сессии нет: вход запрашивается у супераппа заново.
  await page.getByText('Войти', { exact: true }).click();
  await expect.poll(async () => (await signIns(mini)).length).toBe(2);
  await expect(page.getByText(/вход → ok/)).toHaveCount(2);
  await mini.shot('signed-in-again');
});
