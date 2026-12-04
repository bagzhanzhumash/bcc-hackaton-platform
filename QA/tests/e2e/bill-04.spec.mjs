import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bill-04: Счёт: дважды быстро нажимаю «Оплатить» — списание одно', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.bill);

  await doubleTap(page.getByText(/Оплатить 7\s370 ₸/));

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  // Второй запрос, если бы он был, пришёл бы за доли секунды; ждём с запасом.
  await mini.sim.waitForTimeout(3000);
  await mini.shot('after-double-tap');
  expect(await payments(mini)).toHaveLength(1);
  await expect(historyRows(page, 'Ресторан «Алатау», стол 12')).toHaveCount(1);
});
