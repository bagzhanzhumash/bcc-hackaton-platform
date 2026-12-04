// Общий запуск: BCCGalaxy под Playwright с проектом, ждём окно «Lyra Simulator».
import { _electron as electron } from 'playwright';
import { homedir } from 'os';
import { pathToFileURL } from 'url';

// video: папка для записи экрана (файл появится после closeSim; путь — sim.video().path()).
// profile: ios | android — устройство симулятора (см. setProfile); без него остаётся последнее выбранное.
export async function launchSim(project = process.env.PROJECT || `${homedir()}/MiniProjects/hackathon`, { video, profile } = {}) {
  // Обычно симулятор готов за 15 с. Изредка IDE зависает на старте — тогда закрываем её и запускаем заново.
  for (let attempt = 1; ; attempt++) {
    const app = await electron.launch({
      recordVideo: video ? { dir: video } : undefined,
      executablePath: '/Applications/BCCGalaxy.app/Contents/MacOS/BCCGalaxy',
      // Аргументы после «--» разбирает ExternalLaunchLifeCycleContribution IDE.
      args: ['--', `--projectUri=${pathToFileURL(project).href}`, '--volDriverLaunchMode=launch', '--projectType=mPaaS'],
      timeout: 60_000
    });
    // Свои обработчики диалогов: без них Playwright сам закрывает диалог IDE при выходе
    // и падает с «No dialog is showing», если диалог уже исчез.
    const onDialog = (d) => d.accept().catch(() => {});
    app.windows().forEach((w) => w.on('dialog', onDialog));
    app.on('window', (w) => w.on('dialog', onDialog));
    console.log(`IDE запущена с проектом ${project}. Жду симулятор до 75 с (попытка ${attempt})…`);
    const deadline = Date.now() + 75_000;
    while (Date.now() < deadline) {
      for (const w of app.windows()) {
        if ((await w.title().catch(() => '')) === 'Lyra Simulator' && w.frames().some((f) => f.name() === 'app')) {
          await new Promise((r) => setTimeout(r, 2000)); // дать странице отрисоваться
          w.setDefaultTimeout(15_000); // без этого действие Playwright может ждать бесконечно
          if (profile) await setProfile(app, w, profile);
          return { app, sim: w };
        }
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    await closeSim(app);
    if (attempt === 3) throw new Error('Симулятор не появился за три попытки по 75 с');
  }
}

// Закрыть IDE без падения на гонке с диалогом выхода.
// Если IDE не закрылась за 20 с — завершаем процесс.
export const closeSim = (app) =>
  Promise.race([app.close().catch(() => {}), new Promise((r) => setTimeout(r, 20_000))]).then(() => { try { app.process().kill('SIGKILL'); } catch (e) {} });

// Стереть хранилище мини-приложения (сессию SDK, историю оплат): иначе прогоны
// влияют друг на друга. Звать до первого вызова SDK.
export const resetStorage = (app, sim) => evalInFrame(app, sim, 'app', 'my.clearStorageSync(), "ok"');

// Фальшивый хост BCC KZ: подменяет my.call во фрейме логики и отвечает на вызовы
// SDK песочницы по сценарию. payment: held | declined | cancelled | timeout (нет ответа).
// auth: ok | refused. share: sent | cancelled | unavailable (шит «Поделиться», bccShare).
// geo: granted | denied | unavailable — ответ my.getLocation (это API контейнера, не SDK);
// без geo отвечает сам симулятор. Остальные вызовы уходят в настоящий my.call.
// Ставить до первого вызова SDK. ES5: в рантайме appx нет globalThis.
export function installFakeHost(app, sim, { payment = 'held', auth = 'ok', platform = 'ios', theme = 'light', share = 'sent', geo } = {}) {
  const code = `(function (o) {
    if (my.__preflight) { my.__preflight = o; return 'сценарий обновлён'; }
    var real = my.call.bind(my);
    var log = self.__preflightLog = [];
    my.__preflight = o;
    var pay = {
      held: function () { return { success: true, transactionId: 'PF-' + Date.now() }; },
      declined: function () { return { success: false, error: 'DECLINED', errorMessage: 'Недостаточно средств (Preflight)' }; },
      cancelled: function () { return { success: false, error: 11, errorMessage: 'cancel' }; },
      timeout: function () { return null; }
    };
    var shares = {
      sent: function () { return { success: true, channel: 'telegram' }; },
      cancelled: function () { return { success: false, error: 11, errorMessage: 'cancel' }; },
      unavailable: function () { return { success: false, error: 13, errorMessage: 'Share sheet unavailable (Preflight)' }; }
    };
    var host = {
      getStartupParams: function () { return { mpaasTheme: my.__preflight.theme }; },
      getSystemInfo: function () { var i = my.__preflight.platform === 'ios'; return { platform: i ? 'iOS' : 'Android', system: my.__preflight.platform, windowWidth: i ? 390 : 360, windowHeight: i ? 844 : 800 }; },
      bccGetAppVersion: function () { return { version: '4.45.0' }; },
      bccSplashClose: function () { return { success: true }; },
      bccShare: function () { return shares[my.__preflight.share](); },
      bccOpenSettings: function () { return { success: true }; },
      miniAppEventProcessing: function (p) {
        if (p.type === 'MINIAPP_OPEN_AUTHORIZATION') return { success: my.__preflight.auth === 'ok' };
        if (p.type === 'MINIAPP_PAYMENT_REQUEST') return pay[my.__preflight.payment]();
        return { success: true };
      }
    };
    my.call = function (name, params, cb) {
      if (!host[name]) return real(name, params, cb);
      var reply = host[name](params || {});
      log.push({ at: Date.now(), name: name, type: params && params.type, params: params, reply: reply === null ? 'нет ответа' : reply });
      if (reply !== null && typeof cb === 'function') setTimeout(function () { cb(reply); }, 300);
    };
    // Геопозиция — my.getLocation контейнера. Коды отказа как у Alipay: 11 — нет разрешения, 13 — не удалось определить.
    var realGeo = my.getLocation;
    my.getLocation = function (p) {
      var g = my.__preflight.geo;
      if (!g) return realGeo.call(my, p);
      var fail = g === 'denied' ? { error: 11, errorMessage: 'Нет доступа к геопозиции (Preflight)' } : g === 'unavailable' ? { error: 13, errorMessage: 'Геопозиция не определена (Preflight)' } : null;
      var ok = { latitude: '43.2371', longitude: '76.9456', accuracy: '30' };
      log.push({ at: Date.now(), name: 'getLocation', reply: fail || ok });
      setTimeout(function () { if (fail) { p && p.fail && p.fail(fail); } else { p && p.success && p.success(ok); } p && p.complete && p.complete(fail || ok); }, 300);
    };
    return 'фальшивый хост установлен';
  })(${JSON.stringify({ payment, auth, platform, theme, share, geo: geo || null })})`;
  return evalInFrame(app, sim, 'app', code);
}

// Журнал вызовов фальшивого хоста за прогон.
export const hostLog = (app, sim) => evalInFrame(app, sim, 'app', 'self.__preflightLog || []');

// Дождаться фрейма страницы (Playwright Frame: локаторы, клики) — после тапа или navigateTo.
export async function waitPage(sim, pagePath, timeoutMs = 20_000) {
  const path = pagePath.replace(/^\//, '');
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const f = sim.frames().find((x) => x.name().replace(/^\//, '') === path);
    if (f) { await f.waitForLoadState().catch(() => {}); return f; }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`страница ${path} не открылась за ${timeoutMs / 1000} с`);
}

// Открыть страницу мини-приложения (можно с ?query) и дождаться её фрейма.
export async function openPage(app, sim, pagePath, timeoutMs = 20_000) {
  const path = pagePath.replace(/^\//, '');
  await evalInFrame(app, sim, 'app', `my.navigateTo({ url: '/${path}' }), 'ok'`);
  return waitPage(sim, path.split('?')[0], timeoutMs);
}

// Маршрут верхней страницы стека (то, что сейчас видит клиент).
export const currentRoute = (app, sim) => evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p.length?p[p.length-1].route:""})()');

// «Назад» — стрелка в шапке симулятора (нативная панель супераппа), у верхней страницы.
// Одно событие click, а не настоящий клик мышью: на клик мышью симулятор при трёх и более экранах
// в стеке реагирует дважды и уходит сразу на два экрана назад (проверено: runs/20261204-1948/probe15.log).
export const tapBack = (sim) => sim.locator('.return-icon').last().dispatchEvent('click');

// Текст экрана страницы (через CDP: надёжно и для фреймов без globalThis).
// Пока страница только создаётся, body ещё нет — тогда текст пустой.
export const screenText = (app, sim, pagePath) => evalInFrame(app, sim, pagePath.replace(/^\//, ''), '(document.body && document.body.innerText) || ""');

// Выполнить выражение во фрейме мини-приложения в обход Playwright evaluate
// (во фрейме нет globalThis). Через CDP: ищем контекст исполнения этого фрейма.
export async function evalInFrame(app, sim, frameName, expression) {
  const cdp = await app.context().newCDPSession(sim);
  try {
  const contexts = [];
  cdp.on('Runtime.executionContextCreated', (e) => contexts.push(e.context));
  await cdp.send('Runtime.enable');
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const all = [];
  const walk = (t) => { all.push(t.frame); (t.childFrames || []).forEach(walk); };
  walk(frameTree);
  const frame = all.find((f) => f.name === frameName) || all.find((f) => (f.name || '').includes(frameName));
  if (!frame) throw new Error(`фрейм ${frameName} не найден`);
  const ctx = contexts.find((c) => c.auxData && c.auxData.frameId === frame.id && c.auxData.isDefault);
  if (!ctx) throw new Error(`контекст фрейма ${frameName} не найден`);
  const r = await cdp.send('Runtime.evaluate', { expression, contextId: ctx.id, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
  } finally {
    await cdp.detach().catch(() => {}); // иначе сессии копятся за прогон
  }
}

// Устройства симулятора для профилей. Android 360×800 в списке нет — заводим своё устройство.
const DEVICES = {
  ios: { name: 'iPhone 13', brand: 'iPhone' }, // 390×844
  android: { name: 'Preflight Android 360x800', custom: { width: 360, height: 800, dpr: 3 } }
};

// Дождаться, пока симулятор перезапустит мини-приложение после действия act (смена устройства, обновление).
async function afterRestart(app, sim, act) {
  await evalInFrame(app, sim, 'app', 'self.__pfOld = 1').catch(() => {});
  await act();
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 500));
    const fresh = await evalInFrame(app, sim, 'app', 'typeof self.__pfOld === "undefined" && typeof my !== "undefined" && getCurrentPages().length > 0').catch(() => false);
    if (fresh) { await new Promise((r) => setTimeout(r, 1500)); return; }
  }
  throw new Error('мини-приложение не перезапустилось за 60 с');
}

// Выбрать устройство симулятора под профиль. Симулятор сам сообщает приложению платформу и размер экрана.
// Выбор запоминается IDE между запусками, поэтому проверяем его при каждом запуске.
export async function setProfile(app, sim, profile) {
  const d = DEVICES[profile];
  if (!d) throw new Error(`неизвестный профиль: ${profile}`);
  const list = sim.locator('.deviceList');
  if ((await list.innerText()).trim() === d.name) return;
  await afterRestart(app, sim, async () => {
    await list.click();
    await sim.waitForTimeout(500);
    const item = sim.getByRole('menuitem').filter({ hasText: new RegExp(`^${d.name}$`) }).last();
    if (!(await item.isVisible().catch(() => false))) {
      if (d.brand) {
        await sim.getByRole('menuitem').filter({ hasText: new RegExp(`^${d.brand}$`) }).last().hover();
        await sim.waitForTimeout(500);
      } else {
        await sim.getByRole('menuitem').filter({ hasText: /^Add$/ }).last().click();
        const modal = sim.locator('.ant-modal');
        await modal.locator('input.ant-input').fill(d.name);
        const nums = modal.locator('input.ant-input-number-input');
        await nums.nth(0).fill(String(d.custom.width));
        await nums.nth(1).fill(String(d.custom.height));
        await nums.nth(2).fill(String(d.custom.dpr));
        await modal.getByText('Confirm').click();
        await sim.waitForTimeout(1000);
        if ((await list.innerText()).trim() === d.name) return; // IDE сразу выбрала новое устройство
        await list.click();
        await sim.waitForTimeout(500);
      }
    }
    await item.click();
  });
  const now = (await list.innerText()).trim();
  if (now !== d.name) throw new Error(`устройство не переключилось: ${now}, нужно ${d.name}`);
}

// Перезапустить мини-приложение в симуляторе (кнопка «обновить»): память логики сбрасывается.
export const reloadApp = (app, sim) => afterRestart(app, sim, () => sim.locator('.simulator-topbar .topbarBtn').first().click());

// Чистый старт: хранилище пусто и в памяти нет следов прошлого запуска
// (рубильник моков и тема читаются из хранилища один раз, при запуске приложения).
export async function cleanStart(app, sim) {
  const dirty = await evalInFrame(app, sim, 'app', 'my.getStorageInfoSync().keys.length');
  if (!dirty) return;
  await resetStorage(app, sim);
  await reloadApp(app, sim);
}

// Сообщения консоли экрана и логики (ошибки, предупреждения, необработанные исключения).
export function watchConsole(sim) {
  const out = [];
  sim.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') out.push({ at: Date.now(), type: m.type(), text: m.text().slice(0, 500), source: (m.location().url || '').slice(-80) }); });
  sim.on('pageerror', (e) => out.push({ at: Date.now(), type: 'pageerror', text: String(e.message).slice(0, 500) }));
  return out;
}
