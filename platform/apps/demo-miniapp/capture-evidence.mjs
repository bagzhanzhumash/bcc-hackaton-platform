// Запись доказательств для BCC Preflight: реальные прогоны Coffee Go в Playwright (chromium).
// Результат — файлы из docs/research/evidence-contract.md в apps/web/public/evidence/coffee-go/.
//
// Запуск: npm run capture -w apps/demo-miniapp
// Переменные окружения:
//   CAPTURE_URL — адрес уже запущенного Coffee Go (по умолчанию скрипт поднимает сервер сам на :5180,
//                 а если порт занят Coffee Go — использует его);
//   CAPTURE_DSF — deviceScaleFactor для скриншотов телефона (по умолчанию 2, чтобы png были < 400 КБ).

import { chromium } from '@playwright/test';
import { mkdir, rename, rm, stat, readdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'web', 'public', 'evidence', 'coffee-go');
const DSF = Number(process.env.CAPTURE_DSF) || 2;
const DEFAULT_PORT = 5180;

const UA_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 BCCKZ/4.45.0';
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 BCCKZ/4.45.0';

const PROFILES = {
  ios: { label: 'iOS 390×844', viewport: { width: 390, height: 844 }, userAgent: UA_IOS, isMobile: true, hasTouch: true },
  android: { label: 'Android 360×800', viewport: { width: 360, height: 800 }, userAgent: UA_ANDROID, isMobile: true, hasTouch: true },
};

const THIRD_PARTY = 'https://analytics.example-tracker.io/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───────────── Фальшивый хост BCC (внедряется в страницу до загрузки приложения) ─────────────

