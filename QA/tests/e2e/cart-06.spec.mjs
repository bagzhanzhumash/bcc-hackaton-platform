import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-06: Корзина сохраняется после перезапуска приложения', async ({ mini }) => {
  let menu = await mini.open(P.cart);
  await addOne(menu, 'Капучино');
  await expect(menu.getByText(/Корзина · 1\s500 ₸/)).toBeVisible();
  await mini.shot('before-restart');
  // Корзина пишется в хранилище телефона — ждём, пока запись появится.
  await expect.poll(() => mini.evalApp('JSON.stringify(my.getStorageInfoSync().keys)')).toMatch(/cart/);

  await mini.restart();
  menu = await mini.open(P.cart);

  await expect(menu.getByText(/Корзина · 1\s500 ₸/)).toBeVisible();
  await expect.poll(() => mini.text(P.cart)).toMatch(/Капучино\s+В корзине: 1 шт/);
  await mini.shot('after-restart');
});
