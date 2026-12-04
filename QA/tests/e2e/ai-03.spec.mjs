import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('ai-03: Пустое сообщение не отправляется, двойное нажатие отправляет один раз', async ({ mini }) => {
  const page = await mini.open(P.ai);
  const message = field(page, 'Сообщение');
  const send = page.locator('.composer').getByRole('button');

  // Пустое поле: кнопка неактивна, нажатие ничего не добавляет.
  await expectDisabled(send);
  await send.click({ force: true, timeout: 5000 }).catch(() => {});
  // Одни пробелы: сообщение тоже не появляется.
  await typeInto(message, '   ');
  await send.click({ force: true, timeout: 5000 }).catch(() => {});
  await mini.sim.waitForTimeout(2000); // мок отвечает за 0,7 с — если бы сообщение ушло, ответ уже был бы виден
  await expect(page.locator('.msg_user')).toHaveCount(0);
  await expect(page.locator('.msg')).toHaveCount(1);
  await mini.shot('nothing-sent');

  await typeInto(message, 'привет');
  await doubleTap(send);
  await expect(page.getByText('Здравствуйте! Я AI-помощник. Чем помочь?')).toBeVisible();
  await mini.sim.waitForTimeout(2000); // второй ответ, если бы он был, пришёл бы за 0,7 с
  await expect(page.locator('.msg_user')).toHaveCount(1);
  await expect(page.locator('.msg')).toHaveCount(3);
  await mini.shot('one-message');
});
