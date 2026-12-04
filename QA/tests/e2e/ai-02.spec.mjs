import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from './steps.mjs';

test('ai-02: Пишу помощнику «Сделай перевод» и отправляю', async ({ mini }) => {
  const page = await mini.open(P.ai);
  const message = field(page, 'Сообщение');
  const send = page.locator('.composer').getByRole('button');
  await expectDisabled(send);

  await typeInto(message, 'Сделай перевод');
  await expectEnabled(send);
  await mini.shot('typed');
  await send.click();

  await expect(page.locator('.msg_user')).toHaveText('Сделай перевод');
  await expect(page.getByText('Могу подготовить перевод: скажите получателя и сумму.')).toBeVisible();
  await expect(message).toHaveValue('');
  await mini.shot('answer');
});