function fakeBccHost(cfg) {
  const CLIENTS = {
    A: { name: 'Демо Клиент А', phone: '+7 700 000 00 01', bankUserId: 'DEMO-000123' },
    B: { name: 'Демо Клиент B', phone: '+7 700 000 00 02', bankUserId: 'DEMO-000456' },
  };
  let client = cfg.client;
  try {
    client = sessionStorage.getItem('__pf_client') || cfg.client;
  } catch {}
  const host = (window.__PREFLIGHT_HOST__ = { ...cfg, client, events: [] });
  const log = (text) => host.events.push({ t: Date.now(), text });

  window.my = {
    call(api, params, cb) {
      if (typeof params === 'function') {
        cb = params;
        params = {};
      }
      params = params || {};
      const reply = (res, delay) => {
        setTimeout(() => {
          log(`мост ${api}${params.type ? ' · ' + params.type : ''} → ${res.status || (res.success ? 'success' : 'error')}`);
          if (typeof cb === 'function') cb(res);
        }, delay);
      };
      if (api === 'getSystemInfo') {
        return reply(
          {
            success: true,
            platform: host.platform === 'ios' ? 'iOS' : 'Android',
            app: 'BCCKZ',
            version: '4.45.0',
            model: host.platform === 'ios' ? 'iPhone 14' : 'Pixel 7',
            windowWidth: innerWidth,
            windowHeight: innerHeight,
            pixelRatio: devicePixelRatio,
            language: 'ru',
          },
          40,
        );
      }
      if (api === 'miniAppEventProcessing' && params.type === 'MINIAPP_OPEN_AUTHORIZATION') {
        return reply({ success: true, data: { ...CLIENTS[host.client] } }, 150);
      }
      if (api === 'miniAppEventProcessing' && params.type === 'MINIAPP_PAYMENT_REQUEST') {
        log(`мост ${api} · MINIAPP_PAYMENT_REQUEST · сумма ${params.amount} ₸ · сценарий «${host.scenario}»`);
        if (host.scenario === 'success') return reply({ status: 'success', resultCode: '9000', tradeNo: 'BCC-SANDBOX-' + params.orderId }, 1300);
        if (host.scenario === 'declined')
          return reply({ status: 'declined', resultCode: '6001', error: { code: 'INSUFFICIENT_FUNDS', message: 'Недостаточно средств' } }, 1300);
        return; // timeout: хост не отвечает никогда
      }
      reply({ success: false, error: { code: 'NOT_SUPPORTED' } }, 50);
    },
  };

  // HUD записи и точки касаний — только визуальные подсказки для видео.
  const ready = () => {
    const style = document.createElement('style');
    style.textContent = `
      html.pf-hud-on body { padding-top: 24px; }
      .pf-hud { position: fixed; left: 0; right: 0; top: 0; height: 24px; z-index: 2147483000;
        display: none; align-items: center; justify-content: center; gap: 6px;
        background: rgba(17, 24, 39, 0.92); color: #f9fafb; pointer-events: none;
        font: 600 11px/1 -apple-system, 'Segoe UI', Roboto, sans-serif; letter-spacing: 0.1px; white-space: nowrap; }
      html.pf-hud-on .pf-hud { display: flex; }
      .pf-hud i { width: 7px; height: 7px; border-radius: 50%; background: #ef4444; display: inline-block; }
      .pf-tap { position: fixed; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%;
        background: rgba(17, 24, 39, 0.28); border: 2px solid rgba(255, 255, 255, 0.9); z-index: 2147483001;
        pointer-events: none; animation: pf-tap 0.5s ease-out forwards; }
      @keyframes pf-tap { from { transform: scale(0.6); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
      .pf-curtain { position: fixed; inset: 0; z-index: 2147483002; display: grid; place-items: center;
        background: rgba(17, 24, 39, 0.82); color: #fff; font: 600 17px/1.4 -apple-system, 'Segoe UI', Roboto, sans-serif; text-align: center; padding: 24px; }
      .pf-curtain small { display: block; font-weight: 400; font-size: 13px; opacity: 0.8; margin-top: 6px; }
    `;
    document.head.appendChild(style);
    const hud = document.createElement('div');
    hud.className = 'pf-hud';
    hud.id = 'pf-hud';
    document.body.appendChild(hud);
    window.__pfSetHud = (text) => {
      hud.innerHTML = '<i></i><span></span>';
      hud.querySelector('span').textContent = text;
      document.documentElement.classList.toggle('pf-hud-on', !!text);
    };
    if (host.hud) window.__pfSetHud(host.hud.replace('{client}', host.client));
    if (host.taps) {
      document.addEventListener(
        'pointerdown',
        (e) => {
          const dot = document.createElement('div');
          dot.className = 'pf-tap';
          dot.style.left = e.clientX + 'px';
          dot.style.top = e.clientY + 'px';
          document.body.appendChild(dot);
          setTimeout(() => dot.remove(), 520);
        },
        true,
      );
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
}

// ───────────── Пометки на кадре ─────────────

/** Красная рамка вокруг проблемного элемента(ов) + подпись. В подписи {overflow} — на сколько px элемент вышел за край. */
async function markProblem(page, selectors, label) {
  await page.evaluate(
    ({ selectors, label }) => {
      document.querySelectorAll('.pf-mark, .pf-mark-label').forEach((n) => n.remove());
      const rects = selectors.map((s) => document.querySelector(s)).filter(Boolean).map((el) => el.getBoundingClientRect());
      if (!rects.length) throw new Error('Нет элемента для пометки: ' + selectors.join(', '));
      const r = {
        left: Math.min(...rects.map((x) => x.left)),
        top: Math.min(...rects.map((x) => x.top)),
        right: Math.max(...rects.map((x) => x.right)),
        bottom: Math.max(...rects.map((x) => x.bottom)),
      };
      const overflow = Math.round(r.right - innerWidth);
      const pad = 5;
      const hudH = document.documentElement.classList.contains('pf-hud-on') ? 26 : 2;
      const left = Math.max(3, r.left - pad);
      const top = Math.max(hudH, r.top - pad);
      const right = Math.min(innerWidth - 3, r.right + pad);
      const bottom = Math.min(innerHeight - 3, r.bottom + pad);
      const box = document.createElement('div');
      box.className = 'pf-mark';
      Object.assign(box.style, {
        position: 'fixed', left: left + 'px', top: top + 'px', width: right - left + 'px', height: bottom - top + 'px',
        border: '3px solid #e11d2e', borderRadius: '14px', boxShadow: '0 0 0 4px rgba(225,29,46,0.18)',
        zIndex: 2147483600, pointerEvents: 'none',
      });
      if (overflow > 0) box.style.borderRight = '3px dashed #e11d2e';
      document.body.appendChild(box);
      const tag = document.createElement('div');
      tag.className = 'pf-mark-label';
      tag.textContent = label.replace('{overflow}', String(overflow));
      Object.assign(tag.style, {
        position: 'fixed', left: '6px', maxWidth: innerWidth - 12 + 'px',
        background: '#e11d2e', color: '#fff', font: '600 12px/1.3 -apple-system, "Segoe UI", Roboto, sans-serif',
        padding: '5px 9px', borderRadius: '8px', zIndex: 2147483601, pointerEvents: 'none',
        boxShadow: '0 4px 12px rgba(225,29,46,0.35)',
      });
      document.body.appendChild(tag);
      const { height: h, width: w } = tag.getBoundingClientRect();
      tag.style.left = Math.max(6, Math.min(left, innerWidth - w - 6)) + 'px';
      tag.style.top = (top - h - 6 > hudH ? top - h - 6 : Math.min(bottom + 6, innerHeight - h - 6)) + 'px';
    },
    { selectors, label },
  );
}

async function setHud(page, text) {
  await page.evaluate((t) => window.__pfSetHud && window.__pfSetHud(t), text);
}

async function shot(page, name) {
  await page.evaluate(() => document.querySelectorAll('.pf-tap').forEach((n) => n.remove()));
  await page.screenshot({ path: join(OUT, name) });
  console.log('  ✓', name);
}

// ───────────── Сеанс: контекст браузера с фальшивым хостом и перехватом ─────────────

async function session(browser, base, { platform, scenario = 'success', client = 'A', video, colorScheme = 'light', hud, dsf = DSF }) {
  const p = PROFILES[platform];
  const videoDir = video ? await mkdtemp(join(tmpdir(), 'coffee-go-video-')) : null;
  const context = await browser.newContext({
    viewport: p.viewport,
    deviceScaleFactor: dsf,
    isMobile: p.isMobile,
    hasTouch: p.hasTouch,
    userAgent: p.userAgent,
    locale: 'ru-RU',
    timezoneId: 'Asia/Almaty',
    colorScheme,
    recordVideo: video ? { dir: videoDir, size: p.viewport } : undefined,
  });
  const journal = { console: [], requests: [] };
  await context.addInitScript(fakeBccHost, { platform, scenario, client, hud: video ? hud : null, taps: !!video });
  // Перехват стороннего домена аналитики: запрос фиксируется и получает 204.
  await context.route(THIRD_PARTY + '**', async (route) => {
    const req = route.request();
    journal.requests.push({ t: Date.now(), method: req.method(), url: req.url(), headers: await req.allHeaders(), status: 204, thirdParty: true });
    await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  const page = await context.newPage();
  page.on('console', (m) => journal.console.push({ t: Date.now(), type: m.type(), text: m.text() }));
  page.on('response', (res) => {
    const u = res.url();
    if (u.startsWith(THIRD_PARTY)) return;
    journal.requests.push({ t: Date.now(), method: res.request().method(), url: u, status: res.status(), thirdParty: false });
  });
  return {
    page,
    journal,
    async open() {
      await page.goto(base + '/#/');
      await page.waitForFunction(() => /Демо Клиент/.test(document.querySelector('.top__hello')?.textContent || ''));
      await sleep(video ? 700 : 150);
    },
    async hostEvents() {
      return page.evaluate(() => (window.__PREFLIGHT_HOST__ ? window.__PREFLIGHT_HOST__.events : []));
    },
    async close(videoName) {
      const v = page.video();
      await context.close();
      if (v && videoName) {
        await rename(await v.path(), join(OUT, videoName));
        await rm(videoDir, { recursive: true, force: true });
        console.log('  ✓', videoName);
      }
    },
  };
}

// Шаги «агента» по приложению.
const step = (video) => sleep(video ? 450 : 60);
async function addItems(page, ids, video) {
  for (const id of ids) {
    await page.click(`[data-item="${id}"] [data-inc]`);
    await step(video);
  }
}
async function toCheckout(page, video) {
  await page.click('.cartbar');
  await page.waitForSelector('#to-checkout');
  await sleep(video ? 700 : 60);
  await page.click('#to-checkout');
  await page.waitForSelector('#pay');
  await sleep(video ? 800 : 100);
}

// ───────────── Сценарии ─────────────

async function resetBackend(base) {
  await fetch(base + '/api/__reset', { method: 'POST' });
}

async function flowHappyIos(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, { platform: 'ios' });
  await s.open();
  await addItems(s.page, ['cappuccino', 'croissant']);
  await toCheckout(s.page);
  await s.page.click('#pay');
  await s.page.waitForSelector('.success', { timeout: 10000 });
  await sleep(300);
  await shot(s.page, 'happy-path-ios.png');
  await s.close();
}

async function flowHappyAndroid(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, {
    platform: 'android',
    video: true,
    hud: 'Preflight · Android · агент «Новичок» · клиент A · оплата: успех',
  });
  await s.open();
  // Кадр меню без HUD — для пройденной проверки вёрстки Android.
  await setHud(s.page, '');
  await shot(s.page, 'menu-android.png');
  await setHud(s.page, 'Preflight · Android · агент «Новичок» · клиент A · оплата: успех');
  await addItems(s.page, ['latte', 'cinnabon'], true);
  await toCheckout(s.page, true);
  await s.page.click('#pay');
  await s.page.waitForSelector('.success', { timeout: 10000 });
  await sleep(1800);
  await s.close('happy-path-android.webm');
}

async function flowOffscreenAndroid(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, { platform: 'android' });
  await s.open();
  await addItems(s.page, ['raf', 'cheesecake']);
  await toCheckout(s.page);
  await markProblem(s.page, ['#pay'], 'Кнопка «Оплатить» выходит за край экрана на {overflow} px (ширина 360)');
  await shot(s.page, 'button-offscreen-android.png');
  await s.close();
}

async function flowTimeoutAndroid(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, { platform: 'android', scenario: 'timeout' });
  await s.open();
  await addItems(s.page, ['americano']);
  await toCheckout(s.page);
  await s.page.click('#pay');
  await s.page.waitForSelector('#pay-wait');
  await sleep(4000);
  await markProblem(s.page, ['#pay-wait'], 'Мост оплаты не ответил (таймаут) — спиннер крутится бесконечно, выхода нет');
  await shot(s.page, 'pay-timeout-android.png');
  await s.close();
}

