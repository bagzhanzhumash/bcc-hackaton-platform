// Диагностика запуска: окна IDE, состояние окна симулятора, снимки главного окна.
import { _electron as electron } from 'playwright';
import { homedir } from 'os';
import { pathToFileURL } from 'url';
setTimeout(() => { console.log('СТОРОЖ'); process.exit(2); }, 200_000).unref();
const dir = new URL('.', import.meta.url).pathname;
const t = (p, ms = 4000) => Promise.race([p, new Promise((r) => setTimeout(() => r('<<нет ответа>>'), ms))]);
const app = await electron.launch({
  executablePath: '/Applications/BCCGalaxy.app/Contents/MacOS/BCCGalaxy',
  args: ['--', `--projectUri=${pathToFileURL(`${homedir()}/Downloads/bcc-hackathon-starter`).href}`, '--volDriverLaunchMode=launch', '--projectType=mPaaS'],
  timeout: 60_000
});
const onDialog = (d) => { console.log('ДИАЛОГ:', d.type(), d.message().slice(0, 200)); d.accept().catch(() => {}); };
app.on('window', (w) => { w.on('dialog', onDialog); w.on('crash', () => console.log('ОКНО УПАЛО', w.url().slice(0, 80))); w.on('pageerror', (e) => console.log('pageerror', w.url().slice(-40), String(e.message).slice(0, 200))); });
app.windows().forEach((w) => w.on('dialog', onDialog));
const find = async (re) => { for (const w of app.windows()) if (re.test(String(await t(w.title().catch(() => ''))))) return w; };
let ok = false;
for (let i = 1; i <= 16 && !ok; i++) {
  await new Promise((r) => setTimeout(r, 10000));
  const sim = await find(/^Lyra Simulator$/);
  const ide = await find(/ - bcc-hackathon-starter$/);
  console.log(`${i * 10}с: окон ${app.windows().length}; sim: ${sim ? sim.frames().map((f) => f.name() || f.url().slice(0, 40)).join(' , ') : 'нет'}`);
  if (sim) {
    console.log('  sim state:', JSON.stringify(await t(sim.evaluate(() => ({ vis: document.visibilityState, w: innerWidth, h: innerHeight, html: document.body.innerHTML.length, text: document.body.innerText.slice(0, 200) })).catch((e) => 'ERR ' + e.message.split('\n')[0]))));
    ok = sim.frames().some((f) => f.name() === 'app');
  }
  if (ide && (i === 3 || i === 9 || ok)) await ide.screenshot({ path: `${dir}diag-ide-${i * 10}.png`, timeout: 8000 }).then(() => console.log('  снимок IDE', i * 10)).catch((e) => console.log('  снимок IDE:', e.message.split('\n')[0]));
}
console.log(ok ? 'СИМУЛЯТОР ЗАРАБОТАЛ' : 'симулятор так и не загрузил приложение');
await Promise.race([app.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
try { app.process().kill('SIGKILL'); } catch (e) {}
process.exit(0);
