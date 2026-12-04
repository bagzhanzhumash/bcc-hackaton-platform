/**
 * Профили находок мок-провайдеров: что «найдёт» мок, зависит от приложения (детерминированно).
 *
 *  - «Coffee Go» 1.0.3/1.0.4 (первая подача) → полный набор багов из docs/research/checks-catalog.md §7.1
 *    (3 critical, 3 high, 3 medium + 2 low), доказательства — docs/research/evidence-contract.md.
 *  - Повторная подача после доработки или changelog со словом «исправ…» → большинство исправлено,
 *    остаются medium/low (вердикт «Можно публиковать с замечаниями»).
 *  - Сидовые приложения (Kino.kz, TaxiGo, Аптека Плюс, QuickLoan, Coffee Go Бизнес-ланч/Подписка) — свои профили.
 *  - Неизвестное приложение → умеренный набор, выбранный по хэшу имени и версии.
 *
 * Тексты находок (title/description/impact/recommendation/guidelineRef) берутся из каталога;
 * здесь — только то, что зависит от конкретного приложения: платформы, персона, доказательства, шаги, место в коде.
 */
import type { CodeLocation, Evidence, Platform, Severity, Submission } from '@preflight/shared';
import { getCatalogCheck } from '../../catalog/checks.js';
import { compareVersions, normalizeName, seededRandom } from '../../lib/util.js';

export interface FailSpec {
  checkId: string;
  /** Для проверок ×2: какие профили проваливаются (по умолчанию — все заявленные). */
  platforms?: Platform[];
  severity?: Severity;
  persona?: string;
  evidence?: Evidence[];
  reproSteps?: string[];
  codeLocation?: CodeLocation;
  description?: string;
  internalNote?: string;
}

export interface FindingProfile {
  key: string;
  fails: FailSpec[];
}

const EV = '/evidence/coffee-go';

// Демо-данные тестовых клиентов песочницы (не реальные ПДн).
// Совпадает с apps/demo-miniapp (фальшивый хост выдаёт клиента A с этими данными).
const DEMO_A = { name: 'Демо Клиент А', phone: '+7 700 000 00 01', bankUserId: 'DEMO-000123' };

// ───────────── Coffee Go: полный набор (каталог §7.1) ─────────────

