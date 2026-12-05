// Видео обзора платформы для презентации: путь заявки от партнёра до решения банка и экраны для слайдов.
// Нужны API (лучше с PREFLIGHT_RUN_SECONDS=14) и web v1 на :5173. Запуск из platform/:
//   node scripts/record-demo.mjs [папка для видео]
// Пишет webm в папку (по умолчанию docs/video/raw); в mp4 перегоняет ffmpeg, см. docs/video/README.md.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = process.env.API_URL || 'http://localhost:8787/api';
const OUT = process.argv[2] || 'docs/video/raw';
const W = 1600;
const H = 900;
mkdirSync(OUT, { recursive: true });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Курсор и подписи сцен: в записи Playwright нет системного курсора — рисуем свой.
const overlay = () => {
  const ready = () => {
    if (document.getElementById('pf-rec-cursor')) return;
    const style = document.createElement('style');
    style.textContent = `
      #pf-rec-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        background:rgba(0,0,0,.18);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none;transition:transform .12s}
      #pf-rec-cursor.down{transform:scale(.7);background:rgba(0,168,110,.55)}
      #pf-rec-caption{position:fixed;z-index:2147483646;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;
        padding:12px 22px;border-radius:14px;background:rgba(20,22,28,.86);color:#fff;font:600 20px/1.35 system-ui,sans-serif;
        pointer-events:none;opacity:0;transition:opacity .3s}
      #pf-rec-caption.on{opacity:1}`;
    document.head.appendChild(style);
    const c = document.createElement('div');
    c.id = 'pf-rec-cursor';
    document.body.appendChild(c);
    const cap = document.createElement('div');
    cap.id = 'pf-rec-caption';
    document.body.appendChild(cap);
    document.addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', () => c.classList.add('down'), true);
    document.addEventListener('mouseup', () => c.classList.remove('down'), true);
    window.__pfCaption = (t) => { cap.textContent = t; cap.classList.toggle('on', !!t); };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
await ctx.addInitScript(overlay);
const page = await ctx.newPage();

const caption = async (text, hold = 0) => {
  await page.evaluate((t) => window.__pfCaption && window.__pfCaption(t), text).catch(() => {});
  if (hold) await pause(hold);
};
const tid = (id) => page.locator(`[data-pw="${id}"]`).first();
const field = (scope, id) =>
  scope.locator(`textarea[data-pw="${id}"], input[data-pw="${id}"], [data-pw="${id}"] textarea, [data-pw="${id}"] input`).first();

/** Плавно ведёт курсор к элементу и кликает. */
async function click(loc, wait = 600) {
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
    await pause(180);
  }
  await loc.click();
  await pause(wait);
}

/** Плавная прокрутка страницы. */
async function scroll(dy, steps = 10, each = 70) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await pause(each);
  }
}

async function typeSlow(loc, text) {
  await loc.click();
  await loc.pressSequentially(text, { delay: 18 });
}

// ───────── 0. Сброс демо ─────────
await fetch(`${API}/demo/reset`, { method: 'POST' });
await page.goto(`${BASE}/partner`);
await page.evaluate(() => window.localStorage.clear());
await page.goto(`${BASE}/partner`);
await page.mouse.move(W / 2, H / 2);
await tid('partner-submissions').waitFor();
await caption('BCC Preflight — проверка мини-приложений партнёров перед публикацией в суперапп', 3500);

// ───────── 1. Партнёр подаёт заявку ─────────
await caption('Партнёр подаёт мини-приложение: мастер из пяти шагов');
await click(tid('new-submission'));
await page.waitForURL(/\/partner\/new/);
await pause(800);
await click(tid('wizard-fill-demo'), 900);
await click(tid('wizard-next'), 900);
await caption('Подтверждение владения доменом H5');
await click(tid('ownership-get-token'), 1200);
await click(tid('ownership-verify'), 1500);
await click(tid('wizard-next'), 900);
await caption('Профили устройств, тестовые клиенты и сценарии');
await click(tid('wizard-next'), 900);
await click(tid('wizard-next'), 900);
await caption('Проверка заявки и отправка');
await scroll(400, 8);
await click(page.getByText('Согласен с правилами размещения мини-приложений в супераппе BCC'), 500);
await click(tid('wizard-submit'), 800);
await page.waitForURL(/\/partner\/submissions\/SUB-\d+/);
const subId = page.url().match(/SUB-\d+/)[0];

