import { test, expect } from './fixtures.mjs';
import { P, backTo, doubleTap, field, expectNoSideScroll } from './steps.mjs';

test('ai-05: Выключаю моки запросов — помощник честно говорит, что бэкенд не задан', async ({ mini }) => {
  const bridges = await mini.open(P.bridges);
  await bridges.getByText('Ответы из моков', { exact: true }).click();
  await expect(bridges.getByText(/моки запросов → выкл/)).toBeVisible();
  await mini.shot('mocks-off');

  const ai = await mini.open(P.ai);
  await expect(ai.getByText('Модель команды', { exact: true })).toBeVisible();
  await ai.getByText('Сделай перевод').click();
  await expect(ai.getByText('Не получилось ответить: Моки выключены, а адрес бэкенда не задан (env.aiBaseUrl)')).toBeVisible();
  await mini.shot('honest-error');

  await backTo(mini, P.bridges);
  await bridges.getByText('Ответы из моков', { exact: true }).click();
  await expect(bridges.getByText(/моки запросов → вкл/)).toBeVisible();
  await mini.shot('mocks-on');
});