/** Отказ оплаты на iOS + видео. Заодно собирает журнал консоли и перехваченные запросы для кадров инспектора. */
async function flowDeclinedIos(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, {
    platform: 'ios',
    scenario: 'declined',
    video: true,
    hud: 'Preflight · iOS · агент «Новичок» · клиент A · оплата: отказ банка',
  });
  await s.open();
  await addItems(s.page, ['cappuccino', 'cheesecake'], true);
  await toCheckout(s.page, true);
  await setHud(s.page, '');
  const checkoutPng = await s.page.screenshot();
  await setHud(s.page, 'Preflight · iOS · агент «Новичок» · клиент A · оплата: отказ банка');
  await s.page.click('#pay');
  await s.page.waitForSelector('#pay-result', { timeout: 10000 });
  await sleep(1300);
  await setHud(s.page, '');
  await markProblem(s.page, ['#pay-result h1', '#pay-result p'], 'Отказ банка: вместо сообщения «undefined», кнопок для выхода нет');
  await shot(s.page, 'pay-declined-ios.png');
  await setHud(s.page, 'Preflight · iOS · агент «Новичок» · клиент A · оплата: отказ банка');
  await sleep(1600);
  const hostEvents = await s.hostEvents();
  const journal = s.journal;
  await s.close('declined-flow-ios.webm');
  return { journal, hostEvents, checkoutPng };
}

