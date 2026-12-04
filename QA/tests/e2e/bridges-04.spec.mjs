import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bridges-04: Переключаю сценарии моков оплаты и геопозиции — выбор сохраняется', async ({ mini }) => {
  let page = await mini.open(P.bridges);
  const payScenario = () => page.getByText('Платёжная шторка', { exact: true });

  // Оплата идёт по кругу и возвращается к sdk.
  await expect(page.getByText('sdk', { exact: true })).toBeVisible();
  for (const next of ['held', 'declined', 'cancelled', 'timeout', 'sdk', 'held']) {
    await payScenario().click();
    await expect(page.getByText(next, { exact: true })).toBeVisible();
  }

  // Геопозиция: granted → denied, мост отвечает по выбранному сценарию.
  await expect(page.getByText('granted', { exact: true })).toBeVisible();
  await page.getByText('Геопозиция', { exact: true }).first().click();
  await expect(page.getByText('denied', { exact: true })).toBeVisible();
  await page.getByText('geoBridge.getLocation()').click();
  await expect(page.getByText(/geo → \{"status":"denied"\}/)).toBeVisible();
  await mini.shot('held-denied');

  // Ухожу с экрана и возвращаюсь: выбор тот же.
  await mini.back();
  await expect.poll(() => mini.route()).toBe(P.home);
  await expect.poll(() => mini.sim.frames().some((f) => f.name().includes(P.bridges))).toBe(false);
  page = await mini.open(P.bridges);
  await expect(page.getByText('held', { exact: true })).toBeVisible();
  await expect(page.getByText('denied', { exact: true })).toBeVisible();
  await mini.shot('kept-after-return');
});
