import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test.skip(({ profile }) => profile !== 'ios', 'сценарий только для профиля iOS');

test('pay-11: Плачу шесть раз подряд — в истории пять последних оплат', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.pay);

  for (let i = 1; i <= 6; i++) {
    await page.getByText('Оплатить', { exact: true }).click();
    await expect(page.getByText(`Заказ № ${1001 + i}`)).toBeVisible();
  }

  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(5);
  await mini.shot('six-payments');
  expect(await payments(mini)).toHaveLength(6);
  expect(await signIns(mini), 'вход запрашивается один раз, дальше работает сессия').toHaveLength(1);
});
