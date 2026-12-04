import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-13: На «Мостах платформы» выбираю исход «declined» — экран оплаты показывает отказ мока', async ({ mini }) => {
  await mini.host({ payment: 'held' }); // хост ответил бы успехом — отказ должен прийти от мока приложения
  const bridges = await mini.open(P.bridges);
  await expect(bridges.getByText('sdk', { exact: true })).toBeVisible();
  await bridges.getByText('Платёжная шторка', { exact: true }).click();
  await expect(bridges.getByText('held', { exact: true })).toBeVisible();
  await bridges.getByText('Платёжная шторка', { exact: true }).click();
  await expect(bridges.getByText('declined', { exact: true })).toBeVisible();
  await mini.shot('scenario-declined');

  const page = await mini.open(P.pay);
  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Банк отказал', { exact: true })).toBeVisible();
  await expect(page.getByText('Недостаточно средств (мок)')).toBeVisible();
  await mini.shot('pay-declined-by-mock');
  expect(await payments(mini), 'ответил мок приложения, хост не спрашивали').toHaveLength(0);
});
