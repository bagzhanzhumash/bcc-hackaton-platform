import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

// Аннуитет по той же формуле, что в описании калькулятора; считаем независимо от приложения.
const annuity = (amount, yearRate, months) => (amount * (yearRate / 12)) / (1 - Math.pow(1 + yearRate / 12, -months));
const sp = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\\s');
const result = (amount, rate, months) => {
  const pay = annuity(amount, rate, months);
  return new RegExp(`Ежемесячный платёж\\s+${sp(pay)}\\s+₸\\s+Ставка\\s+${Math.round(rate * 100)}%\\s+Переплата\\s+${sp(pay * months - amount)}\\s+₸`);
};

test('loan-01: Кредитный калькулятор: платёж меняется от срока и опций, есть предупреждение и график', async ({ mini }) => {
  const page = await mini.open(P.loan);
  const warning = page.getByText(/Платёж больше 50% от дохода 400\s000 ₸/);

  // По умолчанию: 1 000 000 ₸, 2 года, страхование включено — 19%.
  await expect.poll(() => mini.text(P.loan)).toMatch(result(1000000, 0.19, 24));
  await expect(warning).toHaveCount(0);
  await mini.shot('default');

  await page.getByText('График платежей', { exact: true }).first().click();
  await expect(page.getByText(/^24 мес\. · 19%$/)).toBeInViewport();
  await expect(page.getByText(/^\d+\. [а-я]{3} \d{4}$/)).toHaveCount(24);
  await expect(page.getByText(/^1\. [а-я]{3} \d{4}$/)).toBeInViewport();
  await mini.shot('schedule');
  await page.locator('.overlay.show .tint').click({ position: { x: 100, y: 60 }, force: true });
  await expect(page.getByText(/^24 мес\. · 19%$/)).not.toBeInViewport();

  await page.getByText('Зарплатный клиент', { exact: true }).click();
  await expect.poll(() => mini.text(P.loan)).toMatch(result(1000000, 0.18, 24));
  await page.getByText('Страхование', { exact: true }).click();
  await expect.poll(() => mini.text(P.loan)).toMatch(result(1000000, 0.2, 24));

  await page.getByText('6 мес', { exact: true }).click();
  await expect.poll(() => mini.text(P.loan)).toMatch(result(1000000, 0.2, 6));
  await expect(warning).toHaveCount(0); // 176 тыс. ₸ меньше половины дохода
  await mini.shot('six-months');

  // Платёж больше 200 000 ₸ — предупреждение.
  await typeInto(field(page, 'Сумма'), '5000000');
  await expect.poll(() => mini.text(P.loan)).toMatch(result(5000000, 0.2, 6));
  await expect(warning).toBeVisible();
  await expect(page.getByText('Увеличьте срок или уменьшите сумму')).toBeVisible();
  await mini.shot('warning');
});
