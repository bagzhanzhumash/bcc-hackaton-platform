import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-02: Корзина: доставка платная до 5 000 ₸ и бесплатная после', async ({ mini }) => {
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Сырники');
  await addOne(menu, 'Лимонад');
  await menu.getByText(/Корзина · 4\s300 ₸/).click();
  let basket = await mini.page(P.basket);

  await expect.poll(() => mini.text(P.basket)).toMatch(/Товары\s+4\s300\s+₸\s+Доставка\s+800\s+₸\s+Итого\s+5\s100/);
  await expect(basket.getByText(/Оформить · 5\s100 ₸/)).toBeVisible();
  await mini.shot('paid-delivery');

  await backTo(mini, P.cart);
  await addOne(menu, 'Латте');
  await menu.getByText(/Корзина · 6\s000 ₸/).click();
  basket = await mini.page(P.basket);
  await expect.poll(() => mini.text(P.basket)).toMatch(/Товары\s+6\s000\s+₸\s+Доставка\s+Бесплатно\s+Итого\s+6\s000/);
  await expect(basket.getByText(/Оформить · 6\s000 ₸/)).toBeVisible();
  await mini.shot('free-delivery');
});
