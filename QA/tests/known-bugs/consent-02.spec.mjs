import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from '../e2e/steps.mjs';

test('consent-02: Отказываюсь от входа при подключении сервиса — вижу, что не получилось', async ({ mini }) => {
  await mini.host({ auth: 'refused' });
  const page = await mini.open(P.consent);
  await page.getByText('Передать имя и телефон партнёру').click();
  await page.getByText('Принимаю условия оферты сервиса').click();
  const before = await mini.text(P.consent);

  await page.getByText('Подключить', { exact: true }).click();
  await expect.poll(async () => (await signIns(mini)).length).toBe(1);
  await mini.sim.waitForTimeout(3000); // отказ приходит за 0,3 с; даём экрану время показать сообщение
  await mini.shot('after-refused-sign-in');

  await expect(page.getByText('Сервис подключён')).toHaveCount(0);
  const after = await mini.text(P.consent);
  expect(after, 'после отказа входа экран должен показать ошибку или просьбу войти, а он не изменился').not.toBe(before);
});
