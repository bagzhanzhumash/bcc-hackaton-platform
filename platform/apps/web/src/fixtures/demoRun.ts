/**
 * Демонстрационные данные для разработки UI без API.
 * Coffee Go 1.0.3 (вымышленное мини-приложение), прогон №3. Пути доказательств — по docs/research/evidence-contract.md.
 * Все имена, телефоны и ключи — заведомо демонстрационные.
 * Конвенция CodeLocation: line — номер ПЕРВОЙ строки snippet, и именно она подсвечивается как место находки.
 */
import type {
  CheckResult,
  CheckRun,
  Finding,
  PartnerFinding,
  ServiceKind,
  ServiceProgress,
  Severity,
} from '@preflight/shared';

const EV = '/evidence/coffee-go';
const T0 = Date.parse('2026-12-05T09:12:00.000Z');
const at = (sec: number) => new Date(T0 + sec * 1000).toISOString();

// ───────────── Находки ─────────────

export const demoFindings: Finding[] = [
  {
    id: 'F-1',
    checkId: 'SEC-ISO-01',
    service: 'security',
    severity: 'critical',
    title: 'Клиент B видит заказ клиента A (IDOR)',
    description:
      'Эндпоинт /api/orders/{id} отдаёт заказ любому авторизованному клиенту, если подставить чужой номер. Проверка владельца заказа на сервере отсутствует.',
    impact:
      'Любой клиент супераппа может перебором номеров получить имена, телефоны и адреса доставки других клиентов. Это утечка персональных данных клиентов банка.',
    platforms: ['ios', 'android'],
    persona: 'Тестовый клиент B',
    evidence: [
      { kind: 'screenshot', url: `${EV}/idor-client-b.png`, caption: 'Клиент B открыл заказ №10482 клиента A — видны имя и телефон', platform: 'ios' },
      { kind: 'video', url: `${EV}/idor-flow.webm`, caption: 'A создаёт заказ, B открывает его по номеру', platform: 'ios' },
      {
        kind: 'network',
        caption: 'Запрос клиента B к заказу клиента A',
        content:
          'GET https://api.coffee-go.demo/api/orders/10482\nAuthorization: Bearer <токен клиента B>\n\n← 200 OK\n{\n  "id": 10482,\n  "customer": { "name": "Демо Клиент А", "phone": "+7 700 000 00 01" },\n  "address": "г. Алматы, ул. Демонстрационная, 1"\n}',
      },
    ],
    reproSteps: [
      'Войти под тестовым клиентом A и оформить заказ — запомнить номер (например, 10482).',
      'Выйти и войти под тестовым клиентом B.',
      'Открыть в мини-приложении экран «Мой заказ» с номером 10482 (или вызвать GET /api/orders/10482).',
      'Сервер возвращает заказ клиента A с его именем и телефоном.',
    ],
    codeLocation: {
      file: 'server/routes/orders.js',
      line: 43,
      snippet: "  const order = await db.orders.findById(req.params.id); // нет проверки order.userId === bankUserId\n  res.json(order);\n});",
    },
    recommendation:
      'На сервере проверять, что заказ принадлежит текущему клиенту (order.userId === bankUserId из сессии), иначе отвечать 404. Не использовать последовательные номера как единственный идентификатор — перейти на UUID.',
    guidelineRef: 'OWASP MASVS-AUTH-2 · API1:2023 BOLA · Требования BCC п. 4.3',
    internalNote: 'Повторяется с версии 1.0.1. При следующем повторе — основание для кода REPEATED_CRITICAL.',
  },
  {
    id: 'F-2',
    checkId: 'SEC-PII-02',
    service: 'security',
    severity: 'critical',
    title: 'Телефон и bankUserId клиента пишутся в журнал',
    description:
      'После входа через мост «Вход» мини-приложение выводит в console.log полный профиль клиента: телефон, bankUserId и токен сессии.',
    impact:
      'Журналы WebView собираются системами аналитики и попадают в отчёты об ошибках. Персональные данные и токен клиента становятся доступны третьим лицам.',
    platforms: ['ios', 'android'],
    evidence: [
      { kind: 'screenshot', url: `${EV}/phone-in-console.png`, caption: 'Журнал WebView: телефон и bankUserId в открытом виде', platform: 'android' },
      {
        kind: 'log',
        caption: 'Фрагмент журнала консоли',
        content:
          '[09:13:41.204] [auth] profile loaded {"bankUserId":"DEMO-000123","phone":"+77000000001","sessionToken":"eyJhbGciOi…"}\n[09:13:41.380] [menu] fetch /api/menu 200 (182 ms)',
      },
    ],
    reproSteps: [
      'Открыть мини-приложение и войти через мост «Вход».',
      'Подключить удалённую отладку WebView (Safari / chrome://inspect).',
      'В консоли появляется запись [auth] profile loaded с телефоном и токеном.',
    ],
    codeLocation: {
      file: 'src/auth/session.js',
      line: 18,
      snippet: "console.log('[auth] profile loaded', JSON.stringify(profile));\nreturn profile;",
    },
    recommendation:
      'Удалить вывод профиля в журнал. Для отладки логировать только факт успешного входа без идентификаторов; в продакшн-сборке отключить console.* через сборщик.',
    guidelineRef: 'OWASP MASVS-STORAGE-2 · Закон РК «О персональных данных» ст. 22',
    internalNote: 'Сканер: правило pii-in-logs v3, совпадение по маске телефона KZ и полю bankUserId.',
  },
  {
    id: 'F-3',
    checkId: 'SEC-SEC-01',
    service: 'security',
    severity: 'critical',
    title: 'Секретный ключ платёжного API в бандле',
    description:
      'В собранном файле main.js найден ключ API_KEY с префиксом live_. Ключ доступен любому, кто откроет мини-приложение.',
    impact:
      'С ключом злоумышленник может отправлять запросы к платёжному API партнёра от его имени: создавать и отменять платежи, получать историю заказов.',
    platforms: ['ios', 'android'],
    evidence: [
      {
        kind: 'code',
        caption: 'main.js (собранный бандл), строка 1',
        content: 'const API_KEY="live_demo_9f2c4e7a1b";const PAY_URL="https://pay.coffee-go.demo/v1";',
      },
    ],
    reproSteps: [
      'Скачать бандл мини-приложения (H5: открыть main.js из DevTools → Sources).',
      'Найти строку API_KEY= — ключ с префиксом live_ присутствует в открытом виде.',
    ],
    codeLocation: { file: 'src/config.js', line: 3, snippet: "export const API_KEY = 'live_demo_9f2c4e7a1b';" },
    recommendation:
      'Отозвать скомпрометированный ключ. Платёжные запросы выполнять с бэкенда партнёра; на клиенте использовать только одноразовый токен платежа, полученный через мост «Оплата».',
    guidelineRef: 'OWASP MASVS-CRYPTO-1 · PCI DSS 3.5 · Требования BCC п. 5.1',
    internalNote: 'Ключ проверен по формату, не по факту действия — проверку на живом API не выполняли.',
  },
  {
    id: 'F-4',
    checkId: 'SEC-NET-03',
    service: 'security',
    severity: 'high',
    title: 'Телефон клиента уходит на сторонний домен аналитики',
    description:
      'При открытии меню мини-приложение отправляет телефон клиента на analytics.thirdparty.demo без согласия клиента и без упоминания в описании сервиса.',
    impact: 'Передача персональных данных третьей стороне без согласия — нарушение закона и правил размещения в супераппе.',
    platforms: ['ios', 'android'],
    persona: 'Агент «Внимательный»',
    evidence: [
      { kind: 'screenshot', url: `${EV}/network-third-party.png`, caption: 'Перехваченный запрос к analytics.thirdparty.demo', platform: 'ios' },
      {
        kind: 'network',
        caption: 'Тело запроса',
        content: 'POST https://analytics.thirdparty.demo/v2/track\n{ "event": "menu_open", "user": { "phone": "+77000000001" } }',
      },
    ],
    reproSteps: ['Войти под тестовым клиентом A.', 'Открыть раздел «Меню».', 'В сетевом журнале появляется POST на analytics.thirdparty.demo с полем phone.'],
    recommendation:
      'Не передавать телефон и другие ПДн в аналитику. Если аналитика нужна — использовать обезличенный идентификатор и указать домен в списке разрешённых при подаче заявки.',
    guidelineRef: 'Требования BCC п. 4.7 · OWASP MASVS-PRIVACY-1',
    internalNote: 'Домен не в allowlist. Принятие риска возможно только при подписанном DPA с партнёром.',
  },
  {
    id: 'F-5',
    checkId: 'QA-PAY-02',
    service: 'qa',
    severity: 'high',
    title: 'Отказ банка в оплате ломает экран',
    description:
      'Когда мост «Оплата» возвращает исход declined, мини-приложение показывает белый экран с текстом «undefined» вместо понятного сообщения.',
    impact: 'Клиент не понимает, прошла ли оплата, и повторяет попытку или уходит. Растёт число обращений в поддержку банка.',
    platforms: ['ios'],
    persona: 'Агент «Спешащий»',
    evidence: [
      { kind: 'screenshot', url: `${EV}/pay-declined-ios.png`, caption: 'Экран после отказа оплаты: «undefined»', platform: 'ios' },
      { kind: 'video', url: `${EV}/declined-flow-ios.webm`, caption: 'Агент оформляет заказ, банк отказывает, экран ломается', platform: 'ios' },
    ],
    reproSteps: [
      'Добавить в корзину любой напиток и нажать «Оплатить».',
      'В песочнице моста «Оплата» выбрать исход declined.',
      'Вместо сообщения об отказе отображается белый экран с текстом «undefined».',
    ],
    codeLocation: {
      file: 'src/pages/Checkout.jsx',
      line: 89,
      snippet: "setMessage(res.data.message); // при declined res.data === undefined\nsetStep('done');",
    },
    recommendation:
      'Обрабатывать все исходы моста «Оплата»: success, declined, cancelled, timeout. Для declined показывать сообщение «Банк отклонил оплату» и кнопку «Попробовать снова».',
    guidelineRef: 'Требования BCC к мостам, п. 2.1 «Оплата: обработка исходов»',
  },
  {
    id: 'F-6',
    checkId: 'QA-PAY-04',
    service: 'qa',
    severity: 'high',
    title: 'Бесконечная загрузка при таймауте оплаты',
    description: 'Если мост «Оплата» не отвечает 30 секунд, экран оплаты остаётся со спиннером без возможности отменить или повторить.',
    impact: 'Клиент «застревает» в оплате и вынужден закрыть мини-приложение; заказ может быть оплачен повторно.',
    platforms: ['android'],
    persona: 'Агент «Нетерпеливый»',
    evidence: [{ kind: 'screenshot', url: `${EV}/pay-timeout-android.png`, caption: 'Спиннер не исчезает через 60 с после таймаута', platform: 'android' }],
    reproSteps: ['Оформить заказ и нажать «Оплатить».', 'В песочнице моста выбрать исход timeout.', 'Спиннер крутится бесконечно, кнопок нет.'],
    recommendation: 'Добавить таймаут ожидания ответа моста (15–30 с) с сообщением и кнопками «Проверить статус» и «Отменить».',
    guidelineRef: 'Требования BCC к мостам, п. 2.1 «Оплата: обработка исходов»',
  },
  {
    id: 'F-7',
    checkId: 'QA-UI-03',
    service: 'qa',
    severity: 'medium',
    title: 'Кнопка «Оплатить» уходит за край экрана на 360 px',
    description: 'На Android-профиле 360×800 кнопка «Оплатить» в корзине обрезана справа на 24 px.',
    impact: 'На узких экранах кнопку трудно нажать; часть клиентов не завершит заказ.',
    platforms: ['android'],
    evidence: [{ kind: 'screenshot', url: `${EV}/button-offscreen-android.png`, caption: 'Корзина на 360 px: кнопка обрезана', platform: 'android' }],
    reproSteps: ['Открыть мини-приложение на экране шириной 360 px.', 'Добавить товар и перейти в корзину.'],
    codeLocation: { file: 'src/styles/cart.css', line: 12, snippet: '.cart__pay { width: 360px; margin-left: 24px; }' },
    recommendation: 'Использовать адаптивную ширину (width: 100%, box-sizing: border-box) и проверять вёрстку на ширине 320–360 px.',
    guidelineRef: 'Требования BCC к интерфейсу, п. 3.2 «Адаптивность»',
  },
  {
    id: 'F-8',
    checkId: 'QA-NAV-01',
    service: 'qa',
    severity: 'medium',
    title: 'Кнопка «Назад» очищает корзину',
    description: 'Системный жест «назад» из экрана оплаты возвращает в меню с пустой корзиной.',
    impact: 'Клиент теряет собранный заказ и собирает его заново.',
    platforms: ['ios'],
    persona: 'Агент «Передумавший»',
    evidence: [{ kind: 'screenshot', url: `${EV}/back-loses-cart-ios.png`, caption: 'После «назад» корзина пуста', platform: 'ios' }],
    reproSteps: ['Добавить 2 товара в корзину.', 'Перейти к оплате.', 'Выполнить жест «назад» — корзина пуста.'],
    recommendation: 'Хранить состояние корзины вне компонента страницы (store или sessionStorage) и восстанавливать при возврате.',
    guidelineRef: 'Требования BCC к интерфейсу, п. 3.5 «Навигация назад»',
  },
  {
    id: 'F-9',
    checkId: 'QA-THEME-01',
    service: 'qa',
    severity: 'medium',
    title: 'Нечитаемый текст в тёмной теме',
    description: 'В тёмной теме супераппа описания напитков выводятся тёмно-серым на чёрном фоне (контраст 1,8:1).',
    impact: 'Клиенты с тёмной темой не могут прочитать описание и цену.',
    platforms: ['ios', 'android'],
    evidence: [{ kind: 'screenshot', url: `${EV}/dark-theme-contrast.png`, caption: 'Меню в тёмной теме', platform: 'ios' }],
    reproSteps: ['Включить тёмную тему в супераппе.', 'Открыть мини-приложение → «Меню».'],
    recommendation: 'Брать цвета из темы хоста (CSS-переменные, переданные супераппом) и обеспечить контраст не ниже 4,5:1.',
    guidelineRef: 'WCAG 2.1 AA 1.4.3 · Требования BCC к интерфейсу, п. 3.4',
  },
  {
    id: 'F-10',
    checkId: 'QA-PERF-02',
    service: 'qa',
    severity: 'low',
    title: 'Изображения меню не сжаты',
    description: 'Экран меню загружает 2,4 МБ изображений в формате PNG; первая отрисовка — 3,1 с на профиле Android.',
    impact: 'Медленная загрузка на мобильном интернете и лишний трафик клиента.',
    platforms: ['android'],
    evidence: [{ kind: 'screenshot', url: `${EV}/menu-android.png`, caption: 'Меню на Android', platform: 'android' }],
    reproSteps: ['Открыть «Меню» с ограничением сети «Fast 3G».'],
    recommendation: 'Перевести изображения в WebP/AVIF, задать размеры и включить ленивую загрузку.',
    guidelineRef: 'Требования BCC к производительности, п. 6.1',
  },
  {
    id: 'F-11',
    checkId: 'SEC-HDR-01',
    service: 'security',
    severity: 'low',
    title: 'Не задан заголовок Content-Security-Policy',
    description: 'Тест-стенд H5 отдаёт страницы без заголовка Content-Security-Policy.',
    impact: 'Снижается защита от внедрения сторонних скриптов (XSS).',
    platforms: ['ios', 'android'],
    evidence: [
      {
        kind: 'network',
        caption: 'Заголовки ответа https://coffee-go.demo/',
        content: 'HTTP/2 200\ncontent-type: text/html; charset=utf-8\nstrict-transport-security: max-age=31536000\n(content-security-policy отсутствует)',
      },
    ],
    reproSteps: ['Выполнить запрос к стартовой странице H5 и посмотреть заголовки ответа.'],
    recommendation: "Добавить заголовок Content-Security-Policy с default-src 'self' и явным списком доменов API.",
    guidelineRef: 'OWASP MASVS-PLATFORM-2',
  },
];

