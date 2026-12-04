import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bill-03: Счёт: банк отказал, потом я закрыл шторку — вижу «Не оплачено»', async ({ mini }) => {
  await mini.host({ payment: 'declined' });
  const page = await mini.open(P.bill);

  await page.getByText(/Оплатить 7\s370 ₸/).click();
  await expect(page.getByText('Не оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText('Недостаточно средств (Preflight)')).toBeVisible();
  await mini.shot('declined');

  await mini.host({ payment: 'cancelled' });
  await page.getByText(/Оплатить 7\s370 ₸/).click();
  await expect(page.getByText('Попробуйте ещё раз')).toBeVisible();
  await expect(page.getByText('Не оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText('Недостаточно средств (Preflight)')).toHaveCount(0);
  await mini.shot('cancelled');

  await expect(page.getByText('История оплат')).toHaveCount(0);
  expect(await payments(mini)).toHaveLength(2);
});
