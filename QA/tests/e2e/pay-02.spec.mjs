import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-02: Банк отказал в оплате — вижу отказ и причину', async ({ mini }) => {
  await mini.host({ payment: 'declined' });
  const page = await mini.open(P.pay);

  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Банк отказал', { exact: true })).toBeVisible();
  await expect(page.getByText('Недостаточно средств (Preflight)')).toBeVisible();
  await expect(page.getByText('Заказ № 1001')).toBeVisible();
  await expect(page.getByText('История оплат')).toHaveCount(0);
  await mini.shot('declined');
  expect(await payments(mini)).toHaveLength(1);
});
