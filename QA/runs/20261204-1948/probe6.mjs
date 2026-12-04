// Разведка 6: своё устройство 360×800 и что оно сообщает приложению.
import { homedir } from 'os';
import { launchSim, closeSim, evalInFrame } from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
const info = () => evalInFrame(app, sim, 'app', 'JSON.stringify(my.getSystemInfoSync())');
const waitApp = async () => {
  for (let i = 0; i < 40; i++) {
    await sim.waitForTimeout(500);
    if (await evalInFrame(app, sim, 'app', 'typeof my !== "undefined" && getCurrentPages().length').catch(() => 0)) return;
  }
  throw new Error('приложение не перезапустилось');
};
try {
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(500);
  await sim.getByText('Add', { exact: true }).last().click();
  await sim.waitForTimeout(800);
  const modal = sim.locator('.ant-modal');
  await modal.locator('input.ant-input').fill('Preflight Android 360x800');
  const nums = modal.locator('input.ant-input-number-input');
  await nums.nth(0).fill('360');
  await nums.nth(1).fill('800');
  await nums.nth(2).fill('3');
  await modal.getByText('Confirm').click();
  await sim.waitForTimeout(1500);
  console.log('ярлык после Confirm:', (await sim.locator('.deviceList').innerText()).trim());
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(500);
  console.log('меню:', JSON.stringify(await sim.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].filter((e) => e.offsetParent).map((e) => e.textContent.trim().slice(0, 40)))));
  await sim.getByText('Preflight Android 360x800', { exact: true }).last().click();
  await sim.waitForTimeout(1500);
  await waitApp();
  console.log('своё устройство =>', await info());
  console.log('окно страницы:', JSON.stringify(await evalInFrame(app, sim, 'demo/home/index', '({w: innerWidth, h: innerHeight, touch: "ontouchstart" in window, ua: navigator.userAgent})')));
  await sim.screenshot({ path: dir + 'probe-custom.png' });
} finally {
  await closeSim(app);
}
