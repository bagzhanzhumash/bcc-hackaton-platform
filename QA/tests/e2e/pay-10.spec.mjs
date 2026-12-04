import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('pay-10: После оплаты перезапускаю приложение — история оплат на месте', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  let page = await mini.open(P.pay);
  await page.getByText('Оплатить', { exact: true }).click();
  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(1);
  await mini.shot('paid');
  // История пишется в хранилище телефона — ждём, пока запись появится.
  await expect.poll(() => mini.evalApp('JSON.stringify(my.getStorageInfoSync().keys)')).toMatch(/payments/);

  await mini.restart();
  await mini.host({ payment: 'held' });
  page = await mini.open(P.pay);

  await expect(page.getByText('История оплат')).toBeVisible();
  await expect(historyRows(page, 'Кофейня «Зерно»')).toHaveCount(1);
  await expect.poll(() => mini.text(P.pay)).toMatch(/История оплат[\s\S]*Кофейня «Зерно»[\s\S]*2\s500/);
  await mini.shot('after-restart');
});
