import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('consent-01: Даю обязательные согласия и подключаю сервис', async ({ mini }) => {
  await mini.host({ auth: 'ok' });
  const page = await mini.open(P.consent);
  const connect = page.getByText('Подключить', { exact: true });

  // Только необязательное согласие и одно обязательное — подключить нельзя.
  await page.getByText('Получать предложения партнёра').click();
  await page.getByText('Передать имя и телефон партнёру').click();
  await connect.click({ force: true, timeout: 5000 }).catch(() => {});
  await mini.sim.waitForTimeout(2000); // убеждаемся, что нажатие неактивной кнопки ничего не сделало
  await expect(page.getByText('Сервис подключён')).toHaveCount(0);
  expect(await signIns(mini)).toHaveLength(0);
  await mini.shot('one-required-missing');

  await page.getByText('Принимаю условия оферты сервиса').click();
  await connect.click();
  await expect(page.getByText('Сервис подключён', { exact: true })).toBeVisible();
  await expect(page.getByText(/Приняты: personal, offer, marketing/)).toBeVisible();
  await mini.shot('connected');
  expect(await signIns(mini)).toHaveLength(1);

  // Снимаю обязательное согласие — плашка исчезает, кнопка снова неактивна.
  await page.getByText('Принимаю условия оферты сервиса').click();
  await expect(page.getByText('Сервис подключён')).toHaveCount(0);
  await connect.click({ force: true, timeout: 5000 }).catch(() => {});
  await mini.sim.waitForTimeout(2000);
  await expect(page.getByText('Сервис подключён')).toHaveCount(0);
  await mini.shot('required-removed');
});
