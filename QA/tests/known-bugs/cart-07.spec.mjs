import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-07: Заказ оплачен, ухожу стрелкой «Назад» вместо «Готово» — корзина пуста', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Капучино');
  await menu.getByText(/Корзина · 1\s500 ₸/).click();
  const basket = await mini.page(P.basket);
  await basket.getByText(/Оформить · 2\s300 ₸/).click();
  await basket.getByText('Оплатить', { exact: true }).click();
  await expect(basket.getByText('Заказ оплачен', { exact: true })).toBeVisible();
  expect(await payments(mini)).toHaveLength(1);
  await mini.shot('paid');

  await backTo(mini, P.cart);
  await mini.shot('menu-after-back');

  await expect(button(menu, 'Корзина пуста'), 'заказ оплачен, а товары остались в корзине').toBeVisible();
  await expect.poll(() => mini.text(P.cart)).not.toMatch(/В корзине:/);
});
