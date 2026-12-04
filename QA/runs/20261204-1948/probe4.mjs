// Разведка 4: размеры экрана устройств Android в симуляторе; что переживает смену устройства.
import { homedir } from 'os';
import { launchSim, closeSim, evalInFrame } from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
const info = () => evalInFrame(app, sim, 'app', '(function(){var i=my.getSystemInfoSync();return i.platform+" "+i.brand+" "+i.model+" "+i.windowWidth+"x"+i.windowHeight+" screen "+i.screenWidth+"x"+i.screenHeight+" status "+i.statusBarHeight+" title "+i.titleBarHeight})()');
const waitApp = async () => {
  for (let i = 0; i < 40; i++) {
    await sim.waitForTimeout(500);
    const ok = await evalInFrame(app, sim, 'app', 'typeof my !== "undefined" && getCurrentPages().length').catch(() => 0);
    if (ok) return;
  }
  throw new Error('приложение не перезапустилось');
};
try {
  console.log('по умолчанию:', await info());
  const list = [['Samsung', 'Galaxy S20 Ultra'], ['Samsung', 'Galaxy S10 5G'], ['Huawei', 'Huawei P30 Pro'], ['Huawei', 'Huawei Mate 20 Pro'], ['Huawei', 'Huawei P40 Pro+'], ['Xiaomi', 'Xiaomi 10 Pro'], ['Sony', 'Xperia 5'], ['Sony', 'Xperia 1 II'], ['Meizu', 'Meizu 17'], ['OnePlus', 'OnePlus 8 Pro'], ['Google', 'Pixel 5'], ['Google', 'Pixel 4'], ['Google', 'Nexus 5']];
  for (const [brand, model] of list) {
    await sim.locator('.deviceList').click();
    await sim.waitForTimeout(500);
    await sim.getByText(brand, { exact: true }).hover();
    await sim.waitForTimeout(500);
    await sim.getByText(model, { exact: true }).last().click();
    await sim.waitForTimeout(1500);
    await waitApp();
    console.log(model, '=>', await info(), '| ярлык:', (await sim.locator('.deviceList').innerText()).trim());
  }
  await sim.screenshot({ path: dir + 'probe-android.png' });
  // хвост меню: Screen Type
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(500);
  console.log('меню:', JSON.stringify(await sim.evaluate(() => [...document.querySelectorAll('[role=menuitem], [class*=menu-item], [class*=group-title]')].filter((e) => e.offsetParent).map((e) => e.textContent.trim().slice(0, 40)))));
  await sim.keyboard.press('Escape');
} finally {
  await closeSim(app);
}