// ───────────── Проверки ─────────────

type C = Omit<CheckResult, 'service'>;
const sec = (c: C): CheckResult => ({ ...c, service: 'security' });
const qa = (c: C): CheckResult => ({ ...c, service: 'qa' });

export const demoChecks: CheckResult[] = [
  sec({ id: 'SEC-SEC-01', category: 'Секреты в бандле', title: 'Ключи и токены в коде', status: 'failed', durationMs: 2100, findingId: 'F-3' }),
  sec({ id: 'SEC-SEC-02', category: 'Секреты в бандле', title: 'Приватные ключи и сертификаты', status: 'passed', durationMs: 1400 }),
  sec({ id: 'SEC-PII-01', category: 'ПДн', title: 'ПДн в бандле и localStorage', status: 'passed', durationMs: 1900 }),
  sec({ id: 'SEC-PII-02', category: 'ПДн', title: 'ПДн в журналах консоли', status: 'failed', durationMs: 3200, findingId: 'F-2' }),
  sec({ id: 'SEC-NET-01', category: 'Сетевой трафик', title: 'Только HTTPS (TLS 1.2+)', status: 'passed', durationMs: 2600 }),
  sec({ id: 'SEC-NET-02', category: 'Сетевой трафик', title: 'Домены из списка разрешённых', status: 'passed', durationMs: 2400 }),
  sec({ id: 'SEC-NET-03', category: 'Сетевой трафик', title: 'Передача ПДн третьим лицам', status: 'failed', durationMs: 4100, findingId: 'F-4' }),
  sec({ id: 'SEC-ISO-01', category: 'Изоляция клиентов', title: 'Доступ к чужим заказам (A → B)', status: 'failed', durationMs: 6800, findingId: 'F-1' }),
  sec({ id: 'SEC-ISO-02', category: 'Изоляция клиентов', title: 'Доступ к чужому профилю (A → B)', status: 'passed', durationMs: 5200 }),
  sec({ id: 'SEC-PERM-01', category: 'Разрешения', title: 'Запрошенные мосты соответствуют заявке', status: 'passed', durationMs: 900 }),
  sec({ id: 'SEC-PERM-02', category: 'Разрешения', title: 'Геопозиция без запроса', status: 'skipped', durationMs: 0 }),
  sec({ id: 'SEC-HDR-01', category: 'Заголовки и домены', title: 'Content-Security-Policy', status: 'failed', durationMs: 700, findingId: 'F-11' }),
  sec({ id: 'SEC-HDR-02', category: 'Заголовки и домены', title: 'Подтверждение владения доменом', status: 'passed', durationMs: 1100 }),
  qa({ id: 'QA-PAY-01', category: 'Мосты: оплата', title: 'Исход success', status: 'passed', durationMs: 7400, platform: 'ios' }),
  qa({ id: 'QA-PAY-02', category: 'Мосты: оплата', title: 'Исход declined', status: 'failed', durationMs: 6900, platform: 'ios', findingId: 'F-5' }),
  qa({ id: 'QA-PAY-03', category: 'Мосты: оплата', title: 'Исход cancelled', status: 'passed', durationMs: 5100, platform: 'android' }),
  qa({ id: 'QA-PAY-04', category: 'Мосты: оплата', title: 'Исход timeout', status: 'failed', durationMs: 31000, platform: 'android', findingId: 'F-6' }),
  qa({ id: 'QA-AUTH-01', category: 'Мосты: вход', title: 'Вход и отказ клиента', status: 'passed', durationMs: 4200 }),
  qa({ id: 'QA-GEO-01', category: 'Мосты: геопозиция', title: 'Отказ в доступе к геопозиции', status: 'passed', durationMs: 3300 }),
  qa({ id: 'QA-PER-01', category: 'Агенты-персоны', title: '«Спешащий»: заказ и оплата', status: 'passed', durationMs: 12500, platform: 'ios' }),
  qa({ id: 'QA-PER-02', category: 'Агенты-персоны', title: '«Передумавший»: отмена заказа', status: 'passed', durationMs: 9800, platform: 'android' }),
  qa({ id: 'QA-PER-03', category: 'Агенты-персоны', title: '«Внимательный»: проверка сумм', status: 'passed', durationMs: 11200, platform: 'ios' }),
  qa({ id: 'QA-UI-01', category: 'Профили', title: 'iOS 390×844: основные экраны', status: 'passed', durationMs: 6100, platform: 'ios' }),
  qa({ id: 'QA-UI-03', category: 'Профили', title: 'Android 360×800: основные экраны', status: 'failed', durationMs: 6400, platform: 'android', findingId: 'F-7' }),
  qa({ id: 'QA-THEME-01', category: 'Темы', title: 'Тёмная тема: контраст текста', status: 'failed', durationMs: 3900, findingId: 'F-9' }),
  qa({ id: 'QA-THEME-02', category: 'Темы', title: 'Светлая тема', status: 'passed', durationMs: 3600 }),
  qa({ id: 'QA-NAV-01', category: 'Навигация «назад»', title: 'Назад из оплаты', status: 'failed', durationMs: 4400, platform: 'ios', findingId: 'F-8' }),
  qa({ id: 'QA-NAV-02', category: 'Навигация «назад»', title: 'Назад из карточки товара', status: 'passed', durationMs: 2900, platform: 'android' }),
  qa({ id: 'QA-PERF-01', category: 'Производительность', title: 'Время до интерактивности < 3 с', status: 'passed', durationMs: 5200, platform: 'ios' }),
  qa({ id: 'QA-PERF-02', category: 'Производительность', title: 'Вес изображений', status: 'failed', durationMs: 2800, platform: 'android', findingId: 'F-10' }),
];

