import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-04: Суперапп не отвечает на оплату — вижу сообщение о таймауте', async ({ mini }) => {
  await mini.host({ payment: 'timeout' });
  const page = await mini.open(P.pay);

  await page.getByText('Оплатить', { exact: true }).click();
  await expect.poll(async () => (await payments(mini)).length).toBe(1);
  await mini.shot('waiting');

  // Пока ответа нет, повторное нажатие не отправляет второй запрос.
  await page.getByText('Оплатить', { exact: true }).click({ force: true, timeout: 5000 }).catch(() => {});
  await expect(page.getByText('Платформа не ответила')).toHaveCount(0);

  // Таймаут оплаты в приложении — 120 секунд.
  await expect(page.getByText('Платформа не ответила', { exact: true })).toBeVisible({ timeout: 135_000 });
  await expect(page.getByText('Попробуйте ещё раз')).toBeVisible();
  await expect(page.getByText('Заказ № 1001')).toBeVisible();
  await expect(page.getByText('История оплат')).toHaveCount(0);
  await mini.shot('timeout');
  expect(await payments(mini)).toHaveLength(1);
});
