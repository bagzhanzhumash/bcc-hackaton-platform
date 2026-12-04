import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-03: Убираю позиции из корзины нажатием на строку', async ({ mini }) => {
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Лимонад');
  await addOne(menu, 'Капучино');
  await menu.getByText(/Корзина · 3\s400 ₸/).click();
  const basket = await mini.page(P.basket);
  await expect(basket.getByText(/1 шт × 1\s900 ₸ · нажмите, чтобы убрать/)).toBeVisible();

  await basket.getByText('Лимонад', { exact: true }).click();
  await expect(basket.getByText('Лимонад убран из корзины')).toBeVisible();
  await expect.poll(() => mini.text(P.basket)).toMatch(/Товары\s+1\s500\s+₸\s+Доставка\s+800\s+₸\s+Итого\s+2\s300/);
  await mini.shot('one-removed');

  await basket.getByText('Капучино', { exact: true }).click();
  await expect(basket.getByText('Корзина пуста', { exact: true })).toBeVisible();
  await expect(basket.getByText(/Оформить/)).toHaveCount(0);
  await mini.shot('empty');

  await basket.getByText('В меню', { exact: true }).click();
  await expect.poll(() => mini.route()).toBe(P.cart);
  await expect(button(menu, 'Корзина пуста')).toBeVisible();
  await expect.poll(() => mini.text(P.cart)).not.toMatch(/В корзине:/);
});
