// Разведка 2: список устройств симулятора, тач, кнопка «Назад», консоль.
import { homedir } from 'os';
import { launchSim, closeSim, resetStorage, evalInFrame, openPage } from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
const logs = [];
sim.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 200)} @${(m.location().url || '').slice(-60)}`));
sim.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
try {
  // список устройств
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(800);
  const devices = await sim.locator('.ant-select-dropdown-menu-item').allTextContents();
  console.log('устройства:', JSON.stringify(devices));
  await sim.screenshot({ path: dir + 'probe-devices.png' });
  await sim.keyboard.press('Escape');
  await sim.locator('.zoomList').click();
  await sim.waitForTimeout(800);
  console.log('zoom:', JSON.stringify(await sim.locator('.ant-select-dropdown-menu-item').allTextContents()));
  await sim.keyboard.press('Escape');
  await sim.waitForTimeout(500);

  const home = sim.frames().find((f) => f.name() === '/demo/home/index');
  console.log('тач на главной:', JSON.stringify(await evalInFrame(app, sim, 'demo/home/index', '({touch: "ontouchstart" in window, pts: navigator.maxTouchPoints, w: innerWidth, h: innerHeight, dpr: devicePixelRatio})')));

  // переход по тапу и «Назад»
  await home.getByText('Трек 1. Экосистема и платежи').click();
  await sim.waitForTimeout(2500);
  console.log('фреймы после тапа:', sim.frames().map((f) => f.name()).join(' , '));
  console.log('pages:', JSON.stringify(await evalInFrame(app, sim, 'app', 'getCurrentPages().map(function(p){return p.route})')));
  await sim.screenshot({ path: dir + 'probe-track.png' });
  const track = sim.frames().find((f) => f.name().includes('demo/track/index'));
  console.log('track html head:', (await evalInFrame(app, sim, 'demo/track/index', 'document.body.innerHTML.slice(0, 1500)')));
  console.log('кнопки вне фрейма:', await sim.evaluate(() => [...document.querySelectorAll('#__tr-app-root *')].filter((e) => e.children.length === 0).slice(0, 40).map((e) => `${e.tagName}.${String(e.className).slice(0, 50)}:${(e.textContent || '').slice(0, 20)}`)));
} finally {
  console.log('--- консоль ---\n' + logs.slice(0, 60).join('\n'));
  await resetStorage(app, sim).catch(() => {});
  await closeSim(app);
}
