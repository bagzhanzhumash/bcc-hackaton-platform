import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('cart-01: Собираю заказ в кофейне и оплачиваю с самовывозом', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const menu = await mini.open(P.cart);
  await expect(button(menu, 'Корзина пуста')).toBeVisible();

  // По одной штуке трёх товаров: количество в шторке не трогаю (см. cart-08).
  for (const [name, price] of [['Капучино', '1\\s500'], ['Круассан', '1\\s200'], ['Латте', '1\\s700']]) {
    await menu.getByText(name, { exact: true }).first().click();
    const add = menu.getByText(new RegExp(`В корзину · ${price} ₸`));
    await expect(add).toBeInViewport();
    await add.click();
    await expect.poll(() => mini.text(P.cart)).toMatch(new RegExp(`${name}\\s+В корзине: 1 шт`));
  }
  await expect(menu.getByText(/Корзина · 4\s400 ₸/)).toBeVisible();
  await mini.shot('menu-with-cart');
  await menu.getByText(/Корзина · 4\s400 ₸/).click();

  const basket = await mini.page(P.basket);
  await expect.poll(() => mini.text(P.basket)).toMatch(/Товары\s+4\s400\s+₸\s+Доставка\s+800\s+₸\s+Итого\s+5\s200/);
  await mini.shot('basket');

  await basket.getByText('Самовывоз', { exact: true }).click();
  await expect.poll(() => mini.text(P.basket)).toMatch(/Самовывоз\s+Бесплатно\s+Итого\s+4\s400/);

  await basket.getByText(/Оформить · 4\s400 ₸/).click();
  await expect(basket.getByText(/Оплатить 4\s400 ₸\?/)).toBeVisible();
  await expect(basket.getByText('Заберите на кассе через 10 минут')).toBeVisible();
  await mini.shot('confirm');
  expect(await payments(mini), 'до подтверждения оплата не уходит').toHaveLength(0);
  await basket.getByText('Оплатить', { exact: true }).click();

  await expect(basket.getByText('Заказ оплачен', { exact: true })).toBeVisible();
  await expect(basket.getByText(/4\s400 ₸ · заберите на кассе/)).toBeVisible();
  await mini.shot('paid');
  const pays = await payments(mini);
  expect(pays).toHaveLength(1);
  expect(paidSum(pays[0])).toBe(4400);

  await basket.getByText('Готово', { exact: true }).click();
  await expect(basket.getByText('Корзина пуста', { exact: true })).toBeVisible();
  await basket.getByText('В меню', { exact: true }).click();
  await expect.poll(() => mini.route()).toBe(P.cart);
  await expect(button(menu, 'Корзина пуста')).toBeVisible();
  await mini.shot('menu-empty-cart');
});
