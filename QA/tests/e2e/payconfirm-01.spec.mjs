import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('payconfirm-01: Подтверждаю оплату капучино в окне и делюсь чеком', async ({ mini }) => {
  await mini.host({ payment: 'held', share: 'sent' });
  const page = await mini.open(P.payConfirm);
  await expect(page.getByText('Капучино 300 мл')).toBeVisible();
  await expect(page.getByText(/заказ № 1001/)).toBeVisible();
  const start = page.getByText(/^\s*Оплатить 1\s500 ₸\s*$/);
  const question = page.getByText(/Оплатить 1\s500 ₸\?/);

  // Отмена в окне подтверждения: деньги не трогаем.
  await start.click();
  await expect(question).toBeVisible();
  await mini.shot('confirm');
  await page.getByText('Отмена', { exact: true }).click();
  await expect(question).toBeHidden();
  expect(await payments(mini)).toHaveLength(0);

  // Подтверждение: оплата уходит один раз.
  await start.click();
  await page.getByText('Оплатить', { exact: true }).click();
  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await expect(page.getByText(/1\s500 ₸ · Кофейня «Зерно»/)).toBeVisible();
  await mini.shot('paid');
  const pays = await payments(mini);
  expect(pays).toHaveLength(1);
  expect(paidSum(pays[0])).toBe(1500);

  await page.getByText('Поделиться чеком', { exact: true }).click();
  await expect(page.getByText('Чек отправлен')).toBeVisible();
  await mini.shot('shared');
  expect(await mini.calls('bccShare')).toHaveLength(1);
  await expect(page.getByText(/заказ № 1002/)).toBeVisible();
});
