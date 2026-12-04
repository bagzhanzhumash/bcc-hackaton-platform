import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('consent-03: Дважды быстро нажимаю «Подключить» — подключение одно', async ({ mini }) => {
  await mini.host({ auth: 'ok' });
  const page = await mini.open(P.consent);
  await page.getByText('Передать имя и телефон партнёру').click();
  await page.getByText('Принимаю условия оферты сервиса').click();

  await doubleTap(page.getByText('Подключить', { exact: true }));

  await expect(page.getByText('Сервис подключён', { exact: true })).toBeVisible();
  await expect(page.getByText(/Приняты: personal, offer$/)).toBeVisible();
  await mini.sim.waitForTimeout(2000); // второй запрос входа, если бы он был, уже пришёл бы
  await mini.shot('connected');
  await expect(page.getByText('Сервис подключён', { exact: true })).toHaveCount(1);
  expect(await signIns(mini)).toHaveLength(1);
});
