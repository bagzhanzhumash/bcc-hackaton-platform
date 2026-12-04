import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

test('ai-04: Вставляю длинный текст с эмодзи — чат не ломается', async ({ mini }) => {
  const page = await mini.open(P.ai);
  const message = field(page, 'Сообщение');
  const long = 'Подскажите, пожалуйста, ' + 'очень '.repeat(45) + 'подробно про кэшбэк 😀 <b>жирный</b>';
  expect(long.length).toBeGreaterThan(250);

  await typeInto(message, long);
  const inField = await message.inputValue();
  await mini.shot('pasted');
  await page.locator('.composer').getByRole('button').click();

  await expect(page.locator('.msg_user')).toHaveCount(1);
  await expect(page.locator('.msg_assistant')).toHaveCount(2);
  await expectNoSideScroll(mini, P.ai);
  await mini.shot('sent');
  const sent = (await page.locator('.msg_user').innerText()).trim();
  expect(sent, 'тег должен остаться текстом, эмодзи — на месте').toBe(inField);
  expect(inField.length, `в поле попало ${inField.length} символов из ${long.length}: текст обрезан без предупреждения`).toBe(long.length);
});
