// Собирает страницу-отчёт для QA: site/index.html и site/media/* (скриншоты шагов и записи симулятора по каждому багу).
//   node build.mjs
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';

const here = new URL('.', import.meta.url).pathname;
const root = new URL('../../..', import.meta.url).pathname;
const R = JSON.parse(readFileSync(here + '../report.json', 'utf8'));
const notes = JSON.parse(readFileSync(here + '../notes.json', 'utf8'));
const extra = JSON.parse(readFileSync(here + 'extra.json', 'utf8'));
const { scenarios } = JSON.parse(readFileSync(here + '../scenarios.json', 'utf8'));
rmSync(here + 'site', { recursive: true, force: true });
mkdirSync(here + 'site/media', { recursive: true });

// Подписи к скриншотам шагов упавших сценариев.
const LABEL = {
  'bill-05': { paid: 'После первой оплаты', 'after-second-tap': 'После второго нажатия «Оплатить»' },
  'pay-08': { 'big-amount': 'Поле после ввода двадцати девяток', 'after-pay': 'После нажатия «Оплатить»' },
  'consent-02': { 'after-refused-sign-in': 'После отказа от входа' },
  'cart-08': { sheet: 'Шторка товара «Капучино»' },
  'catalog-02': { 'sort-sheet': 'Шторка сортировки' },
  'cart-09': { 'after-apply-abc': 'После нажатия на стрелку в поле промокода' },
  'pay-05': { result: 'После отказа от входа' },
  'catalog-03': { 'after-tap-food': 'После нажатия на «Еда»' },
  'pay-09': { letters: 'После ввода 12abc3', pasted: 'После вставки «1 500,75 тг»', fraction: 'После ввода 1500.75', paid: 'После оплаты' },
  'cart-07': { paid: 'Окно «Заказ оплачен»', 'menu-after-back': 'Меню после «Назад»' },
  'ai-04': { pasted: 'Текст вставлен в поле', sent: 'Сообщение отправлено' }
};
const files = [];
const put = (src, name) => { copyFileSync(root + src, `${here}site/media/${name}`); files.push(`media/${name}`); return `media/${name}`; };

const bugs = R.bugs.map((b) => ({
  id: b.id, title: b.title, severity: b.severity, scenarios: b.scenarios, host: b.host, steps: b.steps,
  expected: b.expected, actual: b.actual, cause: b.cause, note: b.note, profiles: b.profiles, ...extra[b.id],
  evidence: b.evidence.map((e) => {
    const base = `${e.scenario}-${e.profile}`;
    const born = statSync(root + e.video).birthtimeMs;
    const sec = (p) => Math.max(0, Math.round((statSync(root + p).mtimeMs - born) / 1000));
    const shots = e.steps.map((p, i) => {
      const slug = p.split('/').pop().replace(/^\d+-/, '').replace('.png', '');
      return { src: put(p, `${base}-${i + 1}.png`), label: (LABEL[e.scenario] || {})[slug] || slug, sec: sec(p) };
    });
    const finalSec = sec(e.screenshot);
    if (!shots.length || finalSec - shots.at(-1).sec > 1) shots.push({ src: put(e.screenshot, `${base}-final.png`), label: 'Экран, на котором сценарий остановился', sec: finalSec });
    const dir = e.hostLog.replace('/host-log.json', '');
    const host = JSON.parse(readFileSync(root + e.hostLog, 'utf8'))
      .filter((c) => c.type || ['bccShare', 'bccOpenSettings', 'getLocation'].includes(c.name))
      .map((c) => `${(c.type || c.name).replace('MINIAPP_', '')}${c.params && c.params.payload && c.params.payload.purchaseSum !== undefined ? ` сумма=${c.params.payload.purchaseSum}` : ''} → ${typeof c.reply === 'string' ? c.reply : JSON.stringify(c.reply).replace(/"transactionId":"[^"]+"/, '"transactionId":"…"')}`);
    const runs = e.runs.length;
    return {
      scenario: e.scenario, profile: e.profile, runs, failed: e.runs.filter((r) => /failed|timedOut/.test(r)).length,
      video: put(e.video, `${base}.webm`), jump: Math.max(0, shots.at(-1).sec - 3), shots, host,
      console: e.consoleErrors.map((c) => c.replace(/http:\/\/127\.0\.0\.1:\d+\/\S*/g, '…')), folder: dir
    };
  })
}));

