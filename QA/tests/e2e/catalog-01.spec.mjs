import { test, expect } from './fixtures.mjs';
import { P, typeInto, expectNoSideScroll } from './steps.mjs';

test('catalog-01: Ищу партнёров по названию и сбрасываю поиск', async ({ mini }) => {
  const page = await mini.open(P.catalog);
  const search = page.locator('input').first();
  const found = (text) => expect(page.getByText(text, { exact: true })).toBeVisible();

  // Сначала больший кэшбэк: первым идёт кинотеатр (15%).
  await found('8 партнёров');
  await expect.poll(() => mini.text(P.catalog)).toMatch(/8 партнёров\s+Кинотеатр «Арман»[\s\S]*15\s+%[\s\S]*Пиццерия «Сыр»/);
  await mini.shot('all');

  await typeInto(search, 'ЗЕРНО');
  await found('1 партнёр');
  await expect(page.getByText('Кофейня «Зерно»', { exact: true })).toBeVisible();
  await expect(page.getByText('Аптека Плюс')).toHaveCount(0);
  await mini.shot('search');
  await typeInto(search, '');
  await found('8 партнёров');

  await typeInto(search, 'zzz');
  await found('0 партнёров');
  await expect(page.getByText('Ничего не нашли')).toBeVisible();
  await mini.shot('nothing-found');
  await page.getByText('Сбросить', { exact: true }).click();
  await found('8 партнёров');
  await expect(search).toHaveValue('');
  await expectNoSideScroll(mini, P.catalog);
});
