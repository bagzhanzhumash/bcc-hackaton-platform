import { test, expect } from '../e2e/fixtures.mjs';
import { P, typeInto, expectNoSideScroll } from '../e2e/steps.mjs';

test('catalog-03: Выбираю категорию «Еда» — остаются только кафе', async ({ mini }) => {
  const page = await mini.open(P.catalog);
  await expect(page.getByText('8 партнёров', { exact: true })).toBeVisible();

  await page.getByText('Еда', { exact: true }).click();
  await mini.shot('after-tap-food');
  await expect(page.getByText('2 партнёра', { exact: true }), 'после нажатия на «Еда» список не изменился').toBeVisible();
  await expect(page.getByText('Пиццерия «Сыр»', { exact: true })).toBeVisible();
  await expect(page.getByText('Аптека Плюс')).toHaveCount(0);

  await page.getByText('Все', { exact: true }).click();
  await expect(page.getByText('8 партнёров', { exact: true })).toBeVisible();
  await mini.shot('all-again');
});