// ───────── 2. Живой прогон ─────────
await caption('Автопроверка в реальном времени: безопасность (SecGate) и QA на iOS и Android');
await tid('run-live-view').waitFor();
await page.locator('[data-pw="partner-submission"][data-status="in_review"]').waitFor({ timeout: 120_000 });
await pause(1200);
await caption('Вердикт платформы: критичные находки блокируют публикацию', 3500);

// ───────── 3. Консоль проверяющего ─────────
await page.goto(`${BASE}/reviewer`);
await caption('Консоль проверяющего банка: заявки слева, вердикт и статусы в центре');
await pause(2500);
await click(tid(`rail-${subId}`), 1500);
await tid('reviewer-workspace').waitFor();
await caption('Путь заявки, вердикт и статус ИБ и QA — каждая клетка одна проверка', 3500);
await scroll(500, 12, 90);
await pause(1500);

// ───────── 4. Находки и доказательства ─────────
await caption('Безопасность: находки SecGate с правилом, файлом и строкой, как исправить');
await click(page.locator('#rv-tabs').getByText('Безопасность (ИБ)'), 1200);
await scroll(600, 12, 90);
await pause(2000);
await caption('Доказательства: скриншоты, видео, код');
await click(page.locator('#rv-tabs').getByText('Доказательства'), 1500);
await scroll(500, 10, 90);
await pause(2000);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
await pause(1200);

// ───────── 5. Решение ─────────
await caption('Одобрение заблокировано, пока есть критичные находки');
const approve = tid('decision-approve');
const abox = await approve.boundingBox();
if (abox) await page.mouse.move(abox.x + abox.width / 2, abox.y + abox.height / 2, { steps: 20 });
await pause(2200);
await caption('Проверяющий возвращает на доработку: партнёр получит отчёт без внутренних заметок');
await click(tid('decision-changes'), 900);
const modal = tid('changes-modal');
await typeSlow(field(modal, 'decision-comment'), 'Уберите ключ API из бандла и задекларируйте домены аналитики, затем подайте новую версию.');
await pause(600);
await typeSlow(field(modal, 'decision-internal-note'), 'Проверить партнёра повторно через ИБ.');
await pause(1500);
await click(tid('changes-submit'), 1800);
await pause(1500);

// ───────── 6. Отчёт партнёру ─────────
await page.goto(`${BASE}/partner/submissions/${subId}`);
await caption('Партнёр видит, что исправить обязательно, а что можно позже');
await pause(2000);
await scroll(700, 14, 90);
await pause(2000);

// ───────── 7. QA Диаса ─────────
await page.goto(`${BASE}/reviewer/submissions/SUB-1008?tab=qa`);
await tid('reviewer-workspace').waitFor();
await caption('QA: агент проходит сценарии в симуляторе BCCGalaxy на iOS и Android');
await pause(1500);
await scroll(700, 14, 90);
await pause(1500);
await click(page.locator('#rv-tabs').getByText('Доказательства'), 1500);
await scroll(500, 10, 90);
await pause(2500);

// ───────── 8. Экраны для презентации ─────────
await caption('');
for (const [url, wait] of [
  ['/reviewer/submissions/SUB-1001/showcase', 4500],
  ['/reviewer/submissions/SUB-1001/slide/security', 4500],
  ['/reviewer/submissions/SUB-1008/slide/qa', 4500],
]) {
  await page.goto(BASE + url);
  await pause(wait);
}

await caption('BCC Preflight: SecGate + QA + решение банка', 3000);
const video = page.video();
await ctx.close();
await browser.close();
console.log('Видео:', await video.path());
