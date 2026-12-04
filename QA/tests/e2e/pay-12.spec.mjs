import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-12: После отказа банка пробую ещё раз — вторая оплата проходит', async ({ mini }) => {
  await mini.host({ payment: 'declined' });
  const page = await mini.open(P.pay);
  await page.getByText('Оплатить', { exact: true }).click();
  await expect(page.getByText('Банк отказал', { exact: true })).toBeVisible();
  await mini.shot('declined');

  await mini.host({ payment: 'held' });
  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText(/Списано 2\s500 ₸/)).toBeVisible();
  await expect(page.getByText('Банк отказал', { exact: true })).toHaveCount(0);
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(1);
  await mini.shot('paid');
  expect(await payments(mini)).toHaveLength(2);
});
