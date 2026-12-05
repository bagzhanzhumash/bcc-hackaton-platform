/**
 * Резервные демо-данные консоли проверяющего — используются, только если API (8787) недоступен.
 * Все приложения, партнёры, логины и домены вымышленные (домен .demo).
 * Находки и проверки берутся из fixtures/demoRun.ts.
 */
import type {
  CheckResult,
  CheckRun,
  Finding,
  ServiceKind,
  ServiceProgress,
  Severity,
  Submission,
  SubmissionStatus,
} from '@preflight/shared';
import { demoRun } from '../fixtures/demoRun';

const H = 3_600_000;
const NOW = Date.now();
const ago = (hours: number) => new Date(NOW - hours * H).toISOString();
const plus = (iso: string, sec: number) => new Date(Date.parse(iso) + sec * 1000).toISOString();

// Находки прошлых прогонов Coffee Go, исправленные к версии 1.0.3.
const legacyFindings: Finding[] = [
  {
    id: 'F-X1',
    checkId: 'SEC-NET-01',
    service: 'security',
    severity: 'high',
    title: 'Часть запросов к API идёт по HTTP',
    description: 'Запросы к /api/menu и /api/promo отправлялись без TLS.',
    impact: 'Трафик клиента можно перехватить и подменить в общественной сети Wi-Fi.',
    platforms: ['ios', 'android'],
    evidence: [{ kind: 'network', caption: 'Запрос без TLS', content: 'GET http://api.coffee-go.demo/api/menu\n← 200 OK' }],
    reproSteps: ['Открыть меню', 'Посмотреть сетевой журнал'],
    recommendation: 'Перевести все запросы на HTTPS (TLS 1.2+), включить HSTS.',
    guidelineRef: 'OWASP MASVS-NETWORK-1',
  },
  {
    id: 'F-X2',
    checkId: 'QA-PAY-03',
    service: 'qa',
    severity: 'medium',
    title: 'После отмены оплаты корзина не восстанавливается',
    description: 'Если клиент отменил оплату, корзина очищается и заказ приходится собирать заново.',
    impact: 'Клиент бросает заказ — потеря конверсии.',
    platforms: ['android'],
    evidence: [],
    reproSteps: ['Собрать корзину', 'Нажать «Оплатить»', 'Отменить оплату в окне банка'],
    recommendation: 'Сохранять корзину до успешной оплаты.',
    guidelineRef: 'Требования BCC (QA): мост «Оплата»',
  },
];

const allFindings = [...demoRun.findings, ...legacyFindings];

function progressOf(service: ServiceKind, checks: CheckResult[], done: boolean): ServiceProgress {
  const list = checks.filter((c) => c.service === service);
  return {
    service,
    state: done ? 'done' : 'running',
    total: list.length,
    completed: list.length,
    passed: list.filter((c) => c.status === 'passed').length,
    failed: list.filter((c) => c.status === 'failed').length,
  };
}

interface DeriveOpts {
  id: string;
  submissionId: string;
  number: number;
  version: string;
  keep: string[];
  startedAt: string;
  appLabel: string;
}

