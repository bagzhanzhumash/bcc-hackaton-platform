import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('form-01: Считаю кредит на 5 лет и отправляю заявку в три шага', async ({ mini }) => {
  const loan = await mini.open(P.loan);
  await loan.getByText('5 лет', { exact: true }).click();
  await button(loan, 'Оформить').click();
  const page = await mini.page(P.form);

  await typeInto(field(page, 'Фамилия и имя'), 'Иванов Иван');
  await typeInto(field(page, 'Телефон'), '7011234567');
  await typeInto(field(page, 'ИИН'), '900101300123');
  await typeInto(field(page, 'Дата рождения'), '01011990');
  await mini.shot('step-1');
  await button(page, 'Дальше').click();

  await expect(page.getByText('Занятость', { exact: true })).toBeVisible();
  await chooseCity(page, 'Алматы');
  await typeInto(field(page, 'Доход в месяц'), '300000');
  await mini.shot('step-2');
  await button(page, 'Дальше').click();

  await expect(page.getByText('Заёмщик', { exact: true })).toBeVisible();
  await expect.poll(() => mini.text(P.form)).toMatch(/Кредит\s+1\s000\s000\s+₸\s+на 60 мес\.\s+Заёмщик\s+Иванов Иван\s+Алматы · По найму/);
  await page.getByText('Согласен на проверку в кредитном бюро').click();
  await mini.shot('step-3');
  await button(page, 'Отправить заявку').click();

  await expect(page.getByText('Заявка отправлена', { exact: true })).toBeVisible();
  await expect(page.getByText('Ответ придёт в течение 15 минут')).toBeVisible();
  await mini.shot('sent');
  await page.getByText('Готово', { exact: true }).click();
  await expect.poll(() => mini.route()).toBe(P.loan);
  await expect(loan.getByText('Ежемесячный платёж')).toBeVisible();
});
