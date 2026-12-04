import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

// Аннуитет по той же формуле, что в описании калькулятора; считаем независимо от приложения.
const annuity = (amount, yearRate, months) => (amount * (yearRate / 12)) / (1 - Math.pow(1 + yearRate / 12, -months));
const sp = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\\s');
const result = (amount, rate, months) => {
  const pay = annuity(amount, rate, months);
  return new RegExp(`Ежемесячный платёж\\s+${sp(pay)}\\s+₸\\s+Ставка\\s+${Math.round(rate * 100)}%\\s+Переплата\\s+${sp(pay * months - amount)}\\s+₸`);
};

test('loan-02: Калькулятор: ввожу сумму ниже минимума, выше максимума и текст', async ({ mini }) => {
  const page = await mini.open(P.loan);
  const amount = field(page, 'Сумма');
  const numbersAreSane = async () => {
    const text = await mini.text(P.loan);
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
    const pay = Number((text.match(/Ежемесячный платёж\s+([\d\s]+)\s+₸/) || [])[1].replace(/\s/g, ''));
    const over = Number((text.match(/Переплата\s+(-?[\d\s]+)\s+₸/) || [])[1].replace(/\s/g, ''));
    expect(pay).toBeGreaterThan(0);
    expect(over).toBeGreaterThan(0);
  };

  await typeInto(amount, '0');
  await amount.blur();
  await expect(amount).toHaveValue('100000');
  await expect.poll(() => mini.text(P.loan)).toMatch(result(100000, 0.19, 24));
  await numbersAreSane();
  await mini.shot('below-min');

  await typeInto(amount, '999999999');
  await amount.blur();
  await expect(amount).toHaveValue('5000000');
  await expect.poll(() => mini.text(P.loan)).toMatch(result(5000000, 0.19, 24));
  await numbersAreSane();
  await mini.shot('above-max');

  await amount.click({ force: true });
  await amount.pressSequentially('abc');
  await amount.blur();
  await expect(amount).toHaveValue('5000000');
  await numbersAreSane();
  await mini.shot('letters');
});