const COFFEE_FULL: FailSpec[] = [
  {
    checkId: 'SEC-012',
    evidence: [
      { kind: 'screenshot', url: `${EV}/idor-client-b.png`, caption: 'Клиент B открыл заказ клиента A по номеру: видны имя и телефон A' },
      { kind: 'video', url: `${EV}/idor-flow.webm`, caption: 'Видео: клиент A создаёт заказ, клиент B открывает его по номеру' },
      {
        kind: 'network',
        caption: 'Запрос клиента B к заказу клиента A',
        content:
          'GET /api/orders/10482\nAuthorization: Bearer eyJhbGciOi…(токен клиента B, обрезан)\n\n← 200 OK\n' +
          `{"id":10482,"customer":"${DEMO_A.name}","phone":"${DEMO_A.phone}","items":["Латте 0,4","Круассан"],"total":2450}`,
      },
    ],
    codeLocation: {
      file: 'main.js',
      line: 398,
      snippet: "const order = await api('/orders/' + encodeURIComponent(id)); // сервер не проверяет владельца заказа",
    },
    reproSteps: [
      'Войти тестовым клиентом A и оформить заказ — запомнить номер (например, 10482).',
      'Выйти и войти тестовым клиентом B.',
      'Открыть экран заказа /orders/10482 или отправить GET /api/orders/10482 с токеном клиента B.',
      'Ожидается 403/404. Фактически — открывается заказ клиента A с именем и телефоном.',
    ],
    internalNote:
      'Номера заказов последовательные — перебор всей базы занимает минуты. Аналогичная уязвимость была у партнёра «Демо-доставка» в 2025 (демо-заметка). Блокер по АРРФР № 53 п. 151.',
  },
  {
    checkId: 'SEC-003',
    evidence: [
      { kind: 'screenshot', url: `${EV}/phone-in-console.png`, caption: 'Журнал консоли: телефон и bankUserId в открытом виде' },
      {
        kind: 'log',
        caption: 'Фрагмент журнала консоли во время оформления заказа',
        content:
          `[CoffeeGo] auth ok, user={"name":"${DEMO_A.name}","phone":"${DEMO_A.phone}","bankUserId":"${DEMO_A.bankUserId}"}\n` +
          `[CoffeeGo] create order {"phone":"${DEMO_A.phone}","bankUserId":"${DEMO_A.bankUserId}","total":2450}`,
      },
    ],
    codeLocation: {
      file: 'main.js',
      line: 324,
      snippet: "console.log('[CoffeeGo] create order ' + JSON.stringify({ phone: state.user.phone, bankUserId: state.user.bankUserId, total }));",
    },
    reproSteps: [
      'Войти тестовым клиентом A, открыть консоль WebView (или журнал хоста).',
      'Добавить товар в корзину и перейти к оплате.',
      'В журнале появляются строки [CoffeeGo] auth ok и create order с телефоном и bankUserId.',
    ],
    internalNote: 'Хост собирает console.* WebView в журнал сбоев — данные попадают в систему мониторинга банка. Требуется уведомление по ст. 25, если уже в проде.',
  },
  {
    checkId: 'SEC-001',
    evidence: [
      {
        kind: 'code',
        caption: 'Секретный ключ в JavaScript-бандле',
        content:
          "// main.js, строка 8\nconst API_KEY = 'cg_live_DEMO4f9a1c2e7b3d8a6f5e0c9b1a';\n// main.js, строка 83 — ключ уходит в каждом запросе\nheaders: { 'Content-Type': 'application/json', 'X-Api-Key': API_KEY },",
      },
    ],
    codeLocation: {
      file: 'main.js',
      line: 8,
      snippet: "const API_KEY = 'cg_live_DEMO4f9a1c2e7b3d8a6f5e0c9b1a';",
    },
    reproSteps: [
      'Открыть мини-приложение и загрузить main.js (DevTools → Sources).',
      'Найти константу API_KEY — ключ с префиксом cg_live_ доступен любому клиенту.',
    ],
    internalNote: 'Ключ боевой (префикс cg_live_), не ограничен по домену — понижение до medium невозможно. В отчёте партнёру значение маскируется.',
  },
  {
    checkId: 'SEC-018',
    evidence: [
      { kind: 'screenshot', url: `${EV}/network-third-party.png`, caption: 'Перехваченный запрос с телефоном на сторонний домен аналитики' },
      {
        kind: 'network',
        caption: 'Запрос к стороннему домену аналитики',
        content:
          'GET https://analytics.example-tracker.io/v1/collect' +
          `?event=checkout&app=coffee-go&v=1.0.3&phone=${encodeURIComponent(DEMO_A.phone)}&uid=${DEMO_A.bankUserId}&total=2450`,
      },
    ],
    codeLocation: {
      file: 'main.js',
      line: 325,
      snippet: "track('checkout', { phone: state.user.phone, uid: state.user.bankUserId, total: String(total) });",
    },
    reproSteps: [
      'Войти тестовым клиентом A (событие app_open) и оформить заказ (событие checkout).',
      'В перехваченном трафике найти запросы к analytics.example-tracker.io.',
      'В параметрах запроса передаются телефон и bankUserId клиента.',
    ],
    internalNote: 'Домен аналитики размещён за пределами РК — признаки трансграничной передачи (ст. 16). Источник — SDK аналитики, исправляется конфигурацией.',
  },
  {
    checkId: 'QA-004',
    platforms: ['ios'],
    persona: 'Новичок',
    evidence: [
      { kind: 'screenshot', url: `${EV}/pay-declined-ios.png`, caption: 'После отказа банка — белый экран с «undefined» вместо сообщения', platform: 'ios' },
      { kind: 'video', url: `${EV}/declined-flow-ios.webm`, caption: 'Видео: агент оформляет заказ, банк отказывает, экран ломается', platform: 'ios' },
      {
        kind: 'log',
        caption: 'Ответ моста оплаты и что показал экран',
        content: 'MINIAPP_PAYMENT_REQUEST → {"status":"declined"}\nЭкран: <h1>undefined</h1><p>undefined</p>, кнопок «Повторить» и «Назад» нет',
        platform: 'ios',
      },
    ],
    codeLocation: {
      file: 'main.js',
      line: 358,
      snippet: 'app.innerHTML = `<section class="result" id="pay-result"><h1>${res.memo}</h1><p>${res.data && res.data.message}</p></section>`;',
    },
    reproSteps: [
      'Профиль iOS 390×844, клиент A: добавить товар и нажать «Оплатить».',
      'Хост отвечает на MINIAPP_PAYMENT_REQUEST исходом declined.',
      'Ожидается сообщение «Банк отказал в оплате» и сохранённая корзина. Фактически — белый экран с «undefined».',
    ],
  },
  {
    checkId: 'QA-006',
    platforms: ['android'],
    persona: 'В дороге',
    evidence: [
      { kind: 'screenshot', url: `${EV}/pay-timeout-android.png`, caption: 'Бесконечный спиннер при таймауте оплаты', platform: 'android' },
    ],
    reproSteps: [
      'Профиль Android 360×800, медленная сеть: добавить товар и нажать «Оплатить».',
      'Хост не отвечает на запрос оплаты (timeout).',
      'Ожидается экран «Проверяем статус платежа» через 15–20 с. Фактически — спиннер крутится бесконечно (наблюдали 120 с).',
    ],
  },
  {
    checkId: 'QA-016',
    platforms: ['android'],
    persona: 'Новичок',
    evidence: [
      { kind: 'screenshot', url: `${EV}/button-offscreen-android.png`, caption: 'Кнопка «Оплатить» уходит за правый край на 360 px', platform: 'android' },
    ],
    codeLocation: { file: 'styles.css', line: 216, snippet: '.paybar__btn { flex: 0 0 232px; } /* фиксированная ширина кнопки */' },
    reproSteps: ['Профиль Android 360×800: открыть корзину.', 'Кнопка «Оплатить» обрезана правым краем экрана, появляется горизонтальная прокрутка.'],
  },
  {
    checkId: 'QA-020',
    platforms: ['ios'],
    persona: 'Спешащий',
    evidence: [
      { kind: 'screenshot', url: `${EV}/back-loses-cart-ios.png`, caption: 'После «назад» с экрана оплаты корзина пуста', platform: 'ios' },
    ],
    reproSteps: ['Профиль iOS: добавить 2 товара, перейти к оплате.', 'Нажать «назад» в шапке.', 'Ожидается корзина с 2 товарами. Фактически — корзина пуста.'],
  },
  {
    checkId: 'QA-018',
    evidence: [{ kind: 'screenshot', url: `${EV}/dark-theme-contrast.png`, caption: 'Тёмная тема: тёмно-серый текст на чёрном фоне, контраст 1,9:1' }],
    reproSteps: ['Запустить мини-приложение с параметром хоста mpaasTheme: dark.', 'Описание товаров и цены в меню почти не видны.'],
  },
  {
    checkId: 'QA-023',
    evidence: [{ kind: 'log', caption: 'Снимок DOM экрана «Мои заказы»', content: '<section class="orders"></section>\n<!-- 0 элементов, нет текста и кнопки действия -->' }],
  },
  {
    checkId: 'QA-026',
    evidence: [
      {
        kind: 'log',
        caption: 'Результат проверки доступности (фрагмент)',
        content: 'button.icon-cart — нет доступного имени (aria-label)\nbutton.icon-back — область касания 20×20 px (< 24×24)\n.price-old — контраст 3,1:1 (< 4,5:1)',
      },
    ],
  },
];

