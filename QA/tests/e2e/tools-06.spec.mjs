import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-06: Инструменты без платформы: «Ответ модели» и «Хранилище»', async ({ mini }) => {
  const ai = await mini.open(`${P.tool}?id=ai`);
  await ai.getByText('Спросить модель', { exact: true }).click();
  await expect(ai.getByText('Здравствуйте! Я AI-помощник. Чем помочь?')).toBeVisible();
  await mini.shot('ai-answer');
  await backTo(mini, P.home);

  const storage = await mini.open(`${P.tool}?id=storage`);
  const run = storage.getByText('Посчитать запуски', { exact: true });
  await run.click();
  await expect(storage.getByText('Запусков демо: 1')).toBeVisible();
  await run.click();
  await expect(storage.getByText('Запусков демо: 2')).toBeVisible();
  await mini.shot('storage-2');
});
