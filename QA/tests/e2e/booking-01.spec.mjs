import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('booking-01: Бронирую столик: дата, время, гости, зона, пожелания', async ({ mini }) => {
  const page = await mini.open(P.booking);
  const tomorrow = dayAhead(1);

  await pickDate(page, tomorrow.date);
  await expect(page.getByText('Занятое время недоступно')).toBeVisible();
  const free = page.locator('.bcc-chip:not(.bcc-chip_disabled)').first();
  const time = (await free.innerText()).trim();
  await free.click();
  await page.getByText('5+', { exact: true }).first().click();
  await page.getByText('Терраса', { exact: true }).first().click();
  await typeInto(field(page, 'Пожелания'), 'У окна, детский стул');
  await mini.shot('filled');

  await button(page, 'Проверить бронь').click();
  await expect(page.getByText('Ваша бронь', { exact: true })).toBeVisible();
  await expect(page.getByText(`${tomorrow.text}, ${time}`, { exact: true })).toBeVisible();
  await expect(page.getByText('Напомним за час')).toBeVisible();
  await expect(page.getByText('У окна, детский стул', { exact: true })).toBeVisible();
  await expect.poll(() => mini.text(P.booking)).toMatch(/Ваша бронь[\s\S]*Гостей\s+5\+[\s\S]*Где\s+Терраса/);
  await mini.shot('review');

  await page.getByText('Подтвердить', { exact: true }).click();
  await expect(page.getByText('Столик забронирован', { exact: true })).toBeVisible();
  await expect(page.getByText(`${tomorrow.text}, ${time} · 5+`)).toBeVisible();
  await mini.shot('booked');
  await page.getByText('Готово', { exact: true }).click();
  await expect(page.getByText('Столик забронирован', { exact: true })).toBeHidden();
});
