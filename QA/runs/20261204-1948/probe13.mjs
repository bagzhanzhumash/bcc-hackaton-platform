// Разведка 13: пустая шторка товара. Проверяем догадку: блок содержимого приложения назван class="sheet",
// как внутренний контейнер шторки дизайн-системы, и получает его стили. Меняем имя класса только в памяти страницы.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 200 с'); process.exit(2); }, 200_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const CART = 'tools/examples/cart/index';
const ev = (code) => h.evalInFrame(app, sim, CART, code);
const top = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return Math.round(r.top)+'..'+Math.round(r.bottom)+' из '+innerHeight})()`);
try {
  await h.cleanStart(app, sim);
  const page = await h.openPage(app, sim, CART);
  await sim.waitForTimeout(1500);
  await page.getByText('Капучино', { exact: true }).click();
  await sim.waitForTimeout(2500);
  console.log('элементы с классом sheet:', await ev(`JSON.stringify([].slice.call(document.querySelectorAll('.sheet')).map(function(e){var s=getComputedStyle(e);var r=e.getBoundingClientRect();return e.className+' | pos='+s.position+' top='+Math.round(r.top)+' h='+Math.round(r.height)+' transform='+s.transform+' data-showsheet='+e.getAttribute('data-showsheet')}))`));
  console.log('до: фото', await top('.sheet__image'));
  console.log('переименовано:', await ev(`(function(){var all=[].slice.call(document.querySelectorAll('.sheet'));var inner=all.filter(function(e){return e.querySelector('.sheet__image')&&!e.querySelector('.sheet')})[0];if(!inner)return 'внутренний блок не найден';inner.className=inner.className.replace(/\\bsheet\\b/,'pf-content');inner.style.transform='';return inner.className})()`));
  await sim.waitForTimeout(1200);
  console.log('после: фото', await top('.sheet__image'), '| количество', await top('.input-2-amount__steppers'));
  await sim.screenshot({ path: dir + 'probe13-renamed.png' });
} catch (e) {
  console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | '));
} finally {
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
