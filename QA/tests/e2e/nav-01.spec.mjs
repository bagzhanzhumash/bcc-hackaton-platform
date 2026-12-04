import { test, expect } from './fixtures.mjs';
import { P, backTo, expectNoSideScroll } from './steps.mjs';

test('nav-01: С главной открываю каждый трек и возвращаюсь назад', async ({ mini }) => {
  const home = await mini.page(P.home);
  await expectNoSideScroll(mini, P.home);
  const tracks = [
    ['Трек 1. Экосистема и платежи', ['Оплата', 'Счёт в ресторане']],
    ['Трек 2. AI в SuperApp', ['AI-помощник']],
    ['Трек 3. Платформа', ['Мосты платформы', 'Согласия']]
  ];
  for (const [title, cases] of tracks) {
    await home.getByText(title, { exact: true }).click();
    const track = await mini.page(P.track);
    for (const name of cases) await expect(track.getByText(name, { exact: true })).toBeVisible();
    await expectNoSideScroll(mini, P.track);
    await mini.shot(`track-${tracks.findIndex((t) => t[0] === title) + 1}`);
    await backTo(mini, P.home);
    await expect(home.getByText('Выберите трек', { exact: true })).toBeVisible();
  }
  await mini.shot('home-again');
});
