import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, backTo, doubleTap } from './steps.mjs';

test('tools-04: Инструмент «Настройки доступа»: открывается на iOS, на Android — понятный отказ', async ({ mini }) => {
  await mini.host();
  const page = await mini.open(`${P.tool}?id=settings`);

  await page.getByText('Открыть настройки', { exact: true }).click();

  if (mini.profile === 'ios') {
    await expect(page.getByText('Настройки открыты', { exact: true })).toBeVisible();
    expect(await mini.calls('bccOpenSettings')).toHaveLength(1);
  } else {
    await expect(page.getByText('Не получилось', { exact: true })).toBeVisible();
    await expect(page.getByText('Системные настройки из мини-приложения открываются только на iOS')).toBeVisible();
    expect(await mini.calls('bccOpenSettings')).toHaveLength(0);
  }
  await mini.shot('result');
});