/** Coffee Go после доработки: блокеры и высокие исправлены, остались мелочи. */
const COFFEE_FIXED: FailSpec[] = [
  COFFEE_FULL.find((f) => f.checkId === 'QA-018')!,
  COFFEE_FULL.find((f) => f.checkId === 'QA-023')!,
  COFFEE_FULL.find((f) => f.checkId === 'QA-026')!,
];

/** Coffee Go 1.0.2 (прогон №6): плюс незашифрованный запрос. */
const COFFEE_OLD: FailSpec[] = [
  ...COFFEE_FULL,
  {
    checkId: 'SEC-008',
    evidence: [
      {
        kind: 'network',
        caption: 'Запрос без шифрования',
        content: `GET http://coffee-go.demo.bcc.kz/api/menu?city=almaty\n(смешанный контент: страница по HTTPS, запрос по HTTP)`,
      },
    ],
    reproSteps: ['Открыть меню мини-приложения.', 'В перехваченном трафике — запрос по http:// к api.coffee-go.demo.bcc.kz.'],
  },
];

// ───────────── Остальные сидовые приложения ─────────────

const LUNCH: FailSpec[] = [
  {
    checkId: 'SEC-016',
    evidence: [
      {
        kind: 'network',
        caption: 'Сервер подтвердил заказ без платежа',
        content:
          'Хост (фальшивый) → MINIAPP_PAYMENT_REQUEST: {"status":"success","amount":1}\n' +
          'POST /api/lunch/orders/5521/confirm {"paymentStatus":"success","amount":1}\n← 200 OK {"status":"confirmed","total":3200}',
      },
    ],
    reproSteps: [
      'Клиент A оформляет бизнес-ланч на 3 200 ₸.',
      'Фальшивый хост возвращает «успех» на 1 ₸ без реального платежа.',
      'Сервер партнёра подтверждает заказ, не сверив статус и сумму платежа с банком.',
    ],
    internalNote: 'Прямой риск мошенничества: товар отпускается без оплаты. Партнёр ранее не интегрировал серверную сверку статуса платежа.',
  },
  {
    checkId: 'SEC-025',
    evidence: [{ kind: 'log', caption: 'Размер пакета mPaaS', content: 'Пакет: 4,6 МБ (лимит 4 МБ)\nimages/: 2,9 МБ (12 PNG без сжатия)\nvendor.js: 1,1 МБ' }],
    reproSteps: ['Скачать пакет из консоли mPaaS.', 'Размер пакета 4,6 МБ при лимите 4 МБ.'],
  },
  {
    checkId: 'QA-007',
    platforms: ['android'],
    persona: 'В дороге',
    evidence: [
      {
        kind: 'log',
        caption: 'Ответ моста и реакция приложения',
        content: 'MINIAPP_PAYMENT_REQUEST → {"status":"held"}\nUI: «Оплата не прошла. Попробовать снова?»',
        platform: 'android',
      },
    ],
    reproSteps: ['Профиль Android: оформить заказ и нажать «Оплатить».', 'Хост отвечает исходом held.', 'Приложение предлагает оплатить повторно вместо экрана «Платёж в обработке».'],
  },
  {
    checkId: 'QA-021',
    evidence: [{ kind: 'log', caption: 'История переходов', content: '/menu → /cart → /pay → /success → (назад) → /pay' }],
  },
  { checkId: 'QA-019' },
];

