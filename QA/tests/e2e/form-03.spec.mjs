import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('form-03: Заявка: кнопка «Назад» и выход с экрана не теряют введённое', async ({ mini }) => {
  let page = await mini.open(P.form);
  const fill = { 'Фамилия и имя': 'Иванов Иван', 'Телефон': '7011234567', 'ИИН': '900101300123', 'Дата рождения': '01011990' };
  for (const [label, value] of Object.entries(fill)) await typeInto(field(page, label), value);
  await button(page, 'Дальше').click();
  await expect(page.getByText('Занятость', { exact: true })).toBeVisible();

  // «Назад» внизу экрана: шаг 1 с теми же значениями.
  await button(page, 'Назад').click();
  for (const [label, value] of Object.entries(fill)) await expect(field(page, label)).toHaveValue(value);
  await mini.shot('back-to-step-1');

  // Ухожу с экрана стрелкой и открываю его снова: черновик на месте.
  await backTo(mini, P.home);
  page = await mini.open(P.form);
  for (const [label, value] of Object.entries(fill)) await expect(field(page, label)).toHaveValue(value);
  await mini.shot('draft-restored');
});
