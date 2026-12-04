import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-04: Корзина: отказ банка и отмена оплаты не очищают корзину', async ({ mini }) => {
  await mini.host({ payment: 'declined' });
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Капучино');
  await menu.getByText(/Корзина · 1\s500 ₸/).click();
  const basket = await mini.page(P.basket);
  const checkout = basket.getByText(/Оформить · 2\s300 ₸/);

  await checkout.click();
  await basket.getByText('Оплатить', { exact: true }).click();
  await expect(basket.getByText('Недостаточно средств (Preflight)')).toBeVisible();
  await mini.shot('declined');

  await mini.host({ payment: 'cancelled' });
  await checkout.click();
  await basket.getByText('Оплатить', { exact: true }).click();
  await expect(basket.getByText('Оплата отменена')).toBeVisible();
  await mini.shot('cancelled');

  await expect(basket.getByText('Заказ оплачен')).toHaveCount(0);
  await expect(basket.getByText('Капучино', { exact: true })).toBeVisible();
  await expect(checkout).toBeVisible();
  expect(await payments(mini)).toHaveLength(2);
});
