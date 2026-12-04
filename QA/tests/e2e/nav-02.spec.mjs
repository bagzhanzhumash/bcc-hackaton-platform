import { test, expect } from './fixtures.mjs';
import { P, backTo, expectNoSideScroll } from './steps.mjs';

test('nav-02: В треке платежей открываю «Оплату» и «Счёт» и возвращаюсь назад', async ({ mini }) => {
  const home = await mini.page(P.home);
  await home.getByText('Трек 1. Экосистема и платежи', { exact: true }).click();
  const track = await mini.page(P.track);

  await track.getByText('Оплата', { exact: true }).click();
  const pay = await mini.page(P.pay);
  await expect(pay.getByText('Кофейня «Зерно»')).toBeVisible();
  await expect(pay.getByText('Заказ № 1001')).toBeVisible();
  await expect(pay.getByText('Оплатить', { exact: true })).toBeVisible();
  await expectNoSideScroll(mini, P.pay);
  await mini.shot('pay');
  await backTo(mini, P.track);

  await track.getByText('Счёт в ресторане', { exact: true }).click();
  const bill = await mini.page(P.bill);
  await expect(bill.getByText('Стол 12 · Ресторан «Алатау»')).toBeVisible();
  await expect(bill.getByText(/Оплатить 7\s370 ₸/)).toBeVisible();
  await expectNoSideScroll(mini, P.bill);
  await mini.shot('bill');
  await backTo(mini, P.track);
  await expect(track.getByText('Счёт в ресторане', { exact: true })).toBeVisible();

  await backTo(mini, P.home);
  await expect(home.getByText('Выберите трек', { exact: true })).toBeVisible();
  await mini.shot('home');
});
