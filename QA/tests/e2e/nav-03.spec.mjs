import { test, expect } from './fixtures.mjs';
import { P, backTo, expectNoSideScroll } from './steps.mjs';

test('nav-03: Открываю AI-помощника, «Мосты платформы» и «Согласия» и возвращаюсь назад', async ({ mini }) => {
  const home = await mini.page(P.home);

  await home.getByText('Трек 2. AI в SuperApp', { exact: true }).click();
  let track = await mini.page(P.track);
  await track.getByText('AI-помощник', { exact: true }).click();
  const ai = await mini.page(P.ai);
  await expect(ai.getByText('Здравствуйте! Чем помочь?')).toBeVisible();
  await expectNoSideScroll(mini, P.ai);
  await mini.shot('ai');
  await backTo(mini, P.track);
  await backTo(mini, P.home);

  await home.getByText('Трек 3. Платформа', { exact: true }).click();
  track = await mini.page(P.track);
  await track.getByText('Мосты платформы', { exact: true }).click();
  const bridges = await mini.page(P.bridges);
  for (const title of ['Сценарии', 'SDK песочницы', 'Журнал']) await expect(bridges.getByText(title, { exact: true })).toBeVisible();
  await expectNoSideScroll(mini, P.bridges);
  await mini.shot('bridges');
  await backTo(mini, P.track);

  await track.getByText('Согласия', { exact: true }).click();
  const consent = await mini.page(P.consent);
  await expect(consent.getByText('Сервис партнёра «Такси Город»')).toBeVisible();
  await expect(consent.getByText('Подключить', { exact: true })).toBeVisible();
  await expectNoSideScroll(mini, P.consent);
  await mini.shot('consent');
  await backTo(mini, P.track);
  await expect(track.getByText('Согласия', { exact: true })).toBeVisible();
});
