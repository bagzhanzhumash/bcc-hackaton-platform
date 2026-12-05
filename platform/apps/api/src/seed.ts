/**
 * Сидовые данные (демо). Даты — относительно текущего времени сервера.
 * Первые три заявки принадлежат DEMO_PARTNER. SUB-1006 стоит в auto_check — её прогон запускается вживую при старте.
 * Все данные демонстрационные: домены *.demo.bcc.kz, логины demo-*, без реальных ПДн.
 * ИБ во всех прогонах — ответы SecGate (issue #18): записи реальных сканов из providers/secgate/recordings,
 * выбор записи по заявке — providers/secgate/select.ts (таблица в apps/api/README.md). Мок ИБ в сиде не используется.
 * QA — мок по профилю; SUB-1008 «BCC Hackathon Starter» — реальный прогон QA-сервиса Диаса (QA_DIR, issue #13);
 * если каталог QA недоступен, заявка пропускается с предупреждением.
 */
import type { CheckRun, ReviewDecision, StatusEvent, Submission } from '@preflight/shared';
import { DEMO_PARTNER, VERDICT_LABEL } from '@preflight/shared';
import { addDays, ago, iso, isoDate } from './lib/util.js';
import { simulateQaCompleted } from './providers/mock/index.js';
import { simulateQaImportCompleted, tryLoadQaRun, type QaRunData } from './providers/preflightQa/index.js';
import { simulateSecgateCompleted } from './providers/secgate/index.js';
import { SEED_PROFILES, type FindingProfile } from './providers/mock/profiles.js';
import { bySeverity, computeCounts, computeVerdict } from './services/verdict.js';
import { SEED_VERSION, hashPassword, type DbShape } from './store.js';

const REVIEWER = 'Проверяющий BCC (демо)';

function makeRun(sub: Submission, version: string, number: number, startedAt: number, profile: FindingProfile): CheckRun {
  const id = `RUN-${sub.id.replace(/^SUB-/, '')}-${number}`;
  const ctx = { runId: id, runNumber: number, startedAt: new Date(startedAt), isResubmission: false };
  const { qa, totalMs: qaMs } = simulateQaCompleted(sub, version, ctx, profile);
  const { status: security, totalMs: secMs } = simulateSecgateCompleted(sub, version, id, startedAt);
  const totalMs = Math.max(qaMs, secMs);
  const checks = [...security.checks, ...qa.checks];
  const findings = [...security.findings, ...qa.findings].sort(bySeverity);
  const progress = [security.progress, qa.progress];
  return {
    id,
    submissionId: sub.id,
    number,
    version,
    state: 'done',
    startedAt: iso(startedAt),
    finishedAt: iso(startedAt + totalMs),
    progress,
    checks,
    findings,
    verdict: computeVerdict(findings, checks, progress, sub.permissions),
    counts: computeCounts(checks, findings),
    timeline: [...security.timeline, ...qa.timeline].sort((a, b) => a.at.localeCompare(b.at)),
  };
}

const ev = (at: number, status: StatusEvent['status'], actor: StatusEvent['actor'], note?: string): StatusEvent => ({ at: iso(at), status, actor, note });

function base(p: Partial<Submission> & Pick<Submission, 'id' | 'appName' | 'partnerName'>): Submission {
  return {
    partnerContact: 'partner@example.demo',
    category: 'other',
    description: '',
    sourceType: 'h5',
    platforms: ['ios', 'android'],
    permissions: ['auth', 'payment'],
    testClients: [
      { label: 'A', login: 'demo-client-a', hasPassword: true },
      { label: 'B', login: 'demo-client-b', hasPassword: true },
    ],
    scenarios: '',
    status: 'draft',
    versions: [],
    history: [],
    createdAt: '',
    updatedAt: '',
    ...p,
  };
}

function finish(sub: Submission): Submission {
  sub.createdAt = sub.history[0]?.at ?? iso(Date.now());
  sub.updatedAt = sub.history.at(-1)?.at ?? sub.createdAt;
  return sub;
}

/** Сценарии словами для SUB-1008 — кратко из scenarios.json прогона QA: по одному сценарию каждой темы. */
function starterScenarios(qa: QaRunData): string {
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const sc of qa.scenarios) {
    const prefix = sc.id.split('-')[0];
    if (seen.has(prefix)) continue;
    seen.add(prefix);
    picked.push(sc.title);
  }
  const total = qa.scenarios.length || qa.report.counts?.scenarios || qa.report.results.length;
  return [...picked.slice(0, 12), `…и другие — всего сценариев в прогоне QA: ${total}.`].join('\n');
}

