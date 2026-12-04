import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('form-02: Заявка: ошибки в полях не дают перейти дальше', async ({ mini }) => {
  const page = await mini.open(P.form);
  const next = button(page, 'Дальше');

  // Пустой шаг 1.
  await next.click();
  for (const error of ['Фамилия и имя через пробел', 'Номер из 10 цифр после +7', 'ИИН — 12 цифр', 'Дата в формате ДД.ММ.ГГГГ']) await expect(page.getByText(error)).toBeVisible();
  await expect(page.getByText('Занятость', { exact: true })).toHaveCount(0);
  await mini.shot('step-1-empty');

  // Неполные значения и возраст меньше 21 года.
  await typeInto(field(page, 'Фамилия и имя'), 'Иван');
  await typeInto(field(page, 'Телефон'), '701');
  await typeInto(field(page, 'ИИН'), '123');
  await typeInto(field(page, 'Дата рождения'), '01012015');
  await next.click();
  for (const error of ['Фамилия и имя через пробел', 'Номер из 10 цифр после +7', 'ИИН — 12 цифр', 'Кредит — с 21 года']) await expect(page.getByText(error)).toBeVisible();
  await expect(page.getByText('Занятость', { exact: true })).toHaveCount(0);
  await mini.shot('step-1-wrong');

  await typeInto(field(page, 'Фамилия и имя'), 'Иванов Иван');
  await typeInto(field(page, 'Телефон'), '7011234567');
  await typeInto(field(page, 'ИИН'), '900101300123');
  await typeInto(field(page, 'Дата рождения'), '01011990');
  await next.click();
  await expect(page.getByText('Занятость', { exact: true })).toBeVisible();

  // Шаг 2: города нет, доход ниже минимума.
  await typeInto(field(page, 'Доход в месяц'), '50000');
  await next.click();
  await expect(page.getByText(/Минимальный доход — 85\s000 ₸/)).toBeVisible();
  await expect(page.getByText('Заёмщик', { exact: true })).toHaveCount(0);
  await mini.shot('step-2-wrong');

  await chooseCity(page, 'Астана');
  await typeInto(field(page, 'Доход в месяц'), '90000');
  await next.click();
  await expect(page.getByText('Заёмщик', { exact: true })).toBeVisible();

  // Шаг 3 без согласия.
  await button(page, 'Отправить заявку').click();
  await expect(page.getByText('Нужно согласие')).toBeVisible();
  await mini.sim.waitForTimeout(2500); // отправка занимает 1,2 с — убеждаемся, что её не было
  await expect(page.getByText('Заявка отправлена')).toHaveCount(0);
  await mini.shot('step-3-no-consent');
});
