import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('pay-07: Стираю сумму или ввожу ноль — оплатить нельзя', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.pay);
  const amount = field(page, 'Сумма');
  const pay = button(page, 'Оплатить');
  await expectEnabled(pay);

  for (const value of ['', '0']) {
    await typeInto(amount, value);
    await expectDisabled(pay);
    await mini.shot(value === '' ? 'empty' : 'zero');
    await pay.click({ force: true, timeout: 5000 }).catch(() => {});
    await mini.sim.waitForTimeout(2000); // убеждаемся, что нажатие неактивной кнопки ничего не отправило
    expect(await payments(mini)).toHaveLength(0);
    await expect(page.getByText(/Оплачено|Банк отказал|Оплата отменена/)).toHaveCount(0);
  }

  // С суммой кнопка снова активна.
  await typeInto(amount, '1500');
  await expectEnabled(pay);
});