/** SUB-1008 «BCC Hackathon Starter»: прогон завершён с реальными данными QA Диаса + запись SecGate hackathon-starter. */
function starterSubmission(qa: QaRunData, now: number): { sub: Submission; run: CheckRun } {
  const s = base({
    id: 'SUB-1008',
    appName: 'BCC Hackathon Starter',
    partnerName: 'Организаторы хакатона BCC',
    partnerContact: 'starter@hackathon.demo',
    category: 'services',
    description:
      'Стартовый шаблон мини-приложения хакатона BCC: оплата, счёт в ресторане, корзина и каталог партнёров, AI-помощник, мосты платформы и согласия. ' +
      `Проверен реальным прогоном QA-сервиса (${qa.runId}) в симуляторе BCCGalaxy на профилях iOS и Android.`,
    sourceType: 'mpaas',
    mpaasAppId: 'bcc-hackathon-starter',
    packageSizeMb: 3.8,
    platforms: ['ios', 'android'],
    permissions: ['payment', 'auth', 'share', 'geo'],
    scenarios: starterScenarios(qa),
  });
  const version = '1.0.0';
  const id = 'RUN-1008-1';
  const generated = Date.parse(qa.report.generatedAt ?? '');
  // Время прогона — реальное время отчёта QA (если оно в будущем относительно часов сервера — час назад).
  const finishedQa = Number.isFinite(generated) && generated < now ? generated : ago({ hours: 1 }, now);
  const probe = simulateQaImportCompleted(qa, id, 0);
  const startedAt = finishedQa - probe.totalMs;
  const { status: qaStatus } = simulateQaImportCompleted(qa, id, startedAt);
  const { status: security, totalMs: secMs } = simulateSecgateCompleted(s, version, id, startedAt);
  const checks = [...security.checks, ...qaStatus.checks];
  const findings = [...security.findings, ...qaStatus.findings].sort(bySeverity);
  const progress = [security.progress, qaStatus.progress];
  const run: CheckRun = {
    id,
    submissionId: s.id,
    number: 1,
    version,
    state: 'done',
    startedAt: iso(startedAt),
    finishedAt: iso(startedAt + Math.max(probe.totalMs, secMs)),
    progress,
    checks,
    findings,
    verdict: computeVerdict(findings, checks, progress, s.permissions),
    counts: computeCounts(checks, findings),
    timeline: [...security.timeline, ...qaStatus.timeline].sort((a, b) => a.at.localeCompare(b.at)),
  };
  const submittedAt = startedAt - 60_000;
  s.versions = [{ version, submittedAt: iso(submittedAt), changelog: 'Первая версия стартового шаблона для супераппа BCC.', runId: id }];
  s.history = [
    ev(submittedAt - 20 * 60_000, 'draft', 'partner', 'Черновик заявки создан'),
    ev(submittedAt, 'auto_check', 'partner', `Заявка подана: версия ${version}`),
    ev(Date.parse(run.finishedAt!), 'in_review', 'system', `Автопроверка №1 завершена: ${VERDICT_LABEL[run.verdict!]}`),
  ];
  s.status = 'in_review';
  return { sub: finish(s), run };
}

const doneAt = (run: CheckRun) => Date.parse(run.finishedAt!);
const autoDone = (run: CheckRun) => ev(doneAt(run), 'in_review', 'system', `Автопроверка №${run.number} завершена: ${VERDICT_LABEL[run.verdict!]}`);

