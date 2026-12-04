import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-03: Инструмент «Поделиться»: отправлено, закрыто, недоступно', async ({ mini }) => {
  await mini.host({ share: 'sent' });
  const page = await mini.open(`${P.tool}?id=share`);
  const run = page.getByText('Поделиться ссылкой', { exact: true });

  await run.click();
  await expect(page.getByText('Отправлено', { exact: true })).toBeVisible();
  await expect(page.getByText('Канал: telegram')).toBeVisible();
  await mini.shot('sent');

  await mini.host({ share: 'cancelled' });
  await run.click();
  await expect(page.getByText('Не отправлено', { exact: true })).toBeVisible();
  await expect(page.getByText('Шит закрыт')).toBeVisible();

  await mini.host({ share: 'unavailable' });
  await run.click();
  await expect(page.getByText('Не получилось', { exact: true })).toBeVisible();
  await mini.shot('unavailable');
  expect(await mini.text(P.tool)).not.toContain('[object Object]');

  const shares = await mini.calls('bccShare');
  expect(shares).toHaveLength(3);
  expect(shares[0].params.url).toBe('https://bcc.kz');
});
