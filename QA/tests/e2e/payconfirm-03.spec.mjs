import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('payconfirm-03: Закрываю платёжную шторку — остаюсь на экране с сообщением «Оплата отменена»', async ({ mini }) => {
  await mini.host({ payment: 'cancelled' });
  const page = await mini.open(P.payConfirm);
  await page.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).click();
  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Оплата отменена')).toBeVisible();
  await mini.shot('cancelled');
  await expect(page.getByText('Оплачено', { exact: true })).toBeHidden();
  await expect(page.getByText('Банк отказал', { exact: true })).toBeHidden();
  await expect(page.getByText(/заказ № 1001/)).toBeVisible();
  expect(await payments(mini)).toHaveLength(1);
});
