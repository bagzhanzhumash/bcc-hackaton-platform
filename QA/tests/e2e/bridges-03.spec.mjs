import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bridges-03: «Оплатить 100 ₸» на мостах: успех, отказ, отмена', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.bridges);
  const pay = page.getByText('Оплатить 100 ₸', { exact: true });

  await pay.click();
  await expect(page.getByText(/оплата 100 ₸ → \{"status":"held","holdId":".+"\}/)).toBeVisible();
  await mini.shot('held');

  await mini.host({ payment: 'declined' });
  await pay.click();
  await expect(page.getByText(/оплата 100 ₸ → \{"status":"declined","reason":"Недостаточно средств \(Preflight\)"\}/)).toBeVisible();

  await mini.host({ payment: 'cancelled' });
  await pay.click();
  await expect(page.getByText(/оплата 100 ₸ → \{"status":"cancelled"\}/)).toBeVisible();
  await mini.shot('all-outcomes');

  const pays = await payments(mini);
  expect(pays).toHaveLength(3);
  for (const p of pays) expect(paidSum(p)).toBe(100);
});