// ───────────── Прогон ─────────────

function countBy(findings: Finding[], checks: CheckResult[]): NonNullable<CheckRun['counts']> {
  const c = { critical: 0, high: 0, medium: 0, low: 0 } as Record<Severity, number>;
  findings.forEach((f) => { c[f.severity] += 1; });
  return { ...c, passed: checks.filter((x) => x.status === 'passed').length, total: checks.length };
}

function progressOf(service: ServiceKind, checks: CheckResult[], done: boolean, currentActivity?: string): ServiceProgress {
  const list = checks.filter((c) => c.service === service);
  const completed = list.filter((c) => c.status === 'passed' || c.status === 'failed' || c.status === 'skipped').length;
  return {
    service,
    state: done ? 'done' : completed === 0 && !list.some((c) => c.status === 'running') ? 'queued' : 'running',
    total: list.length,
    completed,
    passed: list.filter((c) => c.status === 'passed').length,
    failed: list.filter((c) => c.status === 'failed').length,
    currentActivity: done ? undefined : currentActivity,
  };
}

const demoTimeline: CheckRun['timeline'] = [
  { at: at(0), service: 'security', message: 'Прогон №3 запущен для версии 1.0.3', level: 'info' },
  { at: at(1), service: 'qa', message: 'Подготовлены профили iOS 390×844 и Android 360×800', level: 'info' },
  { at: at(4), service: 'security', message: 'Бандл загружен: 1,8 МБ, 46 файлов', level: 'info' },
  { at: at(7), service: 'security', message: 'Найден ключ API с префиксом live_ в main.js', level: 'error' },
  { at: at(10), service: 'qa', message: 'Тестовый клиент A вошёл через мост «Вход»', level: 'info' },
  { at: at(14), service: 'security', message: 'В журнале консоли обнаружены телефон и bankUserId', level: 'error' },
  { at: at(18), service: 'qa', message: 'Агент «Спешащий» оформил и оплатил заказ (iOS)', level: 'info' },
  { at: at(23), service: 'security', message: 'Запрос с телефоном на analytics.thirdparty.demo', level: 'warn' },
  { at: at(27), service: 'qa', message: 'Исход declined: экран показывает «undefined» (iOS)', level: 'error' },
  { at: at(33), service: 'security', message: 'Клиент B открыл заказ клиента A по номеру 10482', level: 'error' },
  { at: at(38), service: 'qa', message: 'Исход timeout: спиннер не исчезает (Android)', level: 'warn' },
  { at: at(44), service: 'qa', message: 'Кнопка «Оплатить» выходит за край на 360 px', level: 'warn' },
  { at: at(49), service: 'qa', message: 'Жест «назад» из оплаты очистил корзину (iOS)', level: 'warn' },
  { at: at(53), service: 'security', message: 'Проверка ИБ завершена: 13 проверок, 5 провалено', level: 'info' },
  { at: at(58), service: 'qa', message: 'Проверка QA завершена: 17 проверок, 6 провалено', level: 'info' },
];

