import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

test('pay-08: Ввожу очень большую сумму — приложение не отправляет абсурдный платёж', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.pay);
  const typed = '99999999999999999999';
  await typeInto(field(page, 'Сумма'), typed);
  // Что поле показывает клиенту: цифры без пробелов.
  const shown = (await page.locator('.input-2-masked-overlay').innerText()).replace(/\D/g, '');
  await mini.shot('big-amount');

  await button(page, 'Оплатить').click({ timeout: 5000 }).catch(() => {});
  await mini.sim.waitForTimeout(3000); // ответ хоста приходит за 0,3 с; ждём итог, каким бы он ни был
  await mini.shot('after-pay');
  const pays = await payments(mini);

  // Поле либо ограничило ввод (показало начало набранного), либо показало набранное целиком.
  expect(typed.startsWith(shown), `поле показывает ${shown}, а набрано ${typed}`).toBe(true);
  if (pays.length) {
    const sent = paidSum(pays[0]);
    expect(String(sent), 'сумма в запросе к хосту должна совпадать с суммой в поле').toBe(shown);
    expect(Number.isSafeInteger(sent), `сумма ${sent} не хранится точно — копейки и тенге теряются`).toBe(true);
  }
});
