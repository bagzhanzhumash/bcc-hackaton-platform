// Находит окно «Lyra Simulator», снимает скриншот и показывает,
// где внутри рисуется мини-приложение: фреймы или <webview>.
import { _electron as electron } from 'playwright';
import { homedir } from 'os';
import { pathToFileURL } from 'url';

// Проект открывается при запуске; другой путь — переменной PROJECT.
const project = process.env.PROJECT || `${homedir()}/MiniProjects/hackathon`;

const app = await electron.launch({
  executablePath: '/Applications/BCCGalaxy.app/Contents/MacOS/BCCGalaxy',
  // Аргументы после «--» разбирает ExternalLaunchLifeCycleContribution IDE:
  // нужны оба, projectUri и volDriverLaunchMode; projectType — тип адаптера.
  args: ['--', `--projectUri=${pathToFileURL(project).href}`, '--volDriverLaunchMode=launch', '--projectType=mPaaS'],
  timeout: 60_000
});

console.log(`IDE запущена с проектом ${project}. Жду окно симулятора до 3 минут…`);
const deadline = Date.now() + 180_000;
let sim;
while (!sim && Date.now() < deadline) {
  for (const w of app.windows()) if ((await w.title().catch(() => '')) === 'Lyra Simulator') sim = w;
  if (!sim) await new Promise((r) => setTimeout(r, 2000));
}
if (!sim) { console.log('Окно Lyra Simulator не появилось'); await app.close(); process.exit(1); }

await new Promise((r) => setTimeout(r, 8000)); // дать мини-приложению отрисоваться
await sim.screenshot({ path: 'sim.png' });
console.log('Скриншот: ' + process.cwd() + '/sim.png');

console.log('\n--- фреймы ---');
for (const f of sim.frames()) console.log(f.name() || '(без имени)', '|', f.url().slice(0, 160));

console.log('\n--- webview и iframe в DOM ---');
const tags = await sim.evaluate(() =>
  [...document.querySelectorAll('webview, iframe')].map((e) => ({
    tag: e.tagName.toLowerCase(),
    src: (e.getAttribute('src') || '').slice(0, 160),
    size: `${e.clientWidth}x${e.clientHeight}`
  }))
);
console.log(tags.length ? tags : '(нет)');

// Логика мини-приложения живёт во фрейме «app»: туда внедряется фальшивый хост.
const worker = sim.frames().find((f) => f.name() === 'app');
if (worker) {
  const my = await worker.evaluate(() => typeof my === 'undefined' ? null : {
    methods: Object.keys(my).length,
    has: ['call', 'miniAppEventProcessing', 'request', 'getSystemInfo'].filter((k) => k in my)
  }).catch((e) => 'ошибка: ' + e.message);
  console.log('\n--- my во фрейме app ---\n', my);
}

console.log('\n--- текст в окне симулятора (первые 300 символов) ---');
console.log((await sim.evaluate(() => document.body.innerText)).slice(0, 300));

await app.close();