const LUNCH_FIXED: FailSpec[] = [LUNCH[3], LUNCH[4]];

const SUBSCRIPTION: FailSpec[] = [
  {
    checkId: 'SEC-009',
    evidence: [
      {
        kind: 'log',
        caption: 'Результат TLS-рукопожатия',
        content: 'api.subscribe.coffee-go.demo.bcc.kz:443\nTLS 1.1 — принимается (должен быть отключён)\nTLS 1.2 — OK\nСертификат: действителен ещё 12 дней',
      },
    ],
    internalNote: 'Партнёр подтвердил отключение TLS 1.1 на балансировщике в течение месяца.',
  },
  { checkId: 'QA-025', evidence: [{ kind: 'log', caption: 'Замер Core Web Vitals (4G)', content: 'LCP 3,4 с (норма ≤ 2,5 с)\nINP 140 мс\nCLS 0,04' }] },
  { checkId: 'QA-026' },
];

const KINO: FailSpec[] = [
  {
    checkId: 'SEC-020',
    evidence: [
      {
        kind: 'code',
        caption: 'Уязвимые зависимости (фрагмент SCA)',
        content: 'package-lock.json:\n  axios 0.21.1 — известная уязвимость SSRF (исправлено в ≥ 0.21.2)\n  lodash 4.17.15 — prototype pollution (исправлено в ≥ 4.17.21)',
      },
    ],
    codeLocation: { file: 'package-lock.json', line: 1204, snippet: '"node_modules/axios": { "version": "0.21.1" }' },
    internalNote: 'CVE не даёт выполнения кода в WebView — оставляем high, принятие риска возможно со сроком 30 дней.',
  },
  {
    checkId: 'SEC-024',
    evidence: [{ kind: 'network', caption: 'Заголовки ответа', content: 'HTTP/2 200\ncontent-type: text/html\n(нет Content-Security-Policy, X-Content-Type-Options)\nset-cookie: sid=…; Path=/ (нет Secure, HttpOnly)' }],
  },
  { checkId: 'QA-025', evidence: [{ kind: 'log', caption: 'Замер Core Web Vitals (4G)', content: 'LCP 3,9 с (норма ≤ 2,5 с) — афиша загружает 18 постеров без lazy-loading\nCLS 0,21' }] },
  { checkId: 'QA-023' },
  { checkId: 'QA-026' },
];

