import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-06: Дважды быстро нажимаю «Оплатить» — списание одно', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.pay);

  await doubleTap(page.getByText('Оплатить', { exact: true }));

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText('Заказ № 1002')).toBeVisible();
  // Второй запрос, если бы он был, пришёл бы за доли секунды; ждём с запасом, чтобы убедиться, что его нет.
  await mini.sim.waitForTimeout(3000);
  await mini.shot('after-double-tap');
  expect(await payments(mini)).toHaveLength(1);
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(1);
  await expect(page.getByText('Заказ № 1002')).toBeVisible();
});