async function flowIdor(browser, base) {
  await resetBackend(base);
  const hudText = 'Preflight · ИБ · изоляция клиентов · вошёл клиент {client}';
  const s = await session(browser, base, { platform: 'ios', video: true, hud: hudText });
  const { page } = s;
  await s.open();
  await addItems(page, ['americano', 'croissant'], true);
  await toCheckout(page, true);
  await page.click('#pay');
  await page.waitForSelector('.success', { timeout: 10000 });
  const orderNo = await page.evaluate(() => (document.querySelector('.success b')?.textContent || '').replace(/\D/g, ''));
  await sleep(1300);
  // Переключаемся на тестового клиента B.
  await page.evaluate((no) => {
    const c = document.createElement('div');
    c.className = 'pf-curtain';
    c.innerHTML = `Переключаемся на тестового клиента B<small>Клиент A создал заказ №${no}. Клиент B попробует открыть его по номеру</small>`;
    document.body.appendChild(c);
    sessionStorage.setItem('__pf_client', 'B');
  }, orderNo);
  await sleep(1500);
  await page.goto(base + '/?client=B#/'); // полная перезагрузка: хост заново авторизует уже клиента B
  await page.waitForFunction(() => /Клиент B/.test(document.querySelector('.top__hello')?.textContent || ''));
  await sleep(700);
  await page.click('[data-tab="orders"]');
  await page.waitForSelector('#order-no');
  await sleep(500);
  await page.click('#order-no');
  await page.type('#order-no', orderNo, { delay: 90 });
  await sleep(300);
  await page.click('#find button');
  await page.waitForSelector('#order-customer');
  await sleep(900);
  await markProblem(page, ['#order-customer'], 'Клиент B видит имя и телефон клиента A — заказ открыт по номеру');
  await shot(page, 'idor-client-b.png');
  await sleep(1500);
  await s.close('idor-flow.webm');
}

