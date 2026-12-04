// Образец теста для QA-агента: банк отказал в оплате, экран показывает отказ.
import { test, expect } from './fixtures.mjs';

const PAY = 'cases/t1-payments/pages/pay/index';

test('Оплата: банк отказал — экран показывает отказ и причину', async ({ mini }) => {
  await mini.host({ payment: 'declined', platform: 'ios' });
  const page = await mini.open(PAY);

  await page.getByText('Оплатить', { exact: true }).click();

  await expect(page.getByText('Банк отказал')).toBeVisible();
  await expect(page.getByText('Недостаточно средств (Preflight)')).toBeVisible();
  const payCalls = (await mini.log()).filter((c) => c.type === 'MINIAPP_PAYMENT_REQUEST');
  expect(payCalls).toHaveLength(1);
});
