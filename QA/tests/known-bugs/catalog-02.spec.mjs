import { test, expect } from '../e2e/fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, backTo, doubleTap, field, typeInto, button, expectDisabled, expectEnabled, expectNoSideScroll, pickDate, dayAhead, chooseCity } from '../e2e/steps.mjs';

test('catalog-02: Сортирую партнёров и ставлю фильтр кэшбэка в шторках', async ({ mini }) => {
  const page = await mini.open(P.catalog);
  await expect(page.getByText('8 партнёров', { exact: true })).toBeVisible();

  // Сортировка.
  await page.locator('.bcc-filter-sort').click();
  await mini.shot('sort-sheet');
  const byName = page.getByText('По алфавиту', { exact: true });
  await expect(byName, 'варианты сортировки не видны на экране').toBeInViewport();
  await byName.click();
  await expect.poll(() => mini.text(P.catalog)).toMatch(/8 партнёров\s+Аптека Плюс/);

  // Кэшбэк не меньше 10%.
  await page.getByText('Кэшбэк', { exact: true }).first().click();
  const slider = field(page, 'Кэшбэк');
  await expect(slider, 'поле «Кэшбэк не меньше» не видно на экране').toBeInViewport();
  await typeInto(slider, '10');
  await slider.blur();
  await page.getByText('Показать 3', { exact: true }).click();
  await expect(page.getByText('3 партнёра', { exact: true })).toBeVisible();
  await expect(page.getByText('от 10%', { exact: true })).toBeVisible();
  await mini.shot('cashback-10');
});
