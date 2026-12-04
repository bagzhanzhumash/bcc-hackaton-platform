import { test, expect } from './fixtures.mjs';
import { P, backTo, expectNoSideScroll, tapInList } from './steps.mjs';

// Карточка в списке → экран примера и текст, по которому его видно.
const EXAMPLES = [
  ['Корзина', P.cart, 'Меню'],
  ['Бронь столика', P.booking, 'Гостей'],
  ['Кредитный калькулятор', P.loan, 'Ежемесячный платёж'],
  ['Анкета в три шага', P.form, 'Фамилия и имя'],
  ['Поиск и фильтры', P.catalog, /8 партнёров/],
  ['Загрузка, пусто, ошибка', P.states, 'Мои заказы'],
  ['Подтверждение оплаты', P.payConfirm, 'Капучино 300 мл'],
  ['Рядом со мной', P.nearby, 'Ближайшие сверху']
];

test('nav-04: В «Готовых экранах» открываю каждый пример и возвращаюсь', async ({ mini }) => {
  await mini.host({ geo: 'granted' }); // «Рядом со мной» спрашивает геопозицию при открытии
  const home = await mini.page(P.home);
  await home.getByText('Корзина, бронь, калькулятор и другие').click();
  const list = await mini.page(P.examples);
  await expectNoSideScroll(mini, P.examples);

  for (const [title, path, marker] of EXAMPLES) {
    await tapInList(list.getByText(title, { exact: true }));
    const card = await mini.page(P.tool);
    await expect(card.getByText('Для каких задач')).toBeVisible();
    await card.getByText('Открыть пример', { exact: true }).click();
    const screen = await mini.page(path);
    await expect(screen.getByText(marker).first()).toBeVisible();
    await expectNoSideScroll(mini, path);
    await mini.shot(path.split('/')[2]);
    await backTo(mini, P.tool);
    await backTo(mini, P.examples);
  }
  await expect(list.getByText('Рядом со мной', { exact: true })).toBeVisible();
});
