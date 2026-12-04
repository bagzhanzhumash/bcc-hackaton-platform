import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-05: Корзина: дважды быстро нажимаю «Оплатить» в окне — списание одно', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Капучино');
  await menu.getByText(/Корзина · 1\s500 ₸/).click();
  const basket = await mini.page(P.basket);
  await basket.getByText(/Оформить · 2\s300 ₸/).click();

  await doubleTap(basket.getByText('Оплатить', { exact: true }));

  await expect(basket.getByText('Заказ оплачен', { exact: true })).toBeVisible();
  // Второй запрос, если бы он был, пришёл бы за доли секунды; ждём с запасом.
  await mini.sim.waitForTimeout(3000);
  await mini.shot('after-double-tap');
  const pays = await payments(mini);
  expect(pays).toHaveLength(1);
  expect(paidSum(pays[0])).toBe(2300);
});
