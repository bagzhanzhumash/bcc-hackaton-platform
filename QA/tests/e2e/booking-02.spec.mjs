import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('booking-02: Бронь: без даты и времени забронировать нельзя, занятое время не выбирается', async ({ mini }) => {
  const page = await mini.open(P.booking);
  const busy = page.locator('.bcc-chip.bcc-chip_disabled');
  const free = page.locator('.bcc-chip:not(.bcc-chip_disabled)');

  // Без даты: всё время недоступно, кнопка неактивна.
  await expect(page.getByText('Сначала выберите дату')).toBeVisible();
  await expect(busy).toHaveCount(7);
  await expectDisabled(button(page, 'Выберите дату'));
  await page.getByText('12:00', { exact: true }).click({ force: true });
  await expectDisabled(button(page, 'Выберите дату'));
  await mini.shot('no-date');

  // Дата есть, времени нет: два времени заняты, кнопка неактивна.
  await pickDate(page, dayAhead(1).date);
  await expect(page.getByText(dayAhead(1).text)).toBeVisible();
  await expect(busy).toHaveCount(2);
  await expect(free).toHaveCount(5);
  await expectDisabled(button(page, 'Выберите время'));
  await busy.first().click({ force: true });
  await expectDisabled(button(page, 'Выберите время'));
  await mini.shot('date-no-time');

  await free.first().click();
  await expectEnabled(button(page, 'Проверить бронь'));
  await mini.shot('time-picked');

  // Другая дата — время выбираю заново.
  await pickDate(page, dayAhead(2).date);
  await expect(page.getByText(dayAhead(2).text)).toBeVisible();
  await expectDisabled(button(page, 'Выберите время'));
  await mini.shot('date-changed');
});
