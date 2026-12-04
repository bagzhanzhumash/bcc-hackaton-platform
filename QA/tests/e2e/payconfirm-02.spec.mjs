import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('payconfirm-02: Банк отказал — нажимаю «Повторить», оплата проходит', async ({ mini }) => {
  await mini.host({ payment: 'declined' });
  const page = await mini.open(P.payConfirm);
  await page.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).click();
  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Банк отказал', { exact: true })).toBeVisible();
  await expect(page.getByText('Недостаточно средств (Preflight)')).toBeVisible();
  await mini.shot('declined');

  await mini.host({ payment: 'held' });
  await page.getByText('Повторить', { exact: true }).click();

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText('Банк отказал', { exact: true })).toBeHidden();
  await mini.shot('paid');
  expect(await payments(mini)).toHaveLength(2);
});