/** Завершённый прогон с находками всех уровней: вердикт «Не готово к публикации». */
export const demoRun: CheckRun = {
  id: 'RUN-DEMO-3',
  submissionId: 'SUB-DEMO',
  number: 3,
  version: '1.0.3',
  state: 'done',
  startedAt: at(0),
  finishedAt: at(60),
  progress: [progressOf('security', demoChecks, true), progressOf('qa', demoChecks, true)],
  checks: demoChecks,
  findings: demoFindings,
  verdict: 'blocked',
  counts: countBy(demoFindings, demoChecks),
  timeline: demoTimeline,
};

/** Находки для отчёта партнёру (без internalNote): critical/high — обязательно исправить. */
export const demoPartnerFindings: PartnerFinding[] = demoFindings.map(({ internalNote: _omit, ...f }) => ({
  ...f,
  mustFix: f.severity === 'critical' || f.severity === 'high',
}));

// ───────────── Симулятор живого прогона ─────────────

const ACTIVITIES: Record<ServiceKind, string[]> = {
  security: [
    'Распаковка бандла и поиск секретов',
    'Анализ журналов консоли на ПДн',
    'Перехват сетевого трафика (iOS)',
    'Клиент B пытается открыть заказ клиента A',
    'Проверка заголовков и домена',
  ],
  qa: [
    'Агент «Спешащий» оплачивает заказ (iOS)',
    'Мост «Оплата»: исход declined (iOS)',
    'Мост «Оплата»: исход timeout (Android)',
    'Агент «Передумавший» отменяет заказ (Android)',
    'Проверка тёмной темы и навигации «назад»',
  ],
};

