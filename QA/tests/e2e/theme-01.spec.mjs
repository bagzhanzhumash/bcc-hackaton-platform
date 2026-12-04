import { test, expect } from './fixtures.mjs';
import { P, backTo } from './steps.mjs';

test('theme-01: Включаю тёмную тему — экраны становятся тёмными', async ({ mini }) => {
  const home = await mini.page(P.home);
  // Яркость цвета текста надписи: в тёмной теме текст светлый, в светлой — тёмный.
  const textBrightness = (path, label) =>
    mini.evalPage(path, `(function(){var el=[].slice.call(document.querySelectorAll('*')).filter(function(e){return e.children.length===0&&e.textContent.trim()===${JSON.stringify(label)}})[0];var c=getComputedStyle(el).color.match(/[\\d.]+/g).map(Number);return Math.round((c[0]+c[1]+c[2])/3)})()`);
  expect(await textBrightness(P.home, 'Выберите трек')).toBeLessThan(110);
  await mini.shot('light');

  await home.getByText('Тёмная тема', { exact: true }).click();
  await expect.poll(() => textBrightness(P.home, 'Выберите трек')).toBeGreaterThan(160);
  await mini.shot('dark-home');

  await home.getByText('Трек 1. Экосистема и платежи', { exact: true }).click();
  const track = await mini.page(P.track);
  await track.getByText('Оплата', { exact: true }).click();
  const pay = await mini.page(P.pay);
  await expect(pay.getByText('Кофейня «Зерно»')).toBeVisible();
  expect(await textBrightness(P.pay, 'Кофейня «Зерно»')).toBeGreaterThan(160);
  await mini.shot('dark-pay');

  await backTo(mini, P.track);
  await backTo(mini, P.home);
  await home.getByText('Тёмная тема', { exact: true }).click();
  await expect.poll(() => textBrightness(P.home, 'Выберите трек')).toBeLessThan(110);
  await mini.shot('light-again');
});