export function buildSeed(now = Date.now()): DbShape {
  const submissions: Submission[] = [];
  const runs: CheckRun[] = [];

  // ── SUB-1001 «Coffee Go» 1.0.3 — на ревью, прогон №7 blocked (полный набор), прогон №6 по 1.0.2 ──
  {
    const s = base({
      id: 'SUB-1001',
      appName: 'Coffee Go',
      partnerName: DEMO_PARTNER,
      partnerContact: 'release@coffee-go.demo',
      category: 'food',
      description: 'Заказ кофе и выпечки навынос в кофейнях сети: меню, корзина, оплата через BCC, история заказов. Демо-приложение.',
      h5Url: 'https://coffee-go.demo.bcc.kz',
      ownership: { method: 'file', token: 'PF-7K2Q-M9XD', verified: true, verifiedAt: iso(ago({ days: 3, hours: 1 }, now)) },
      permissions: ['auth', 'payment', 'geo'],
      scenarios: 'Войти через BCC; выбрать напиток и выпечку; оплатить заказ; отменить неоплаченный заказ; посмотреть историю заказов.',
    });
    const t6 = ago({ days: 3 }, now);
    const t7 = ago({ hours: 5 }, now);
    const r6 = makeRun(s, '1.0.2', 6, t6 + 30_000, SEED_PROFILES.coffeeOld);
    const r7 = makeRun(s, '1.0.3', 7, t7 + 30_000, SEED_PROFILES.coffeeFull);
    s.versions = [
      { version: '1.0.2', submittedAt: iso(t6), changelog: 'Новое меню сезонных напитков, оплата через BCC.', runId: r6.id },
      { version: '1.0.3', submittedAt: iso(t7), changelog: 'Перевели запросы меню на HTTPS, обновили экран корзины.', runId: r7.id },
    ];
    s.history = [
      ev(ago({ days: 3, hours: 2 }, now), 'draft', 'partner', 'Черновик заявки создан'),
      ev(t6, 'auto_check', 'partner', 'Заявка подана: версия 1.0.2'),
      autoDone(r6),
      ev(ago({ days: 2, hours: 4 }, now), 'changes_requested', 'reviewer', 'Возвращена на доработку: ключ API в коде мини-приложения, данные уходят на незаявленный домен аналитики, телефон клиента пишется в журнал.'),
      ev(t7, 'auto_check', 'partner', 'Подана версия 1.0.3: Перевели запросы меню на HTTPS, обновили экран корзины.'),
      autoDone(r7),
    ];
    s.status = 'in_review';
    submissions.push(finish(s));
    runs.push(r6, r7);
  }

  // ── SUB-1002 «Coffee Go Бизнес-ланч» 2.0.0 (mPaaS) — на доработке ──
  {
    const s = base({
      id: 'SUB-1002',
      appName: 'Coffee Go Бизнес-ланч',
      partnerName: DEMO_PARTNER,
      partnerContact: 'release@coffee-go.demo',
      category: 'food',
      description: 'Предзаказ бизнес-ланчей с доставкой в офис к выбранному времени. Демо-приложение.',
      sourceType: 'mpaas',
      mpaasAppId: 'MPAAS-DEMO-LUNCH-2001',
      packageSizeMb: 4.6,
      scenarios: 'Войти через BCC; выбрать ланч на завтра; оплатить; изменить время доставки.',
    });
    const t = ago({ days: 1, hours: 6 }, now);
    const r = makeRun(s, '2.0.0', 1, t + 20_000, SEED_PROFILES.lunch);
    s.versions = [{ version: '2.0.0', submittedAt: iso(t), changelog: 'Первая версия для супераппа BCC.', runId: r.id }];
    const decidedAt = ago({ days: 1, hours: 2 }, now);
    const comment =
      'Секретный ключ API лежит в коде мини-приложения — это блокер. Также запросы уходят на домен аналитики, которого нет в заявке, а статус «платёж в обработке» показывается как ошибка. Исправьте и подайте новую версию до срока.';
    const decision: ReviewDecision = {
      outcome: 'changes_requested',
      reviewer: REVIEWER,
      decidedAt: iso(decidedAt),
      runId: r.id,
      comment,
      internalNote: 'Партнёр обещал перенести ключ на сервер к следующему релизу. При повторе SecGate MA-SEC-001 — рассмотреть REPEATED_CRITICAL.',
      acceptedRisks: [],
      resubmitDeadline: isoDate(addDays(now, 6)),
    };
    s.decision = decision;
    s.history = [
      ev(ago({ days: 1, hours: 8 }, now), 'draft', 'partner', 'Черновик заявки создан'),
      ev(t, 'auto_check', 'partner', 'Заявка подана: версия 2.0.0'),
      autoDone(r),
      ev(decidedAt, 'changes_requested', 'reviewer', `Возвращена на доработку: ${comment}`),
    ];
    s.status = 'changes_requested';
    submissions.push(finish(s));
    runs.push(r);
  }

  // ── SUB-1003 «Coffee Go Подписка» 1.1.0 — опубликована с одним принятым риском ──
  {
    const s = base({
      id: 'SUB-1003',
      appName: 'Coffee Go Подписка',
      partnerName: DEMO_PARTNER,
      partnerContact: 'release@coffee-go.demo',
      category: 'food',
      description: 'Подписка «30 чашек в месяц»: оформление, продление и пауза подписки. Демо-приложение.',
      h5Url: 'https://subscribe.coffee-go.demo.bcc.kz',
      ownership: { method: 'dns', token: 'PF-3HCW-8ZRT', verified: true, verifiedAt: iso(ago({ days: 7 }, now)) },
      scenarios: 'Войти через BCC; оформить подписку; поставить на паузу; возобновить.',
    });
    const t = ago({ days: 6, hours: 3 }, now);
    const r = makeRun(s, '1.1.0', 1, t + 25_000, SEED_PROFILES.subscription);
    s.versions = [{ version: '1.1.0', submittedAt: iso(t), changelog: 'Пауза подписки, новый экран оплаты.', runId: r.id }];
    const high = r.findings.find((f) => f.severity === 'high')!;
    const decidedAt = ago({ days: 5, hours: 5 }, now);
    s.decision = {
      outcome: 'approved',
      reviewer: REVIEWER,
      decidedAt: iso(decidedAt),
      runId: r.id,
      comment: 'Одобрено. Переведите служебный запрос с HTTP на HTTPS до указанного срока.',
      internalNote: 'Риск перехвата низкий: по HTTP уходит служебный запрос без ПДн и токенов (SecGate MA-NET-001), партнёр переведёт его на HTTPS.',
      acceptedRisks: [
        { findingId: high.id, justification: 'По HTTP уходит только служебный запрос без персональных данных; партнёр переведёт его на HTTPS в течение месяца.', fixDeadline: isoDate(addDays(now, 22)) },
      ],
    };
    s.history = [
      ev(ago({ days: 7, hours: 1 }, now), 'draft', 'partner', 'Черновик заявки создан'),
      ev(t, 'auto_check', 'partner', 'Заявка подана: версия 1.1.0'),
      autoDone(r),
      ev(decidedAt, 'approved', 'reviewer', 'Одобрена с принятым риском (1): Переведите служебный запрос с HTTP на HTTPS до указанного срока.'),
      ev(ago({ days: 4, hours: 20 }, now), 'published', 'partner', 'Опубликована в суперапп BCC'),
    ];
    s.status = 'published';
    submissions.push(finish(s));
    runs.push(r);
  }

  // ── SUB-1004 «Kino.kz Билеты» 3.2.1 — на ревью, ready_with_warnings ──
  {
    const s = base({
      id: 'SUB-1004',
      appName: 'Kino.kz Билеты',
      partnerName: 'ТОО «Kino Group»',
      partnerContact: 'miniapp@kino.demo',
      category: 'entertainment',
      description: 'Афиша кинотеатров, выбор мест и покупка билетов. Демо-данные.',
      h5Url: 'https://tickets.kino.demo.bcc.kz',
      ownership: { method: 'file', token: 'PF-KN4V-2Q7M', verified: true, verifiedAt: iso(ago({ hours: 3 }, now)) },
      permissions: ['auth', 'payment', 'share'],
      scenarios: 'Выбрать фильм и сеанс; выбрать места; оплатить; поделиться билетом.',
    });
    const t = ago({ hours: 2, minutes: 10 }, now);
    const r = makeRun(s, '3.2.1', 1, t + 15_000, SEED_PROFILES.kino);
    s.versions = [{ version: '3.2.1', submittedAt: iso(t), changelog: 'Выбор мест на схеме зала, билеты в «Поделиться».', runId: r.id }];
    s.history = [ev(ago({ hours: 2, minutes: 40 }, now), 'draft', 'partner', 'Черновик заявки создан'), ev(t, 'auto_check', 'partner', 'Заявка подана: версия 3.2.1'), autoDone(r)];
    s.status = 'in_review';
    submissions.push(finish(s));
    runs.push(r);
  }

  // ── SUB-1005 «TaxiGo» 1.4.0 — на ревью, ready (чисто) ──
  {
    const s = base({
      id: 'SUB-1005',
      appName: 'TaxiGo',
      partnerName: 'ТОО «TaxiGo»',
      partnerContact: 'dev@taxigo.demo',
      category: 'travel',
      description: 'Заказ такси по городу с оплатой через BCC. Демо-данные.',
      sourceType: 'mpaas',
      mpaasAppId: 'MPAAS-DEMO-TAXI-1400',
      packageSizeMb: 2.3,
      permissions: ['auth', 'payment', 'geo'],
      scenarios: 'Определить адрес подачи по геопозиции; заказать такси; оплатить поездку; оценить водителя.',
    });
    const t = ago({ days: 1, hours: 1 }, now);
    const r = makeRun(s, '1.4.0', 1, t + 18_000, SEED_PROFILES.clean);
    s.versions = [{ version: '1.4.0', submittedAt: iso(t), changelog: 'Оплата поездки через BCC.', runId: r.id }];
    s.history = [ev(ago({ days: 1, hours: 3 }, now), 'draft', 'partner', 'Черновик заявки создан'), ev(t, 'auto_check', 'partner', 'Заявка подана: версия 1.4.0'), autoDone(r)];
    s.status = 'in_review';
    submissions.push(finish(s));
    runs.push(r);
  }

  // ── SUB-1006 «Аптека Плюс» 1.0.0 — автопроверка идёт вживую (прогон стартует при запуске сервера) ──
  {
    const s = base({
      id: 'SUB-1006',
      appName: 'Аптека Плюс',
      partnerName: 'ТОО «Аптека Плюс»',
      partnerContact: 'it@apteka-plus.demo',
      category: 'shopping',
      description: 'Поиск лекарств в аптеках рядом, бронирование и оплата. Демо-данные.',
      h5Url: 'https://apteka-plus.demo.bcc.kz',
      ownership: { method: 'file', token: 'PF-AP9X-4LZE', verified: true, verifiedAt: iso(ago({ minutes: 12 }, now)) },
      permissions: ['auth', 'payment', 'geo'],
      scenarios: 'Найти лекарство; выбрать аптеку рядом; забронировать и оплатить; отменить бронь.',
    });
    const t = ago({ minutes: 1 }, now);
    s.versions = [{ version: '1.0.0', submittedAt: iso(t), changelog: 'Первая версия.' }];
    s.history = [ev(ago({ minutes: 15 }, now), 'draft', 'partner', 'Черновик заявки создан'), ev(t, 'auto_check', 'partner', 'Заявка подана: версия 1.0.0')];
    s.status = 'auto_check';
    submissions.push(finish(s));
  }

  // ── SUB-1007 «QuickLoan» 0.9.0 — отклонена (UNLICENSED_ACTIVITY) ──
  {
    const s = base({
      id: 'SUB-1007',
      appName: 'QuickLoan',
      partnerName: 'ТОО «Быстрые деньги»',
      partnerContact: 'apply@quickloan.demo',
      category: 'finance',
      description: 'Онлайн-займы до зарплаты за 5 минут. Демо-данные.',
      h5Url: 'https://quickloan.demo.bcc.kz',
      ownership: { method: 'file', token: 'PF-QL2M-7TND', verified: true, verifiedAt: iso(ago({ days: 6 }, now)) },
      scenarios: 'Подать заявку на заём; получить деньги на карту; погасить заём.',
    });
    const t = ago({ days: 5, hours: 6 }, now);
    const r = makeRun(s, '0.9.0', 1, t + 20_000, SEED_PROFILES.quickloan);
    s.versions = [{ version: '0.9.0', submittedAt: iso(t), runId: r.id }];
    const decidedAt = ago({ days: 5 }, now);
    s.decision = {
      outcome: 'rejected',
      reviewer: REVIEWER,
      decidedAt: iso(decidedAt),
      runId: r.id,
      comment: 'Выдача займов требует лицензии АРРФР, которая не подтверждена. Повторная подача возможна новой заявкой после получения лицензии и согласования с менеджером партнёрской программы.',
      internalNote: 'Совокупность критичных находок SecGate (сессия по bankUserId из запроса, SQL-инъекция, ключ в коде) и отсутствие лицензии. Передано в антифрод (демо).',
      acceptedRisks: [],
      reasonCode: 'UNLICENSED_ACTIVITY',
    };
    s.history = [
      ev(ago({ days: 5, hours: 7 }, now), 'draft', 'partner', 'Черновик заявки создан'),
      ev(t, 'auto_check', 'partner', 'Заявка подана: версия 0.9.0'),
      autoDone(r),
      ev(decidedAt, 'rejected', 'reviewer', 'Отклонена: Деятельность требует лицензии, которой нет'),
    ];
    s.status = 'rejected';
    submissions.push(finish(s));
    runs.push(r);
  }

  // ── SUB-1008 «BCC Hackathon Starter» 1.0.0 (mPaaS) — на ревью, реальный прогон QA Диаса ──
  {
    const { data: qa, error } = tryLoadQaRun();
    if (qa) {
      const { sub, run } = starterSubmission(qa, now);
      submissions.push(sub);
      runs.push(run);
    } else {
      console.warn(`[seed] SUB-1008 «BCC Hackathon Starter» пропущена: прогон QA недоступен — ${error}`);
    }
  }

  // Пароли тестовых клиентов сида — только хэш (демо-пароль не хранится открытым текстом).
  const demoHash = hashPassword('demo-password');
  const secrets: DbShape['secrets'] = Object.fromEntries(submissions.map((s) => [s.id, { A: demoHash, B: demoHash }]));

  return { schema: 1, seedVersion: SEED_VERSION, seq: 1008, submissions, runs, secrets };
}