/** Строит завершённый прогон на основе демо-прогона: оставляет только указанные находки. */
function deriveRun(o: DeriveOpts): CheckRun {
  const keep = new Set(o.keep);
  const findings = allFindings.filter((f) => keep.has(f.id)).map((f) => ({ ...f }));
  const byCheck = new Map(findings.map((f) => [f.checkId, f]));
  const checks: CheckResult[] = demoRun.checks.map((c) => {
    const f = byCheck.get(c.id);
    if (f) return { ...c, status: 'failed', findingId: f.id };
    if (c.status === 'failed') return { ...c, status: 'passed', findingId: undefined };
    return { ...c };
  });
  const counts = { critical: 0, high: 0, medium: 0, low: 0 } as Record<Severity, number>;
  findings.forEach((f) => { counts[f.severity] += 1; });
  const verdict = counts.critical ? 'blocked' : counts.high || counts.medium ? 'ready_with_warnings' : 'ready';
  const timeline: CheckRun['timeline'] = [
    { at: o.startedAt, service: 'security', message: `Прогон №${o.number} запущен для версии ${o.version}`, level: 'info' },
    { at: plus(o.startedAt, 2), service: 'qa', message: 'Подготовлены профили iOS 390×844 и Android 360×800', level: 'info' },
    ...findings.map((f, i) => ({
      at: plus(o.startedAt, 6 + i * 4),
      service: f.service,
      message: f.title,
      level: (f.severity === 'critical' || f.severity === 'high' ? 'error' : 'warn') as 'error' | 'warn',
    })),
    { at: plus(o.startedAt, 58), service: 'qa', message: `${o.appLabel}: автопроверка завершена`, level: 'info' },
  ];
  return {
    id: o.id,
    submissionId: o.submissionId,
    number: o.number,
    version: o.version,
    state: 'done',
    startedAt: o.startedAt,
    finishedAt: plus(o.startedAt, 60),
    progress: [progressOf('security', checks, true), progressOf('qa', checks, true)],
    checks,
    findings,
    verdict,
    counts: { ...counts, passed: checks.filter((c) => c.status === 'passed').length, total: checks.length },
    timeline,
  };
}

export interface DemoStore {
  submissions: Submission[];
  runs: CheckRun[];
  /** Прогоны, которые «идут» (проигрываются симулятором), → время старта. */
  liveRuns: Record<string, number>;
}

type SubSeed = Omit<Submission, 'versions' | 'history' | 'createdAt' | 'updatedAt' | 'status'> & {
  status: SubmissionStatus;
  runs: { id: string; version: string; keep: string[]; hoursAgo: number; changelog?: string }[];
  history: { hoursAgo: number; status: SubmissionStatus; actor: 'partner' | 'reviewer' | 'system'; note?: string }[];
  live?: boolean;
};

const COMMON_SCENARIOS =
  'Клиент открывает меню, добавляет напиток в корзину, оплачивает через мост «Оплата».\nКлиент отменяет заказ до приготовления.\nКлиент смотрит историю заказов.';

