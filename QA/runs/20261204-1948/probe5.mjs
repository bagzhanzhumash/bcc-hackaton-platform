// Разведка 5: форма «Custom devices → Add».
import { homedir } from 'os';
import { launchSim, closeSim, evalInFrame } from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
const { app, sim } = await launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`);
try {
  console.log('ярлык при запуске:', (await sim.locator('.deviceList').innerText()).trim());
  await sim.locator('.deviceList').click();
  await sim.waitForTimeout(500);
  await sim.getByText('Add', { exact: true }).last().click();
  await sim.waitForTimeout(1500);
  await sim.screenshot({ path: dir + 'probe-add-device.png' });
  console.log('окна:', await Promise.all(app.windows().map((w) => w.title())));
  console.log(await sim.evaluate(() => [...document.querySelectorAll('input, select, button, label, .ant-modal *')].filter((e) => e.offsetParent).slice(0, 80).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)} ${e.getAttribute('placeholder') || ''} ${e.children.length ? '' : (e.textContent || '').trim().slice(0, 30)} ${e.value || ''}`).join('\n')));
} finally {
  await closeSim(app);
}
