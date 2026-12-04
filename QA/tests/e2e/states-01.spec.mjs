import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('states-01: Экран заказов: данные, пусто, ошибка и повтор', async ({ mini }) => {
  const page = await mini.open(P.states);
  for (const order of ['Капучино', 'Круассан', 'Сырники']) await expect(page.getByText(order, { exact: true })).toBeVisible();
  await expect.poll(() => mini.text(P.states)).toMatch(/Капучино\s+1\s500[\s\S]*Круассан\s+1\s200[\s\S]*Сырники\s+2\s400/);
  await mini.shot('data');

  await page.getByText('Пусто', { exact: true }).click();
  await expect(page.getByText('Заказов пока нет')).toBeVisible();
  await expect(page.getByText('Капучино', { exact: true })).toHaveCount(0);
  await mini.shot('empty');
  await page.getByText('Обновить', { exact: true }).click();
  await expect(page.getByText('Заказов пока нет')).toBeVisible();

  await page.getByText('Ошибка', { exact: true }).click();
  await expect(page.getByText('Не удалось загрузить заказы')).toBeVisible();
  await expect(page.getByText('Сервер недоступен')).toBeVisible();
  await mini.shot('error');
  await page.getByText('Повторить', { exact: true }).click();
  await expect(page.getByText('Не удалось загрузить заказы')).toBeVisible();
  expect(await mini.text(P.states)).not.toContain('[object Object]');

  await page.getByText('Данные', { exact: true }).click();
  await expect(page.getByText('Сырники', { exact: true })).toBeVisible();
  await expect(page.getByText('Не удалось загрузить заказы')).toHaveCount(0);
  await mini.shot('data-again');
});
