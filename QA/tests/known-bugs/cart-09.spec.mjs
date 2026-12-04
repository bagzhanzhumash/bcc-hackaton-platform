import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

/** Добавить в корзину одну штуку товара: открыть шторку и нажать «В корзину». */
async function addOne(menu, name) {
  await menu.getByText(name, { exact: true }).first().click();
  await menu.getByText(/В корзину · /).click();
  await expect(menu.getByText(/В корзину · /)).toBeHidden();
}

test('cart-09: Применяю промокод BCC10 в корзине — скидка 10%', async ({ mini }) => {
  const menu = await mini.open(P.cart);
  await addOne(menu, 'Сырники');
  await addOne(menu, 'Лимонад');
  await menu.getByText(/Корзина · 4\s300 ₸/).click();
  const basket = await mini.page(P.basket);
  const promo = field(basket, 'Промокод');
  const apply = basket.locator('.bcc-input-2__icons .icon-right-1');

  // Неверный промокод.
  await typeInto(promo, 'ABC');
  await expect(apply, 'стрелка «применить» появляется, когда промокод введён').toBeVisible();
  await apply.click();
  await mini.shot('after-apply-abc');
  await expect(basket.getByText('Такого промокода нет'), 'после нажатия на стрелку ничего не произошло').toBeVisible();
  await expect.poll(() => mini.text(P.basket)).toMatch(/Итого\s+5\s100/);

  // Верный промокод, строчными буквами.
  await typeInto(promo, 'bcc10');
  await apply.click();
  await expect(basket.getByText('Скидка применена')).toBeVisible();
  await expect.poll(() => mini.text(P.basket)).toMatch(/Скидка\s+−430\s+₸\s+Доставка\s+800\s+₸\s+Итого\s+4\s670/);
  await mini.shot('promo-applied');
});
