// Разведка 15: (A) стрелка «Назад» при трёх экранах в стеке — почему уходит на два экрана; (B) вкладка категории в каталоге.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';
setTimeout(() => { console.log('СТОРОЖ: 220 с'); process.exit(2); }, 220_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const con = h.watchConsole(sim);
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | ')); } };
const stack = () => h.evalInFrame(app, sim, 'app', 'getCurrentPages().map(function(p){return p.route.split("/").slice(-3,-1).join("/")}).join(" > ")');
const build = async () => {
  const home = await h.waitPage(sim, 'demo/home/index');
  await home.getByText('Трек 1. Экосистема и платежи', { exact: true }).click();
  const track = await h.waitPage(sim, 'demo/track/index');
  await track.getByText('Оплата', { exact: true }).click();
  await h.waitPage(sim, 'cases/t1-payments/pages/pay/index');
  await sim.waitForTimeout(1200);
};
const toHome = async () => { for (let i = 0; i < 4 && (await h.currentRoute(app, sim)) !== 'demo/home/index'; i++) { await h.evalInFrame(app, sim, 'app', 'my.navigateBack(), 1'); await sim.waitForTimeout(900); } };
try {
  await h.cleanStart(app, sim);
  await sec('A. назад', async () => {
    await build();
    console.log('стек:', await stack(), '| стрелок:', await sim.locator('.return-icon').count(), '| видимых:', await sim.locator('.return-icon:visible').count());
    console.log('контейнеры страниц:', await sim.evaluate(() => [...document.querySelectorAll('#__tr-app-root > *')].map((e) => `${e.className.slice(0, 50)} z=${getComputedStyle(e).zIndex} disp=${getComputedStyle(e).display} стрелка=${!!e.querySelector('.return-icon')}`)));
    await sim.locator('.return-icon').last().click();
    for (const ms of [300, 1200]) { await sim.waitForTimeout(ms); console.log(`click .last(): через ${ms} мс стек:`, await stack()); }
    await toHome(); await build();
    await sim.locator('.return-icon').last().dispatchEvent('click');
    await sim.waitForTimeout(1500);
    console.log('dispatchEvent(click) на последней стрелке → стек:', await stack());
    await toHome(); await build();
    const box = await sim.locator('.return-icon').last().boundingBox();
    await sim.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await sim.mouse.down(); await sim.waitForTimeout(80); await sim.mouse.up();
    await sim.waitForTimeout(1500);
    console.log('мышь: нажать-отпустить с паузой 80 мс → стек:', await stack());
    await toHome(); await build();
    await h.evalInFrame(app, sim, 'app', 'my.navigateBack(), 1');
    await sim.waitForTimeout(1500);
    console.log('my.navigateBack() → стек:', await stack());
    await toHome();
  });
  await sec('B. вкладка «Еда»', async () => {
    const page = await h.openPage(app, sim, 'tools/examples/catalog/index');
    await sim.waitForTimeout(1200);
    await h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();p=p[p.length-1];var o=p.onCategory;self.__cat=[];p.onCategory=function(e){var info={type:typeof e,keys:e&&typeof e==='object'?Object.keys(e).join(','):String(e),hasCurrentTarget:!!(e&&e.currentTarget)};try{o.apply(this,arguments);info.result='ok'}catch(err){info.result='исключение: '+err.message}self.__cat.push(info)};return 1})()`);
    await page.getByText('Еда', { exact: true }).click();
    await sim.waitForTimeout(1000);
    console.log('onCategory получил:', await h.evalInFrame(app, sim, 'app', 'JSON.stringify(self.__cat)'));
    console.log('данные страницы:', await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();var d=p[p.length-1].data;return JSON.stringify([d.category,d.foundText])})()'));
  });
} finally {
  console.log('\nконсоль:', JSON.stringify(con.filter((c) => c.type !== 'warning').map((c) => c.text.slice(0, 300)), null, 1).slice(0, 900));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
