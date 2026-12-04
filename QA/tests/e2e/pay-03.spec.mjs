import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-03: Закрываю платёжную шторку — оплата отменена, деньги не списаны', async ({ mini }) => {
  await mini.host({ payment: 'cancelled' });
  const page = await mini.open(P.pay);

  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Оплата отменена', { exact: true })).toBeVisible();
  await expect(page.getByText('Попробуйте ещё раз')).toBeVisible();
  await expect(page.getByText('Заказ № 1001')).toBeVisible();
  await expect(page.getByText('История оплат')).toHaveCount(0);
  await mini.shot('cancelled');

  // Кнопка снова доступна: вторая попытка уходит хосту.
  await page.getByText('Оплатить', { exact: true }).click();
  await expect.poll(async () => (await payments(mini)).length).toBe(2);
});