const verdictOf = (id) => (R.results.some((r) => r.id === id && r.verdict === 'fail') ? 'fail' : 'pass');
const passedIds = [...new Set(R.results.filter((r) => r.verdict === 'pass').map((r) => r.id))].filter((id) => verdictOf(id) === 'pass');
// Картина прогона: сценарии по разделам приложения, каждый — прошёл или упал (и какой баг).
const AREA = { nav: 'Навигация', pay: 'Оплата', bill: 'Счёт в ресторане', payconfirm: 'Подтверждение оплаты', cart: 'Меню и корзина', consent: 'Согласия', bridges: 'Мосты платформы', tools: 'Инструменты', ai: 'AI-помощник', catalog: 'Каталог партнёров', form: 'Заявка на кредит', loan: 'Кредитный калькулятор', booking: 'Бронь столика', nearby: 'Рядом со мной', states: 'Состояния экрана', theme: 'Тёмная тема' };
const bugOf = (id) => { const i = R.bugs.findIndex((b) => b.scenarios.includes(id)); return i < 0 ? null : i + 1; };
const areas = Object.entries(AREA).map(([key, name]) => ({
  name,
  cells: scenarios.filter((s) => s.id.replace(/-\d+$/, '') === key).map((s) => ({ id: s.id, title: s.title, priority: s.priority, profile: s.profile, bug: bugOf(s.id) }))
}));
const [headline, ...restVerdict] = R.verdict.split('\n\n');
const data = {
  areas,
  verdictRest: [headline.replace(/^\*\*.+?\*\*\s*/, ''), ...restVerdict].join('\n\n'),
  runId: R.runId,
  target: R.target.replace(/^mPaaS project \/Users\/[^/]+/, 'проект mPaaS ~'),
  profiles: R.profiles, verdict: R.verdict, counts: R.counts, bugs,
  observations: R.observations, notCovered: R.notCovered, environment: R.environment, testsIntro: notes.testsIntro,
  passed: passedIds.map((id) => {
    const rows = R.results.filter((r) => r.id === id);
    return { id, title: rows[0].title, priority: rows[0].priority, profiles: rows.length === 2 ? 'iOS и Android' : rows[0].profile === 'ios' ? 'iOS' : 'Android', test: rows[0].test.file, stable: rows.every((r) => r.test.stable) };
  }),
  gemma: R.gemma ? { model: R.gemma.model.split('/')[0], intro: notes.gemmaIntro, rows: R.gemma.results.map((g) => ({ id: g.id, verdict: g.verdict, playwright: verdictOf(g.id), reason: g.reason, toolCalls: g.toolCalls, seconds: g.seconds })) } : null
};
const html = readFileSync(here + 'template.html', 'utf8').replace('__DATA__', () => JSON.stringify(data).replace(/</g, '\\u003c'));
writeFileSync(here + 'site/index.html', html);
writeFileSync(here + 'site-files.json', JSON.stringify(['index.html', ...files]));
const size = (p) => statSync(p).size;
console.log(`index.html ${(size(here + 'site/index.html') / 1024).toFixed(0)} КБ; медиа: ${files.length} файлов, ${(readdirSync(here + 'site/media').reduce((s, f) => s + size(`${here}site/media/${f}`), 0) / 1048576).toFixed(1)} МБ`);
console.log('подписи без перевода:', bugs.flatMap((b) => b.evidence.flatMap((e) => e.shots.filter((s) => /^[a-z-]+$/.test(s.label)).map((s) => `${e.scenario}:${s.label}`))).join(', ') || 'нет');
console.log('пример улики:', JSON.stringify(bugs[0].evidence[0]).slice(0, 700));
console.log('home в данных:', /\/Users\//.test(JSON.stringify(data)));
