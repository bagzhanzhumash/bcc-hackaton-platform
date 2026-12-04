// Обход всех страниц: текст экрана, поля ввода и скриншот каждой. Один запуск IDE.
import { homedir } from 'os';
import { writeFileSync, mkdirSync } from 'fs';
import * as h from '../../harness/ide.mjs';

const profile = process.argv[2] || 'ios';
const dir = new URL(`./crawl-${profile}/`, import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
const PAGES = [
  'demo/home/index', 'demo/track/index?id=t1', 'demo/track/index?id=t2', 'demo/track/index?id=t3',
  'cases/t1-payments/pages/pay/index', 'cases/t1-payments/pages/bill/index', 'cases/t2-ai/pages/assistant/index',
  'cases/t3-platform/pages/bridges/index', 'cases/t3-platform/pages/consent/index',
  'tools/pages/index/index', 'tools/pages/examples/index', 'tools/pages/tool/index?id=payment',
  'tools/examples/states/index', 'tools/examples/pay-confirm/index', 'tools/examples/form/index', 'tools/examples/nearby/index',
  'tools/examples/cart/index', 'tools/examples/basket/index', 'tools/examples/booking/index', 'tools/examples/loan/index', 'tools/examples/catalog/index'
];
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile });
const con = h.watchConsole(sim);
const out = {};
try {
  await h.cleanStart(app, sim);
  console.log('устройство:', (await sim.locator('.deviceList').innerText()).trim(), await h.evalInFrame(app, sim, 'app', '(function(){var i=my.getSystemInfoSync();return i.platform+" "+i.windowWidth+"x"+i.windowHeight})()'));
  for (const p of PAGES) {
    const name = p.split('?')[0];
    try {
      if (p !== 'demo/home/index') await h.openPage(app, sim, p);
      await sim.waitForTimeout(2500);
      const text = await h.screenText(app, sim, name);
      const controls = await h.evalInFrame(app, sim, name, `JSON.stringify([].slice.call(document.querySelectorAll('input, textarea, [role], button, [class*=button], [class*=switch], [class*=checkbox], [class*=segment], [class*=chip], [class*=slider]')).slice(0, 60).map(function(e){return e.tagName.toLowerCase()+'.'+String(e.className).slice(0,70)+(e.getAttribute('role')?' role='+e.getAttribute('role'):'')+(e.type?' type='+e.type:'')+(e.value?' value='+e.value:'')+(e.placeholder?' ph='+e.placeholder:'')+' | '+(e.innerText||'').slice(0,30).replace(/\\n/g,' ')}))`);
      const overflow = await h.evalInFrame(app, sim, name, '(function(){var d=document.documentElement;return d.scrollWidth+"/"+d.clientWidth})()');
      out[p] = { text, controls: JSON.parse(controls), overflow, route: await h.currentRoute(app, sim) };
      await sim.screenshot({ path: `${dir}${name.replace(/\//g, '_')}${p.includes('?') ? '_' + p.split('=')[1] : ''}.png` });
      if (p !== 'demo/home/index') { await h.tapBack(sim); await sim.waitForTimeout(1200); out[p].afterBack = await h.currentRoute(app, sim); }
    } catch (e) {
      out[p] = { error: String(e.message || e) };
    }
  }
} finally {
  out.console = con;
  writeFileSync(`${dir}crawl.json`, JSON.stringify(out, null, 1));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
}
for (const [p, v] of Object.entries(out)) if (p !== 'console') console.log(`\n=== ${p} | route=${v.route} afterBack=${v.afterBack} overflow=${v.overflow} ${v.error || ''}\n${(v.text || '').replace(/\n+/g, ' ¦ ').slice(0, 900)}`);
console.log('\nконсоль:', out.console.length, JSON.stringify(out.console.slice(0, 15), null, 1));
