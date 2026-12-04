import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from '../e2e/steps.mjs';

test('bill-05: Счёт уже оплачен — повторное нажатие не списывает деньги второй раз', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.bill);
  await page.getByText(/Оплатить 7\s370 ₸/).click();
  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(historyRows(page, 'Ресторан «Алатау», стол 12')).toHaveCount(1);
  await mini.shot('paid');

  await page.getByText(/Оплатить 7\s370 ₸/).click({ force: true, timeout: 5000 }).catch(() => {});
  // Ответ хоста приходит за 0,3 с; ждём с запасом, чтобы увидеть второй запрос, если он уйдёт.
  await mini.sim.waitForTimeout(3000);
  await mini.shot('after-second-tap');

  expect(await payments(mini), 'оплаченный счёт (заказ 12) нельзя оплатить второй раз одним касанием').toHaveLength(1);
  await expect(historyRows(page, 'Ресторан «Алатау», стол 12')).toHaveCount(1);
});
