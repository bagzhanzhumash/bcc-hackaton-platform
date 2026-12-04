import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test.skip(({ profile }) => profile !== 'ios', 'сценарий только для профиля iOS');

test('payconfirm-05: Суперапп не отвечает — окно «Банк не ответил», деньги не списаны', async ({ mini }) => {
  await mini.host({ payment: 'timeout' });
  const page = await mini.open(P.payConfirm);
  await page.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).click();
  await page.getByText('Оплатить', { exact: true }).click();

  await expect.poll(async () => (await payments(mini)).length).toBe(1);
  await mini.shot('waiting');
  await expect(page.getByText('Оплачено', { exact: true })).toBeHidden();

  // Таймаут оплаты в приложении — 120 секунд.
  await expect(page.getByText('Банк не ответил', { exact: true })).toBeVisible({ timeout: 135_000 });
  await expect(page.getByText('Деньги не списаны. Попробуйте ещё раз')).toBeVisible();
  await mini.shot('timeout');
  await expect(page.getByText(/заказ № 1001/)).toBeVisible();
  expect(await payments(mini)).toHaveLength(1);
});
