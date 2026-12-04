import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('payconfirm-04: Дважды быстро нажимаю «Оплатить» в окне подтверждения — списание одно', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.payConfirm);
  await page.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).click();

  await doubleTap(page.getByText('Оплатить', { exact: true }));

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  // Второй запрос, если бы он был, пришёл бы за доли секунды; ждём с запасом.
  await mini.sim.waitForTimeout(3000);
  await mini.shot('after-double-tap');
  expect(await payments(mini)).toHaveLength(1);
});
