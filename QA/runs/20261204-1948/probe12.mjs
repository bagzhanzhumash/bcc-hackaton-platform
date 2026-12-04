// Разведка 12: проверка догадки про пустую шторку — стиль страницы «.sheet» попадает на контейнер шторки дизайн-системы.
// Убираем правило только в памяти открытой страницы (исходники приложения не трогаем) и смотрим, появилось ли содержимое.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 200 с'); process.exit(2); }, 200_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const CART = 'tools/examples/cart/index';
const top = (sel) => h.evalInFrame(app, sim, CART, `(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return Math.round(r.top)+'..'+Math.round(r.bottom)+' из '+innerHeight})()`);
try {
  await h.cleanStart(app, sim);
  const page = await h.openPage(app, sim, CART);
  await sim.waitForTimeout(1500);
  const dropRule = `(function(){var n=0;[].slice.call(document.styleSheets).forEach(function(s){var rules;try{rules=s.cssRules}catch(e){return}for(var i=rules.length-1;i>=0;i--){var r=rules[i];if(r.selectorText==='.sheet'&&/padding-bottom:\\s*88px/.test(r.style.cssText)){s.deleteRule(i);n++}}});return n})()`;
  // 1) как есть: первое открытие и повторное открытие
  await page.getByText('Капучино', { exact: true }).click();
  await sim.waitForTimeout(2500);
  console.log('как есть, 1-е открытие: фото', await top('.sheet__image'), '| контейнер', await top('.overlay > .sheet'));
  await page.locator('body').click({ position: { x: 180, y: 160 }, force: true });
  await sim.waitForTimeout(1500);
  await page.getByText('Капучино', { exact: true }).first().click();
  await sim.waitForTimeout(2500);
  console.log('как есть, 2-е открытие: фото', await top('.sheet__image'), '| контейнер', await top('.overlay > .sheet'));
  await sim.screenshot({ path: dir + 'probe12-sheet-second-open.png' });
  await page.locator('body').click({ position: { x: 180, y: 160 }, force: true });
  await sim.waitForTimeout(1500);
  // 2) убираем правило страницы ДО открытия шторки
  console.log('удалено правил:', await h.evalInFrame(app, sim, CART, dropRule));
  await page.getByText('Латте', { exact: true }).first().click();
  await sim.waitForTimeout(2500);
  console.log('без стиля страницы, открытие: фото', await top('.sheet__image'), '| поле количества', await top('.input-2-amount__steppers'), '| контейнер', await top('.overlay > .sheet'));
  await sim.screenshot({ path: dir + 'probe12-sheet-without-page-style.png' });
} catch (e) {
  console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | '));
} finally {
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
