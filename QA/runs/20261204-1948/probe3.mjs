// Разведка 3: устройства Android в меню симулятора и их размеры.
import { homedir } from 'os';
import { launchSim, closeSim, evalInFrame } from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
try {
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(800);
  // что за DOM у выпадающего меню
  console.log(await sim.evaluate(() => {
    const el = [...document.querySelectorAll('body *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Samsung');
    let p = el, chain = [];
    for (let i = 0; i < 6 && p; i++, p = p.parentElement) chain.push(`${p.tagName}.${String(p.className).slice(0, 80)}`);
    return chain.join('\n  < ');
  }));
  for (const brand of ['Google', 'Samsung', 'Huawei', 'Xiaomi', 'OnePlus', 'Sony', 'Meizu']) {
    await sim.getByText(brand, { exact: true }).hover();
    await sim.waitForTimeout(600);
    const items = await sim.evaluate(() => [...document.querySelectorAll('[class*=submenu] li, [class*=sub] [role=menuitem]')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()));
    console.log(brand, JSON.stringify(items));
  }
  await sim.screenshot({ path: dir + 'probe-devices2.png' });
  // прокрутить меню вниз: Screen Type
  const tail = await sim.evaluate(() => [...document.querySelectorAll('[role=menuitem], [class*=menu-item]')].map((e) => e.textContent.trim()).slice(-30));
  console.log('хвост меню:', JSON.stringify(tail));
} finally {
  await closeSim(app);
}
