import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

test('pay-09: Ввожу в сумму буквы, вставленный текст и дробь — в оплату уходит то, что на экране', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.pay);
  const amount = field(page, 'Сумма');
  const shown = async () => (await page.locator('.input-2-masked-overlay').innerText()).replace(/[^\d.,]/g, '');

  // Буквы с клавиатуры в поле не попадают.
  await typeInto(amount, '');
  await amount.pressSequentially('12abc3');
  expect(await shown()).toBe('123');
  await mini.shot('letters');

  // Вставка текста с пробелом, запятой и буквами, затем дробная сумма с клавиатуры.
  await typeInto(amount, '');
  await mini.sim.keyboard.insertText('1 500,75 тг');
  await mini.shot('pasted');
  await typeInto(amount, '');
  await amount.pressSequentially('1500.75');
  const inField = await shown();
  await mini.shot('fraction');
  // Точка не должна стирать уже набранные цифры. Проверка мягкая: сценарий идёт дальше и показывает, сколько спишется.
  expect.soft(inField.replace(/[.,].*$/, ''), `набрано 1500.75, а в поле осталось «${inField}»: точка стёрла набранные цифры`).toBe('1500');

  await button(page, 'Оплатить').click();
  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible();
  await mini.shot('paid');
  const sent = paidSum((await payments(mini))[0]);
  const text = await mini.text(P.pay);
  const charged = Number((text.match(/Списано ([\d\s]+) ₸/) || [])[1].replace(/\s/g, ''));
  expect(charged, `на экране «Списано ${charged} ₸», а хосту ушло ${sent}`).toBe(sent);
  expect(Number(inField.replace(',', '.')), `в поле было ${inField}, а хосту ушло ${sent}`).toBe(sent);
});
