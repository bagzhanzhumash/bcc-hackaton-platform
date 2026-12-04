import { test, expect } from './fixtures.mjs';
import { P } from './steps.mjs';

// Те же точки, что показывает экран, и точка клиента из фальшивого хоста: порядок считаем независимо от приложения.
const ME = [43.2371, 76.9456];
const PLACES = [['Зерно на Абая', 43.2405, 76.9178], ['Зерно в Есентай', 43.2185, 76.9275], ['Зерно у Арбата', 43.2617, 76.9453], ['Зерно в Медеу', 43.1576, 77.0591], ['Зерно у Байтерека', 43.2381, 76.9095]];
const rad = (d) => (d * Math.PI) / 180;
const dist = ([, lat, lon]) => 2 * 6371000 * Math.asin(Math.sqrt(Math.sin(rad(lat - ME[0]) / 2) ** 2 + Math.cos(rad(ME[0])) * Math.cos(rad(lat)) * Math.sin(rad(lon - ME[1]) / 2) ** 2));
const BY_DISTANCE = [...PLACES].sort((a, b) => dist(a) - dist(b)).map((p) => p[0]);
const BY_NAME = PLACES.map((p) => p[0]).sort((a, b) => a.localeCompare(b, 'ru'));
/** Названия кофеен в том порядке, в каком они идут на экране. */
const shownOrder = (text) => PLACES.map((p) => p[0]).sort((a, b) => text.indexOf(a) - text.indexOf(b));

test('nearby-01: Разрешаю геопозицию — кофейни отсортированы по расстоянию', async ({ mini }) => {
  await mini.host({ geo: 'granted' });
  const page = await mini.open(P.nearby);

  await expect(page.getByText('Ближайшие сверху')).toBeVisible();
  for (const [name] of PLACES) await expect(page.getByText(name, { exact: true })).toBeVisible();
  const text = await mini.text(P.nearby);
  expect(shownOrder(text)).toEqual(BY_DISTANCE);
  expect(shownOrder(text).at(-1)).toBe('Зерно в Медеу');
  expect(text).toMatch(/\d\s?км/);
  await expect(page.getByText('Не знаем, где вы')).toHaveCount(0);
  await mini.shot('sorted-by-distance');

  await page.getByText('Зерно на Абая', { exact: true }).click();
  await expect(page.getByText('Зерно на Абая: пр. Абая, 52')).toBeVisible();
  await mini.shot('place-tapped');
});
