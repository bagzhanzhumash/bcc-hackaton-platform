import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bill-01: Плачу свою часть счёта в ресторане — оплата в общей истории', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.bill);
  await expect(page.getByText('Ваша часть с чаевыми 10%')).toBeVisible();
  await expect(page.getByText(/^\s*7\s370 ₸\s*$/)).toBeVisible();
  await mini.shot('bill');

  await page.getByText(/Оплатить 7\s370 ₸/).click();

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText(/Ваша часть — 7\s370 ₸/)).toBeVisible();
  await expect(historyRows(page, 'Ресторан «Алатау», стол 12')).toHaveCount(1);
  await expect.poll(() => mini.text(P.bill)).toMatch(/История оплат[\s\S]*Ресторан «Алатау», стол 12[\s\S]*7\s370/);
  await mini.shot('paid');
  const pays = await payments(mini);
  expect(pays).toHaveLength(1);
  expect(paidSum(pays[0])).toBe(7370);

  // История общая: та же оплата видна на экране «Оплата».
  const pay = await mini.open(P.pay);
  await expect(historyRows(pay, 'Ресторан «Алатау», стол 12')).toHaveCount(1);
  await mini.shot('history-on-pay');
});