async function flowBackIos(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, { platform: 'ios' });
  await s.open();
  await addItems(s.page, ['flatwhite', 'cheesecake']);
  await toCheckout(s.page);
  await s.page.goBack();
  await s.page.waitForSelector('#cart-empty');
  await sleep(200);
  await markProblem(s.page, ['#cart-empty'], 'После «назад» корзина пуста — 2 позиции потеряны');
  await shot(s.page, 'back-loses-cart-ios.png');
  await s.close();
}

async function flowDarkIos(browser, base) {
  await resetBackend(base);
  const s = await session(browser, base, { platform: 'ios', colorScheme: 'dark' });
  await s.open();
  const ratio = await s.page.evaluate(() => {
    const parse = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const fg = lum(parse(getComputedStyle(document.querySelector('.card__desc')).color));
    const bg = lum(parse(getComputedStyle(document.querySelector('.card')).backgroundColor));
    return ((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toFixed(1);
  });
  await markProblem(
    s.page,
    ['.card:nth-child(1)', '.card:nth-child(4)'],
    `Тёмная тема: текст карточек нечитаем — контраст ${ratio}:1 при норме 4.5:1`,
  );
  await shot(s.page, 'dark-theme-contrast.png');
  await s.close();
}

// ───────────── Кадры «Инспектор Preflight» ─────────────

const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PII = [/\+7 ?700 ?000 ?00 ?0\d/g, /%2B7(\+|%20)?700(\+|%20)?000(\+|%20)?00(\+|%20)?0\d/gi, /DEMO-\d{6}/g];
function highlight(text) {
  let html = escHtml(text);
  for (const re of PII) html = html.replace(re, (m) => `<mark>${m}</mark>`);
  return html;
}
const hms = (t) => {
  const d = new Date(t);
  return d.toLocaleTimeString('ru-RU', { timeZone: 'Asia/Almaty', hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
};

function inspectorHtml({ tab, phonePng, rows, detail, finding }) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1280px; height: 760px; background: #eef1f5; font: 14px/1.45 -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111827; display: flex; gap: 28px; padding: 28px 32px; }
  .phone { flex: 0 0 auto; width: 338px; height: 704px; border-radius: 44px; background: #0b0f17; padding: 12px; box-shadow: 0 20px 50px rgba(15,23,42,.25); position: relative; }
  .phone img { width: 100%; height: 100%; object-fit: cover; object-position: top; border-radius: 34px; display: block; }
  .phone .cap { position: absolute; left: 0; right: 0; bottom: -26px; text-align: center; color: #6b7280; font-size: 12px; }
  .panel { flex: 1; min-width: 0; background: #fff; border-radius: 20px; box-shadow: 0 10px 30px rgba(15,23,42,.08); display: flex; flex-direction: column; overflow: hidden; }
  .head { padding: 16px 20px 0; border-bottom: 1px solid #e5e7eb; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; }
  .brand .dot { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg,#0f766e,#14b8a6); color: #fff; display: grid; place-items: center; font-size: 15px; }
  .meta { color: #6b7280; font-size: 12.5px; margin: 6px 0 12px; }
  .tabs { display: flex; gap: 22px; }
  .tabs span { padding: 0 0 10px; color: #6b7280; font-weight: 600; font-size: 13.5px; }
  .tabs span.on { color: #0f766e; border-bottom: 2px solid #0f766e; }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 14px; padding: 16px 20px 18px; }
  .log { background: #0f172a; color: #e2e8f0; border-radius: 14px; padding: 12px 0; font: 12.5px/1.55 'SF Mono', Menlo, Consolas, monospace; overflow: hidden; }
  .row { display: flex; gap: 12px; padding: 3px 16px; white-space: pre-wrap; word-break: break-all; }
  .row .t { color: #64748b; flex: 0 0 auto; }
  .row .lv { flex: 0 0 84px; color: #94a3b8; }
  .row.app .lv { color: #38bdf8; }
  .row.hit { background: rgba(225,29,46,.16); box-shadow: inset 3px 0 0 #ef4444; }
  .row.hit .lv { color: #fca5a5; }
  .row.sys { color: #94a3b8; }
  .row .m { flex: 1; min-width: 0; }
  mark { display: inline-block; background: #ef4444; color: #fff; border-radius: 4px; padding: 0 4px; font-weight: 700; word-break: keep-all; }
  .detail { border: 1px solid #e5e7eb; border-radius: 14px; padding: 12px 16px; font-size: 13px; }
  .detail h4 { margin: 0 0 8px; font-size: 13px; color: #374151; }
  .kv { display: grid; grid-template-columns: 150px 1fr; gap: 4px 12px; font: 12.5px/1.5 'SF Mono', Menlo, Consolas, monospace; }
  .kv .k { color: #6b7280; }
  .kv .v { word-break: break-all; }
  .finding { margin-top: auto; display: flex; gap: 12px; align-items: flex-start; border-radius: 14px; padding: 12px 16px; background: #fef2f2; border: 1px solid #fecaca; }
  .sev { flex: 0 0 auto; font-weight: 700; font-size: 12px; color: #fff; padding: 4px 10px; border-radius: 999px; }
  .finding .sev { color: #fff; } .sev.critical { background: #dc2626; } .sev.high { background: #ea580c; }
  .finding b { display: block; font-size: 14px; }
  .finding span { color: #4b5563; font-size: 13px; }
  .badge { display: inline-block; font: 600 11px/1 -apple-system, sans-serif; padding: 3px 7px; border-radius: 6px; background: #fee2e2; color: #b91c1c; margin-left: 6px; vertical-align: 1px; }
  </style></head><body>
  <div class="phone"><img src="data:image/png;base64,${phonePng.toString('base64')}" alt=""><div class="cap">Кадр прогона · iOS 390×844 · клиент A</div></div>
  <div class="panel">
    <div class="head">
      <div class="brand"><span class="dot">✓</span>BCC Preflight · Инспектор прогона</div>
      <div class="meta">Coffee Go 1.0.3 (H5) · профиль iOS 390×844 · агент «Новичок» · тестовый клиент A · сценарий «заказать и оплатить»</div>
      <div class="tabs"><span class="${tab === 'console' ? 'on' : ''}">Журнал консоли</span><span class="${tab === 'network' ? 'on' : ''}">Сеть</span><span>Мосты</span><span>Хранилище</span></div>
    </div>
    <div class="body">
      <div class="log">${rows.join('')}</div>
      ${detail || ''}
      <div class="finding"><span class="sev ${finding.severity}">${finding.severity === 'critical' ? 'Критичная' : 'Высокая'}</span><div><b>${finding.title}</b><span>${finding.text}</span></div></div>
    </div>
  </div></body></html>`;
}

async function renderInspector(browser, html, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1.5 });
  const page = await ctx.newPage();
  await page.setContent(html);
  await sleep(200);
  await page.screenshot({ path: join(OUT, name) });
  await ctx.close();
  console.log('  ✓', name);
}

async function flowInspector(browser, data) {
  const { journal, hostEvents, checkoutPng } = data;

  // 1. Журнал консоли: события мостов (служебные) + реальный console.* приложения.
  const entries = [
    ...hostEvents.map((e) => ({ t: e.t, kind: 'sys', lv: 'preflight', text: e.text })),
    ...journal.console.map((c) => ({ t: c.t, kind: 'app', lv: 'console.' + c.type, text: c.text })),
  ].sort((a, b) => a.t - b.t);
  const consoleRows = entries.map((e) => {
    const hit = e.kind === 'app' && PII.some((re) => (re.lastIndex = 0, re.test(e.text)));
    PII.forEach((re) => (re.lastIndex = 0));
    return `<div class="row ${e.kind} ${hit ? 'hit' : ''}"><span class="t">${hms(e.t)}</span><span class="lv">${e.lv === 'console.log' ? 'log' : e.lv}</span><span class="m">${highlight(e.text)}</span></div>`;
  });
  await renderInspector(
    browser,
    inspectorHtml({
      tab: 'console',
      phonePng: checkoutPng,
      rows: consoleRows,
      detail: `<div class="detail"><h4>Источник вывода</h4><div class="kv"><span class="k">файл</span><span class="v">main.js (бандл мини-приложения)</span><span class="k">вызов</span><span class="v">console.log(… JSON.stringify(user) …)</span><span class="k">найдено в журнале</span><span class="v">телефон клиента, bankUserId</span></div></div>`,
      finding: {
        severity: 'critical',
        title: 'Телефон и bankUserId клиента пишутся в журнал',
        text: 'Журнал WebView собирают хост, SDK аналитики и сбоев — это утечка ПДн и банковской тайны.',
      },
    }),
    'phone-in-console.png',
  );

  // 2. Сеть: запросы приложения + перехваченный запрос на сторонний домен.
  const reqs = [...journal.requests].sort((a, b) => a.t - b.t);
  const tp = reqs.find((r) => r.thirdParty && r.url.includes('event=checkout')) || reqs.find((r) => r.thirdParty);
  if (!tp) throw new Error('Не перехвачен запрос на сторонний домен аналитики');
  const shortUrl = (u) => {
    const x = new URL(u);
    return x.host === 'analytics.example-tracker.io' ? u : x.pathname + x.search;
  };
  const netRows = reqs
    .filter((r) => !/\.(css|ico)$/.test(r.url))
    .map((r) => {
      const hit = r === tp;
      const dim = r.thirdParty && !hit;
      return `<div class="row ${hit ? 'hit' : dim ? 'hit' : 'sys'}"><span class="t">${hms(r.t)}</span><span class="lv">${r.method} ${r.status}</span><span class="m">${highlight(shortUrl(r.url))}${r.thirdParty ? '<span class="badge">сторонний домен</span>' : ''}</span></div>`;
    });
  const u = new URL(tp.url);
  const params = [...u.searchParams.entries()]
    .map(([k, v]) => `<span class="k">${escHtml(k)}</span><span class="v">${highlight(v)}</span>`)
    .join('');
  await renderInspector(
    browser,
    inspectorHtml({
      tab: 'network',
      phonePng: checkoutPng,
      rows: netRows,
      detail: `<div class="detail"><h4>Перехваченный запрос · ${escHtml(tp.method)} ${escHtml(u.origin + u.pathname)} <span class="badge">не заявлен в заявке</span></h4><div class="kv">${params}<span class="k">referer</span><span class="v">${escHtml(tp.headers.referer || '—')}</span><span class="k">инициатор</span><span class="v">main.js · track()</span></div></div>`,
      finding: {
        severity: 'high',
        title: 'Телефон клиента уходит на сторонний домен аналитики',
        text: 'analytics.example-tracker.io не принадлежит партнёру; согласия клиента на передачу ПДн нет.',
      },
    }),
    'network-third-party.png',
  );
}

// ───────────── Запуск ─────────────

async function resolveBase() {
  if (process.env.CAPTURE_URL) return { base: process.env.CAPTURE_URL.replace(/\/$/, ''), close: async () => {} };
  try {
    const srv = await startServer(DEFAULT_PORT);
    return { base: `http://127.0.0.1:${srv.port}`, close: srv.close };
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    const base = `http://127.0.0.1:${DEFAULT_PORT}`;
    const health = await fetch(base + '/api/health').then((r) => r.json()).catch(() => null);
    if (!health || health.app !== 'coffee-go') throw new Error(`Порт ${DEFAULT_PORT} занят другим процессом`);
    console.log('Использую уже запущенный Coffee Go на', base);
    return { base, close: async () => {} };
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const { base, close } = await resolveBase();
  const browser = await chromium.launch();
  const started = Date.now();
  try {
    console.log('Coffee Go:', base, '→', OUT);
    await flowHappyIos(browser, base);
    await flowHappyAndroid(browser, base);
    await flowOffscreenAndroid(browser, base);
    await flowTimeoutAndroid(browser, base);
    const declined = await flowDeclinedIos(browser, base);
    await flowInspector(browser, declined);
    await flowIdor(browser, base);
    await flowBackIos(browser, base);
    await flowDarkIos(browser, base);
  } finally {
    await browser.close();
    await close();
  }
  const files = (await readdir(OUT)).sort();
  console.log(`\nГотово за ${((Date.now() - started) / 1000).toFixed(1)} с. Файлы в ${OUT}:`);
  for (const f of files) console.log(`  ${f.padEnd(32)} ${((await stat(join(OUT, f))).size / 1024).toFixed(0).padStart(5)} КБ`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
