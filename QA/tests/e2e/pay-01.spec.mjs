import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-01: Оплачиваю заказ в кофейне — оплата проходит и появляется в истории', async ({ mini }) => {
  await mini.host({ payment: 'held', auth: 'ok' });
  const page = await mini.open(P.pay);
  await expect(page.getByText('Заказ № 1001')).toBeVisible();
  await mini.shot('before');

  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText(/Списано 2\s500 ₸/)).toBeVisible();
  await expect(page.getByText('Заказ № 1002')).toBeVisible();
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(1);
  await expect.poll(() => mini.text(P.pay)).toMatch(/История оплат[\s\S]*Кофейня «Зерно»[\s\S]*2\s500/);
  await mini.shot('paid');

  const pays = await payments(mini);
  expect(pays).toHaveLength(1);
  expect(paidSum(pays[0])).toBe(2500);
  expect(await signIns(mini)).toHaveLength(1);
});
