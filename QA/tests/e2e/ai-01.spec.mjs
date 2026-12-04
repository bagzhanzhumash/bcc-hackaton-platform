import { test, expect } from './fixtures.mjs';
import { P, backTo, doubleTap, field, expectNoSideScroll } from './steps.mjs';

test('ai-01: Нажимаю подсказку «Как работает кэшбэк?» — помощник отвечает', async ({ mini }) => {
  const page = await mini.open(P.ai);
  await expect(page.getByText('Мок — подключите бэкенд')).toBeVisible();
  await expect(page.getByText('Здравствуйте! Чем помочь?')).toBeVisible();
  await mini.shot('chat');

  await page.getByText('Как работает кэшбэк?').click();

  await expect(page.getByText('Думает…')).toBeVisible();
  await expect(page.getByText(/^\s*Кэшбэк начисляется до 5-го числа следующего месяца/)).toBeVisible();
  await expect(page.getByText('Думает…')).toHaveCount(0);
  // Мой вопрос остался в чате, подсказки исчезли.
  await expect(page.getByText('Как работает кэшбэк?')).toHaveCount(1);
  await expect(page.getByText('Сделай перевод')).toHaveCount(0);
  await mini.shot('answer');
});
