// Разведка 16: шторка «Кэшбэк не меньше» в каталоге — видно ли её содержимое.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';
setTimeout(() => { console.log('СТОРОЖ'); process.exit(2); }, 200_000).unref();
const dir = new URL('.', import.meta.url).pathname;
for (const profile of ['ios', 'android']) {
  const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile });
  try {
    const C = 'tools/examples/catalog/index';
    const page = await h.openPage(app, sim, C);
    await sim.waitForTimeout(1500);
    await page.getByText('Кэшбэк', { exact: true }).first().click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe16-cashback-${profile}.png` });
    console.log(profile, await h.evalInFrame(app, sim, C, `(function(){function t(e){if(!e)return 'нет';var r=e.getBoundingClientRect();return Math.round(r.top)+'..'+Math.round(r.bottom)}var title=[].slice.call(document.querySelectorAll('*')).filter(function(e){return e.children.length===0&&e.textContent.trim()==='Кэшбэк не меньше'})[0];var btn=[].slice.call(document.querySelectorAll('*')).filter(function(e){return e.children.length===0&&/^Показать \\d/.test(e.textContent.trim())})[0];return 'заголовок '+t(title)+', кнопка «Показать» '+t(btn)+', высота экрана '+innerHeight})()`));
  } catch (e) { console.log(profile, 'ОШИБКА', String(e.message).split('\n')[0]); } finally { await h.resetStorage(app, sim).catch(() => {}); await h.closeSim(app); }
}
process.exit(0);