const seeds: SubSeed[] = [
  {
    id: 'SUB-1024',
    appName: 'Coffee Go',
    partnerName: 'ТОО «Coffee Go Kazakhstan»',
    partnerContact: 'partner@coffee-go.demo',
    category: 'food',
    description: 'Заказ кофе навынос с оплатой картой BCC и бонусами.',
    sourceType: 'h5',
    h5Url: 'https://coffee-go.demo/app',
    ownership: { method: 'file', token: 'pf-demo-7f3a91', verified: true, verifiedAt: ago(30) },
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth', 'geo'],
    testClients: [
      { label: 'A', login: 'demo-client-a@coffee-go.demo', hasPassword: true },
      { label: 'B', login: 'demo-client-b@coffee-go.demo', hasPassword: true },
    ],
    scenarios: COMMON_SCENARIOS,
    status: 'in_review',
    runs: [
      { id: 'RUN-101', version: '1.0.1', keep: ['F-1', 'F-2', 'F-4', 'F-5', 'F-7', 'F-8', 'F-9', 'F-10', 'F-11', 'F-X1', 'F-X2'], hoursAgo: 52, changelog: 'Первая подача' },
      { id: 'RUN-102', version: '1.0.2', keep: ['F-1', 'F-2', 'F-4', 'F-5', 'F-7', 'F-8', 'F-9', 'F-10', 'F-11', 'F-X1', 'F-X2'], hoursAgo: 28, changelog: 'Исправлены тексты в меню' },
      { id: 'RUN-103', version: '1.0.3', keep: demoRun.findings.map((f) => f.id), hoursAgo: 2.3, changelog: 'Переход на HTTPS, сохранение корзины после отмены, новый экран оплаты' },
    ],
    history: [
      { hoursAgo: 52, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.0.1' },
      { hoursAgo: 51.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: не готово к публикации' },
      { hoursAgo: 46, status: 'changes_requested', actor: 'reviewer', note: 'Возврат на доработку: IDOR, ПДн в журнале, HTTP. Срок — 14 дней' },
      { hoursAgo: 28, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.0.2' },
      { hoursAgo: 27.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: не готово к публикации' },
      { hoursAgo: 25, status: 'changes_requested', actor: 'reviewer', note: 'Повторный возврат: критичные находки не исправлены' },
      { hoursAgo: 2.3, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.0.3' },
      { hoursAgo: 2.28, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: не готово к публикации' },
    ],
  },
  {
    id: 'SUB-1031',
    appName: 'Tumar Travel',
    partnerName: 'ТОО «Tumar Travel Demo»',
    partnerContact: 'apps@tumar-travel.demo',
    category: 'travel',
    description: 'Бронирование туров по Казахстану с оплатой в рассрочку.',
    sourceType: 'mpaas',
    mpaasAppId: '2026120500000031',
    packageSizeMb: 3.4,
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth', 'share'],
    testClients: [
      { label: 'A', login: 'demo-a@tumar-travel.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@tumar-travel.demo', hasPassword: true },
    ],
    scenarios: 'Клиент выбирает тур, бронирует и оплачивает.\nКлиент делится туром с другом.',
    status: 'in_review',
    runs: [{ id: 'RUN-111', version: '2.1.0', keep: ['F-4', 'F-7', 'F-9', 'F-10'], hoursAgo: 5.5 }],
    history: [
      { hoursAgo: 5.5, status: 'auto_check', actor: 'partner', note: 'Подана версия 2.1.0' },
      { hoursAgo: 5.48, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: можно публиковать с замечаниями' },
    ],
  },
  {
    id: 'SUB-1033',
    appName: 'Kitap Demo',
    partnerName: 'ТОО «Kitap Demo Store»',
    partnerContact: 'dev@kitap.demo',
    category: 'shopping',
    description: 'Магазин электронных и бумажных книг.',
    sourceType: 'h5',
    h5Url: 'https://kitap.demo/mini',
    ownership: { method: 'dns', token: 'pf-demo-1c2d3e', verified: true, verifiedAt: ago(80) },
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth'],
    testClients: [
      { label: 'A', login: 'demo-a@kitap.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@kitap.demo', hasPassword: true },
    ],
    scenarios: 'Клиент находит книгу, покупает и скачивает.',
    status: 'in_review',
    runs: [{ id: 'RUN-121', version: '2.1.0', keep: ['F-11'], hoursAgo: 26 }],
    history: [
      { hoursAgo: 26, status: 'auto_check', actor: 'partner', note: 'Подана версия 2.1.0' },
      { hoursAgo: 25.98, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: готово к публикации' },
    ],
  },
  {
    id: 'SUB-1035',
    appName: 'Fitness Demo',
    partnerName: 'ИП «Fitness Demo»',
    partnerContact: 'hello@fitness.demo',
    category: 'services',
    description: 'Абонементы в фитнес-клубы и запись на тренировки.',
    sourceType: 'mpaas',
    mpaasAppId: '2026120500000035',
    packageSizeMb: 2.1,
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth', 'geo', 'notifications'],
    testClients: [
      { label: 'A', login: 'demo-a@fitness.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@fitness.demo', hasPassword: true },
    ],
    scenarios: 'Клиент покупает абонемент и записывается на тренировку.',
    status: 'auto_check',
    live: true,
    runs: [{ id: 'RUN-131', version: '1.4.0', keep: ['F-8', 'F-9', 'F-10'], hoursAgo: 0.02 }],
    history: [{ hoursAgo: 0.02, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.4.0' }],
  },
  {
    id: 'SUB-1019',
    appName: 'Qala Parking',
    partnerName: 'ТОО «Qala Parking Demo»',
    partnerContact: 'it@qala-parking.demo',
    category: 'services',
    description: 'Оплата городских парковок.',
    sourceType: 'h5',
    h5Url: 'https://qala-parking.demo',
    ownership: { method: 'file', token: 'pf-demo-9a8b7c', verified: true, verifiedAt: ago(100) },
    platforms: ['ios', 'android'],
    permissions: ['payment', 'geo'],
    testClients: [
      { label: 'A', login: 'demo-a@qala-parking.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@qala-parking.demo', hasPassword: true },
    ],
    scenarios: 'Клиент выбирает зону и оплачивает час парковки.',
    status: 'changes_requested',
    runs: [{ id: 'RUN-141', version: '1.2.0', keep: ['F-2', 'F-5', 'F-8'], hoursAgo: 70 }],
    history: [
      { hoursAgo: 70, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.2.0' },
      { hoursAgo: 69.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: не готово к публикации' },
      { hoursAgo: 60, status: 'changes_requested', actor: 'reviewer', note: 'Возврат на доработку' },
    ],
  },
  {
    id: 'SUB-1012',
    appName: 'Dala Market',
    partnerName: 'ТОО «Dala Market Demo»',
    partnerContact: 'partners@dala.demo',
    category: 'shopping',
    description: 'Фермерские продукты с доставкой.',
    sourceType: 'mpaas',
    mpaasAppId: '2026120500000012',
    packageSizeMb: 3.9,
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth', 'geo'],
    testClients: [
      { label: 'A', login: 'demo-a@dala.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@dala.demo', hasPassword: true },
    ],
    scenarios: 'Клиент собирает корзину и оплачивает доставку.',
    status: 'approved',
    runs: [{ id: 'RUN-151', version: '3.0.1', keep: ['F-6', 'F-9'], hoursAgo: 96 }],
    history: [
      { hoursAgo: 96, status: 'auto_check', actor: 'partner', note: 'Подана версия 3.0.1' },
      { hoursAgo: 95.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: можно публиковать с замечаниями' },
      { hoursAgo: 90, status: 'approved', actor: 'reviewer', note: 'Одобрено с принятием риска по 1 высокой находке' },
    ],
  },
  {
    id: 'SUB-1008',
    appName: 'Shina Service',
    partnerName: 'ТОО «Shina Service Demo»',
    partnerContact: 'apps@shina.demo',
    category: 'services',
    description: 'Запись на шиномонтаж и оплата услуг.',
    sourceType: 'h5',
    h5Url: 'https://shina.demo/app',
    ownership: { method: 'dns', token: 'pf-demo-4e5f6a', verified: true, verifiedAt: ago(200) },
    platforms: ['ios', 'android'],
    permissions: ['payment', 'geo'],
    testClients: [
      { label: 'A', login: 'demo-a@shina.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@shina.demo', hasPassword: true },
    ],
    scenarios: 'Клиент выбирает время и оплачивает запись.',
    status: 'published',
    runs: [{ id: 'RUN-161', version: '1.0.0', keep: [], hoursAgo: 150 }],
    history: [
      { hoursAgo: 150, status: 'auto_check', actor: 'partner', note: 'Подана версия 1.0.0' },
      { hoursAgo: 149.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: готово к публикации' },
      { hoursAgo: 140, status: 'approved', actor: 'reviewer' },
      { hoursAgo: 120, status: 'published', actor: 'system', note: 'Опубликовано в супераппе' },
    ],
  },
  {
    id: 'SUB-1005',
    appName: 'Lucky Spin',
    partnerName: 'ТОО «Lucky Spin Demo»',
    partnerContact: 'admin@lucky-spin.demo',
    category: 'entertainment',
    description: 'Розыгрыши призов за платные «вращения».',
    sourceType: 'h5',
    h5Url: 'https://lucky-spin.demo',
    ownership: { method: 'file', token: 'pf-demo-0b0b0b', verified: true, verifiedAt: ago(130) },
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth'],
    testClients: [
      { label: 'A', login: 'demo-a@lucky-spin.demo', hasPassword: true },
      { label: 'B', login: 'demo-b@lucky-spin.demo', hasPassword: true },
    ],
    scenarios: 'Клиент покупает вращения и получает приз.',
    status: 'rejected',
    runs: [{ id: 'RUN-171', version: '0.9.0', keep: ['F-1', 'F-3'], hoursAgo: 125 }],
    history: [
      { hoursAgo: 125, status: 'auto_check', actor: 'partner', note: 'Подана версия 0.9.0' },
      { hoursAgo: 124.9, status: 'in_review', actor: 'system', note: 'Автопроверка завершена: не готово к публикации' },
      { hoursAgo: 110, status: 'rejected', actor: 'reviewer', note: 'Отклонено: запрещённый контент или услуги' },
    ],
  },
];

export function createDemoStore(): DemoStore {
  const runs: CheckRun[] = [];
  const liveRuns: Record<string, number> = {};
  const submissions: Submission[] = seeds.map((s) => {
    const { runs: runSeeds, history, live, ...rest } = s;
    runSeeds.forEach((r, i) => {
      runs.push(deriveRun({
        id: r.id, submissionId: s.id, number: i + 1, version: r.version, keep: r.keep,
        startedAt: ago(r.hoursAgo), appLabel: s.appName,
      }));
    });
    if (live) liveRuns[runSeeds[runSeeds.length - 1].id] = 0;
    const lastRun = runSeeds[runSeeds.length - 1];
    const sub: Submission = {
      ...rest,
      versions: runSeeds.map((r) => ({ version: r.version, submittedAt: ago(r.hoursAgo), changelog: r.changelog, runId: r.id })),
      history: history.map((h) => ({ at: ago(h.hoursAgo), status: h.status, actor: h.actor, note: h.note })),
      createdAt: ago(runSeeds[0].hoursAgo + 1),
      updatedAt: ago(history[history.length - 1].hoursAgo),
    };
    const lastRunId = lastRun.id;
    if (s.status === 'changes_requested') {
      sub.decision = {
        outcome: 'changes_requested', reviewer: 'Демо Проверяющий (ИБ)', decidedAt: ago(60), runId: lastRunId,
        comment: 'Исправьте утечку ПДн в журнале и обработку отказа оплаты. Отчёт с доказательствами — в карточке заявки.',
        internalNote: 'Партнёр быстро реагирует, приоритет — ПДн.', acceptedRisks: [], resubmitDeadline: addDaysIso(-60, 14),
      };
    } else if (s.status === 'approved') {
      sub.decision = {
        outcome: 'approved', reviewer: 'Демо Проверяющий (QA)', decidedAt: ago(90), runId: lastRunId,
        comment: 'Одобрено. Исправьте таймаут оплаты до указанного срока.',
        acceptedRisks: [{ findingId: 'F-6', justification: 'Таймаут возникает только при недоступности шлюза; клиент может повторить оплату. Риск принят на 30 дней.', fixDeadline: addDaysIso(-90, 30) }],
      };
    } else if (s.status === 'published') {
      sub.decision = { outcome: 'approved', reviewer: 'Демо Проверяющий (ИБ)', decidedAt: ago(140), runId: lastRunId, comment: 'Замечаний нет.', acceptedRisks: [] };
    } else if (s.status === 'rejected') {
      sub.decision = {
        outcome: 'rejected', reviewer: 'Демо Проверяющий (ИБ)', decidedAt: ago(110), runId: lastRunId,
        comment: 'Платные розыгрыши не допускаются к размещению в супераппе BCC.', reasonCode: 'PROHIBITED_CONTENT',
        internalNote: 'Механика лотереи без лицензии.', acceptedRisks: [],
      };
    }
    return sub;
  });
  return { submissions, runs, liveRuns };
}

/** ISO-дата через days дней от момента (now + offsetHours). */
function addDaysIso(offsetHours: number, days: number): string {
  return new Date(NOW + offsetHours * H + days * 86_400_000).toISOString().slice(0, 10);
}
