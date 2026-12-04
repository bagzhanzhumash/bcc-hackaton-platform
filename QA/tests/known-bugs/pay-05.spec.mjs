import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from '../e2e/steps.mjs';

test('pay-05: Отказываюсь от входа при оплате — приложение объясняет, что нужен вход', async ({ mini }) => {
  await mini.host({ auth: 'refused', payment: 'held' });
  const page = await mini.open(P.pay);

  await page.getByText('Оплатить', { exact: true }).click();
  await expect.poll(async () => (await signIns(mini)).length).toBe(1);
  // Ждём, пока экран покажет итог: плашка с любым результатом.
  await expect(page.getByText(/Банк отказал|Оплата отменена|Платформа не ответила|вход|Вход|войти|Войдите/).first()).toBeVisible();
  await mini.shot('result');

  expect(await payments(mini), 'без входа запрос оплаты уходить не должен').toHaveLength(0);
  await expect(page.getByText('История оплат')).toHaveCount(0);
  await expect(page.getByText('Банк отказал', { exact: true }), 'банк не отказывал: клиент не вошёл').toHaveCount(0);
  expect(await mini.text(P.pay), 'сообщение должно говорить про вход по-русски').toMatch(/вход|войти|войдите|авториз/i);
});
