import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-05: Инструмент «Геопозиция»: доступ дан и доступ запрещён', async ({ mini }) => {
  await mini.host({ geo: 'granted' });
  const page = await mini.open(`${P.tool}?id=geo`);
  const run = page.getByText('Узнать координаты', { exact: true });

  await run.click();
  await expect(page.getByText('Координаты получены', { exact: true })).toBeVisible();
  await expect(page.getByText('Точность 30 м')).toBeVisible();
  await mini.shot('granted');

  await mini.host({ geo: 'denied' });
  await run.click();
  await expect(page.getByText('Координаты получены', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^(Отменено|Не получилось)$/)).toBeVisible();
  await mini.shot('denied');
  expect(await mini.calls('getLocation')).toHaveLength(2);
});
