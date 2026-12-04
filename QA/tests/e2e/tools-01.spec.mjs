import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-01: Инструмент «Платёжная шторка»: успех, отказ, отмена', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(`${P.tool}?id=payment`);
  const run = page.getByText(/Оплатить 3\s500 ₸/);

  await run.click();
  await expect(page.getByText('status: held')).toBeVisible();
  await expect(page.getByText('Сумма заблокирована — заказ можно подтверждать')).toBeVisible();
  await mini.shot('held');

  await mini.host({ payment: 'declined' });
  await run.click();
  await expect(page.getByText('status: declined')).toBeVisible();
  await expect(page.getByText('Банк отказал', { exact: true })).toBeVisible();

  await mini.host({ payment: 'cancelled' });
  await run.click();
  await expect(page.getByText('status: cancelled')).toBeVisible();
  await expect(page.getByText('Клиент закрыл шторку')).toBeVisible();
  await mini.shot('cancelled');

  const pays = await payments(mini);
  expect(pays).toHaveLength(3);
  for (const p of pays) expect(paidSum(p)).toBe(3500);
});