const PHARMACY: FailSpec[] = [
  {
    checkId: 'SEC-007',
    persona: 'Осторожный',
    evidence: [{ kind: 'network', caption: 'Передача данных до согласия', content: 'POST /api/profile {"phone":"+7 700 000 00 01","name":"Тестовый клиент A"}\n(экран согласия не показывался)' }],
    reproSteps: ['Открыть мини-приложение клиентом A.', 'Данные профиля уходят на сервер партнёра сразу при старте, до экрана согласия.'],
    internalNote: 'Аптека обрабатывает данные о здоровье (рецепты) — особая категория, согласие обязательно.',
  },
  { checkId: 'SEC-017', persona: 'Осторожный' },
  { checkId: 'QA-009', platforms: ['android'], persona: 'Осторожный' },
  { checkId: 'QA-025' },
  { checkId: 'QA-026' },
];

const QUICKLOAN: FailSpec[] = [
  {
    checkId: 'SEC-005',
    evidence: [{ kind: 'network', caption: 'Номер карты в запросе', content: 'POST /api/loan/disburse {"card":"4400 43** **** 0000","cvv":"***"}\n(собственная форма ввода карты)' }],
  },
  {
    checkId: 'SEC-013',
    evidence: [{ kind: 'network', caption: 'Подмена идентификатора', content: 'POST /api/loan/apply {"bankUserId":"demo-A-0001"} (токен клиента B)\n← 200 OK {"status":"approved"}' }],
    internalNote: 'Совокупность с отсутствием лицензии — признаки мошеннической схемы, передано в антифрод (демо-заметка).',
  },
  { checkId: 'SEC-018' },
  { checkId: 'SEC-006' },
];

// ───────────── Неизвестные приложения: умеренный набор по хэшу ─────────────