/** Снимок прогона на доле выполнения p ∈ [0..1] (для витрин и скелетонов). */
export function demoRunAt(p: number, base: CheckRun = demoRun): CheckRun {
  const k = Math.max(0, Math.min(1, p));
  if (k >= 1) return base;
  const services: ServiceKind[] = ['security', 'qa'];
  const checks: CheckResult[] = [];
  const activity: Partial<Record<ServiceKind, string>> = {};
  services.forEach((s) => {
    const list = base.checks.filter((c) => c.service === s);
    const doneCount = Math.floor(list.length * k);
    list.forEach((c, i) => {
      if (i < doneCount) checks.push(c);
      else if (i === doneCount) checks.push({ ...c, status: 'running', durationMs: undefined });
      else checks.push({ ...c, status: 'pending', durationMs: undefined });
    });
    const acts = ACTIVITIES[s];
    activity[s] = acts[Math.min(acts.length - 1, Math.floor(k * acts.length))];
  });
  const doneIds = new Set(checks.filter((c) => c.status === 'failed').map((c) => c.findingId));
  const startMs = Date.parse(base.startedAt);
  const endMs = Date.parse(base.finishedAt ?? base.startedAt);
  const cutoff = startMs + (endMs - startMs) * k;
  return {
    ...base,
    state: 'running',
    finishedAt: undefined,
    verdict: undefined,
    counts: undefined,
    checks,
    findings: base.findings.filter((f) => doneIds.has(f.id)),
    progress: services.map((s) => progressOf(s, checks, false, activity[s])),
    timeline: base.timeline.filter((t) => Date.parse(t.at) <= cutoff),
  };
}

/**
 * Возвращает fetchRun для RunLiveView, который «проигрывает» прогон за durationMs.
 * Отсчёт начинается с первого вызова. Пример: <RunLiveView runId="RUN-DEMO-3" fetchRun={createRunSimulator()} />
 */
export function createRunSimulator(durationMs = 12_000, base: CheckRun = demoRun): (runId: string) => Promise<CheckRun> {
  let started: number | null = null;
  return async () => {
    if (started === null) started = Date.now();
    const p = (Date.now() - started) / durationMs;
    await new Promise((r) => setTimeout(r, 120));
    return demoRunAt(p, base);
  };
}
