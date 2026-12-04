import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

test('cart-08: В шторке товара вижу фото, описание и количество и меняю количество', async ({ mini }) => {
  const menu = await mini.open(P.cart);
  await menu.getByText('Капучино', { exact: true }).first().click();
  await expect(menu.getByText(/В корзину · 1\s500 ₸/)).toBeInViewport();
  await mini.shot('sheet');

  // Содержимое шторки должно быть на экране, а не за его краем.
  await expect(menu.locator('.sheet__image'), 'фото товара не видно на экране').toBeInViewport();
  await expect(menu.getByRole('heading', { name: 'Капучино' }), 'название товара не видно на экране').toBeInViewport();
  await expect(menu.getByText('300 мл, двойной эспрессо и молоко').last(), 'описание товара не видно на экране').toBeInViewport();
  const plus = menu.locator('.input-2-amount__stepper').nth(1);
  await expect(plus, 'кнопки количества не видно на экране').toBeInViewport();

  await plus.click();
  await expect(menu.getByText(/В корзину · 3\s000 ₸/)).toBeVisible();
  await typeInto(field(menu, 'Количество'), '999');
  await expect(menu.getByText(/В корзину · 30\s000 ₸/)).toBeVisible(); // не больше 20 штук
  await mini.shot('quantity-20');
  await menu.getByText(/В корзину · 30\s000 ₸/).click();
  await expect.poll(() => mini.text(P.cart)).toMatch(/Капучино\s+В корзине: 20 шт/);
});