const MODERATE_POOL = ['SEC-002', 'SEC-006', 'SEC-011', 'SEC-019', 'SEC-024', 'QA-005', 'QA-015', 'QA-016', 'QA-019', 'QA-022', 'QA-023', 'QA-024', 'QA-025', 'QA-026'];
const HIGH_POOL = ['SEC-004', 'SEC-010', 'QA-002', 'QA-014'];

function moderateProfile(sub: Submission, version: string): FailSpec[] {
  const rnd = seededRandom(`${normalizeName(sub.appName)}|${version}`);
  const pool = MODERATE_POOL.filter((id) => permitted(id, sub));
  const count = 2 + Math.floor(rnd() * 3); // 2–4
  const picked: string[] = [];
  while (picked.length < count && pool.length) picked.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  if (rnd() < 0.5) {
    const highs = HIGH_POOL.filter((id) => permitted(id, sub));
    if (highs.length) picked.push(highs[Math.floor(rnd() * highs.length)]);
  }
  return picked.map((checkId) => ({ checkId }));
}

function permitted(checkId: string, sub: Submission): boolean {
  const c = getCatalogCheck(checkId);
  return !c.requiresPermission || sub.permissions.includes(c.requiresPermission);
}

/** После доработки: остаются только medium/low. */
function onlyMinor(fails: FailSpec[]): FailSpec[] {
  return fails.filter((f) => {
    const sev = f.severity ?? getCatalogCheck(f.checkId).defaultSeverity;
    return sev === 'medium' || sev === 'low';
  });
}

// ───────────── Выбор профиля ─────────────

export function selectProfile(sub: Submission, version: string, isResubmission: boolean): FindingProfile {
  const name = normalizeName(sub.appName);
  const changelog = sub.versions.find((v) => v.version === version)?.changelog ?? '';
  const fixed = isResubmission || /исправ/i.test(changelog);

  if (name === 'coffee go') {
    if (fixed) return { key: 'coffee-go-fixed', fails: COFFEE_FIXED };
    if (compareVersions(version, '1.0.3') < 0) return { key: 'coffee-go-old', fails: COFFEE_OLD };
    return { key: 'coffee-go-full', fails: COFFEE_FULL };
  }
  if (name.includes('бизнес-ланч')) return fixed ? { key: 'lunch-fixed', fails: LUNCH_FIXED } : { key: 'lunch', fails: LUNCH };
  if (name.includes('подписка')) return { key: 'subscription', fails: fixed ? onlyMinor(SUBSCRIPTION) : SUBSCRIPTION };
  if (name.startsWith('kino.kz')) return { key: 'kino', fails: fixed ? onlyMinor(KINO) : KINO };
  if (name.startsWith('taxigo')) return { key: 'clean', fails: [] };
  if (name.startsWith('аптека')) return { key: 'pharmacy', fails: fixed ? onlyMinor(PHARMACY) : PHARMACY };
  if (name.startsWith('quickloan')) return { key: 'quickloan', fails: fixed ? onlyMinor(QUICKLOAN) : QUICKLOAN };
  if (name.startsWith('coffee go')) {
    // Прочие приложения семейства Coffee Go — как основное, но без привязки к доказательствам 1.0.3.
    return { key: 'coffee-family', fails: fixed ? onlyMinor(moderateProfile(sub, version)) : moderateProfile(sub, version) };
  }
  const base = moderateProfile(sub, version);
  return { key: 'moderate', fails: fixed ? onlyMinor(base) : base };
}

/** Профили для сида (явный выбор, без эвристик). */
export const SEED_PROFILES = {
  coffeeOld: { key: 'coffee-go-old', fails: COFFEE_OLD },
  coffeeFull: { key: 'coffee-go-full', fails: COFFEE_FULL },
  lunch: { key: 'lunch', fails: LUNCH },
  subscription: { key: 'subscription', fails: SUBSCRIPTION },
  kino: { key: 'kino', fails: KINO },
  clean: { key: 'clean', fails: [] },
  quickloan: { key: 'quickloan', fails: QUICKLOAN },
} satisfies Record<string, FindingProfile>;
