// Разведка симулятора: размеры окна, фреймы, DOM вокруг экрана мини-приложения.
import { homedir } from 'os';
import { launchSim, closeSim, resetStorage, evalInFrame } from '../../harness/ide.mjs';

const t0 = Date.now();
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
console.log('запуск, с:', (Date.now() - t0) / 1000);
try {
  console.log('окна:', await Promise.all(app.windows().map(async (w) => `${await w.title()} ${JSON.stringify(w.viewportSize())}`)));
  console.log('viewport sim:', sim.viewportSize(), await sim.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent })));
  console.log('--- фреймы ---');
  for (const f of sim.frames()) {
    const size = await f.frameElement().then((e) => e.boundingBox()).catch(() => null);
    console.log(JSON.stringify(f.name()), '|', f.url().slice(0, 120), '|', JSON.stringify(size));
  }
  console.log('--- DOM окна симулятора (вне фреймов) ---');
  console.log(await sim.evaluate(() => {
    const out = [];
    const walk = (el, d) => {
      if (d > 7) return;
      const r = el.getBoundingClientRect();
      out.push(`${'  '.repeat(d)}<${el.tagName.toLowerCase()} id=${el.id} class=${String(el.className).slice(0, 60)}> ${Math.round(r.width)}x${Math.round(r.height)} ${el.children.length ? '' : (el.textContent || '').slice(0, 40)}`);
      [...el.children].forEach((c) => walk(c, d + 1));
    };
    walk(document.body, 0);
    return out.slice(0, 120).join('\n');
  }));
  await sim.screenshot({ path: new URL('./probe-home.png', import.meta.url).pathname });
  console.log('getSystemInfoSync:', JSON.stringify(await evalInFrame(app, sim, 'app', 'my.getSystemInfoSync()')));
  console.log('pages:', JSON.stringify(await evalInFrame(app, sim, 'app', 'getCurrentPages().map(function(p){return p.route})')));
  await resetStorage(app, sim);
} finally {
  await closeSim(app);
  console.log('всего, с:', (Date.now() - t0) / 1000);
}
