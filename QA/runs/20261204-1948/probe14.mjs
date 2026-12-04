// Разведка 14: кнопка «применить промокод» в корзине и выбор города сразу после открытия списка.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';
setTimeout(() => { console.log('СТОРОЖ: 200 с'); process.exit(2); }, 200_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const data = (expr = 'd') => h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();var d=p[p.length-1].data;return JSON.stringify(${expr})})()`);
const field = (page, label) => page.locator(`xpath=//*[normalize-space(text())="${label}"]/ancestor::*[.//input or .//textarea][1]//*[self::input or self::textarea]`).first();
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | ')); } };
try {
  await h.cleanStart(app, sim);
  await sec('промокод', async () => {
    await h.evalInFrame(app, sim, 'app', `my.setStorageSync({key:'mtk-store-example-cart',data:{}}), 1`);
    const menu = await h.openPage(app, sim, 'tools/examples/cart/index');
    await sim.waitForTimeout(1000);
    await menu.getByText('Капучино', { exact: true }).first().click();
    await menu.getByText(/В корзину · /).click();
    await sim.waitForTimeout(800);
    await menu.getByText(/Корзина · /).click();
    const basket = await h.waitPage(sim, 'tools/examples/basket/index');
    await sim.waitForTimeout(1000);
    const promo = field(basket, 'Промокод');
    await promo.click({ force: true });
    await promo.fill('BCC10');
    await sim.waitForTimeout(500);
    console.log('после ввода:', await data('[d.promo,d.promoState]'), '| html иконок:', await h.evalInFrame(app, sim, 'tools/examples/basket/index', `document.querySelector('.bcc-input-2__icons').outerHTML.replace(/<!--.*?-->/g,'').slice(0,400)`));
    const B = 'tools/examples/basket/index';
    // Счётчики: события браузера на иконке и вызовы обработчика страницы.
    await h.evalInFrame(app, sim, B, `(function(){window.__ev={};var el=document.querySelector('.bcc-input-2__icons');['touchstart','touchend','mousedown','click'].forEach(function(t){el.addEventListener(t,function(){window.__ev[t]=(window.__ev[t]||0)+1},true)});return 1})()`);
    await h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();p=p[p.length-1];self.__apply=0;var o=p.onApplyPromo;p.onApplyPromo=function(){self.__apply++;return o.apply(this,arguments)};return 1})()`);
    await basket.locator('.bcc-input-2__icons .icon-right-1').click();
    await sim.waitForTimeout(800);
    console.log('клик по стрелке → события на иконке:', await h.evalInFrame(app, sim, B, 'JSON.stringify(window.__ev)'), '| вызовов onApplyPromo:', await h.evalInFrame(app, sim, 'app', 'self.__apply'), '| promoState:', await data('d.promoState'));
    // Контроль: тот же способ нажатия на строку корзины должен сработать (обработчик onRemove).
    await h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();p=p[p.length-1];var d=p.onApplyPromo;p.onApplyPromo.call(p);return 1})()`);
    await sim.waitForTimeout(600);
    console.log('прямой вызов обработчика страницы → promoState:', await data('d.promoState'), '| экран:', (await h.screenText(app, sim, B)).replace(/\n+/g, ' ¦ ').slice(100, 330));
    console.log('экран:', (await h.screenText(app, sim, 'tools/examples/basket/index')).replace(/\n+/g, ' ¦ ').slice(120, 420));
  });
} finally {
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
