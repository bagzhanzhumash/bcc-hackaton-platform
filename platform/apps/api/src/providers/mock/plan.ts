/**
 * Детерминированный план мок-прогона и симуляция его состояния во времени.
 *
 * План — последовательность шагов (по одной проверке за раз на сервис) со смещениями start/end в мс.
 * Симуляция по прошедшему времени даёт ServiceProgress, CheckResult[], Finding[] и timeline.
 * ИБ частично ждёт QA: изоляция клиентов (SEC-012…014) и SEC-016 стартуют после того,
 * как агент «Новичок» прошёл сценарий клиентом A (конец QA-013 в первом профиле).
 */
import type { CheckResult, Finding, Platform, ServiceKind, ServiceProgress, Submission } from '@preflight/shared';
import { PERMISSION_LABEL, SEVERITY_LABEL } from '@preflight/shared';
import { CHECK_CATALOG, getCatalogCheck, type CatalogCheck } from '../../catalog/checks.js';
import { iso, PLATFORM_LABEL, seededRandom } from '../../lib/util.js';
import type { ProviderStartContext, ProviderStatus, TimelineEntry } from '../types.js';
import { selectProfile, type FailSpec, type FindingProfile } from './profiles.js';

export interface PlanStep {
  resultId: string;
  check: CatalogCheck;
  platform?: Platform;
  start: number;
  end: number;
  outcome: 'passed' | 'failed' | 'skipped';
  skipReason?: string;
  findingId?: string;
  activity: string;
}

export interface ServicePlan {
  service: ServiceKind;
  steps: PlanStep[];
  waits: { start: number; end: number; message: string; doneMessage: string }[];
  findings: Map<string, Finding>;
  totalMs: number;
}

const SEC_STATIC = ['SEC-001', 'SEC-002', 'SEC-003', 'SEC-005', 'SEC-020', 'SEC-024', 'SEC-025'];
const SEC_ISOLATION = ['SEC-012', 'SEC-013', 'SEC-014', 'SEC-016'];
const QA_ORDER = [
  'QA-001', 'QA-002', 'QA-003', 'QA-013', // вход → «Новичок» оплачивает и проходит сценарий
  'QA-004', 'QA-005', 'QA-006', 'QA-007', 'QA-008', // оплата: все исходы
  'QA-014', 'QA-015', // персоны
  'QA-009', 'QA-010', 'QA-011', 'QA-012', // гео/файлы/share
  'QA-016', 'QA-017', 'QA-018', 'QA-019', 'QA-020', 'QA-021', 'QA-022', 'QA-023', 'QA-024', 'QA-025', 'QA-026',
];
/** Шаг QA, после которого у ИБ есть заказ клиента A. */
const ORDER_READY_CHECK = 'QA-013';

export const WAIT_MESSAGE = 'Безопасность ждёт агентов: нужен заказ клиента A от агента «Новичок»';

interface DraftStep extends Omit<PlanStep, 'start' | 'end'> {
  weight: number;
}

function sortedPlatforms(sub: Submission): Platform[] {
  const order: Platform[] = ['ios', 'android'];
  const list = order.filter((p) => sub.platforms.includes(p));
  return list.length ? list : order;
}

function buildFinding(spec: FailSpec, check: CatalogCheck, platforms: Platform[], sub: Submission, runId: string): Finding {
  const firstActivity = check.activity;
  return {
    id: `${runId}-${check.id}`,
    checkId: check.id,
    service: check.service,
    severity: spec.severity ?? check.defaultSeverity,
    title: check.partnerTitle,
    description: spec.description ?? check.description,
    impact: check.impact,
    platforms,
    persona: spec.persona,
    evidence: spec.evidence ?? defaultEvidence(check, platforms),
    reproSteps: spec.reproSteps ?? [
      `Открыть «${sub.appName}» в профиле ${platforms.map((p) => PLATFORM_LABEL[p]).join(' и ')} под тестовым клиентом A.`,
      `${firstActivity}.`,
      `Ожидается корректное поведение. Фактически: ${check.partnerTitle.toLowerCase()}.`,
    ],
    codeLocation: spec.codeLocation,
    recommendation: check.recommendation,
    guidelineRef: check.guidelineRef,
    internalNote: spec.internalNote ?? check.internalNote,
  };
}

function defaultEvidence(check: CatalogCheck, platforms: Platform[]): Finding['evidence'] {
  const kind = check.evidenceKinds.find((k) => k === 'log' || k === 'network' || k === 'code') ?? 'log';
  return [
    {
      kind,
      caption: `Фрагмент ${kind === 'network' ? 'перехваченного трафика' : kind === 'code' ? 'кода' : 'журнала'} прогона`,
      content: `Проверка ${check.id} «${check.title}»\nШаг: ${check.activity}\nРезультат: ${check.partnerTitle}`,
      platform: platforms.length === 1 ? platforms[0] : undefined,
    },
  ];
}

function draftSteps(service: ServiceKind, ids: string[], sub: Submission, profile: FindingProfile, ctx: ProviderStartContext, findings: Map<string, Finding>, rnd: () => number): DraftStep[] {
  const platforms = sortedPlatforms(sub);
  const out: DraftStep[] = [];
  for (const id of ids) {
    const check = getCatalogCheck(id);
    if (check.service !== service) continue;
    const spec = profile.fails.find((f) => f.checkId === id);
    const perm = check.requiresPermission;
    // SEC-015 ловит как раз вызов незаявленного моста — не пропускается.
    const skipped = !!perm && !sub.permissions.includes(perm) && id !== 'SEC-015';
    const failPlatforms = spec ? (check.perPlatform ? (spec.platforms ?? platforms).filter((p) => platforms.includes(p)) : platforms) : [];
    let findingId: string | undefined;
    if (spec && !skipped && failPlatforms.length) {
      const f = buildFinding(spec, check, failPlatforms, sub, ctx.runId);
      findings.set(f.id, f);
      findingId = f.id;
    }
    const targets: (Platform | undefined)[] = check.perPlatform ? platforms : [undefined];
    for (const platform of targets) {
      const [lo, hi] = check.durationMs;
      const weight = skipped ? lo * 0.15 : lo + rnd() * (hi - lo);
      const failed = !!findingId && (!platform || failPlatforms.includes(platform));
      out.push({
        resultId: platform ? `${id}-${platform}` : id,
        check,
        platform,
        outcome: skipped ? 'skipped' : failed ? 'failed' : 'passed',
        skipReason: skipped && perm ? `разрешение «${PERMISSION_LABEL[perm]}» не заявлено` : undefined,
        findingId: failed ? findingId : undefined,
        activity: platform ? `${check.activity} — ${PLATFORM_LABEL[platform]}` : check.activity,
        weight,
      });
    }
  }
  return out;
}

/** Раскладывает шаги последовательно в интервале [from, to]. */
function layout(drafts: DraftStep[], from: number, to: number): PlanStep[] {
  const total = drafts.reduce((s, d) => s + d.weight, 0) || 1;
  const k = Math.max(0, to - from) / total;
  let t = from;
  return drafts.map(({ weight, ...d }) => {
    const start = t;
    t += weight * k;
    return { ...d, start: Math.round(start), end: Math.round(t) };
  });
}

export function buildQaPlan(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number): ServicePlan {
  const profile = selectProfile(sub, version, ctx.isResubmission);
  return buildQaPlanWith(sub, version, ctx, runMs, profile);
}

export function buildQaPlanWith(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number, profile: FindingProfile): ServicePlan {
  const rnd = seededRandom(`${sub.id}|${version}|${ctx.runNumber}|qa`);
  const findings = new Map<string, Finding>();
  const ids = [...QA_ORDER, ...CHECK_CATALOG.filter((c) => c.service === 'qa' && !QA_ORDER.includes(c.id)).map((c) => c.id)];
  const steps = layout(draftSteps('qa', ids, sub, profile, ctx, findings, rnd), 0, runMs * 0.96);
  return { service: 'qa', steps, waits: [], findings, totalMs: steps.at(-1)?.end ?? 0 };
}

export function buildSecurityPlan(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number): ServicePlan {
  const profile = selectProfile(sub, version, ctx.isResubmission);
  return buildSecurityPlanWith(sub, version, ctx, runMs, profile);
}

export function buildSecurityPlanWith(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number, profile: FindingProfile): ServicePlan {
  const qa = buildQaPlanWith(sub, version, ctx, runMs, profile);
  const orderReady = qa.steps.find((s) => s.check.id === ORDER_READY_CHECK)?.end ?? runMs * 0.25;

  const rnd = seededRandom(`${sub.id}|${version}|${ctx.runNumber}|security`);
  const findings = new Map<string, Finding>();
  const rest = CHECK_CATALOG.filter((c) => c.service === 'security' && !SEC_STATIC.includes(c.id) && !SEC_ISOLATION.includes(c.id)).map((c) => c.id);
  const a = draftSteps('security', SEC_STATIC, sub, profile, ctx, findings, rnd);
  const b = draftSteps('security', SEC_ISOLATION, sub, profile, ctx, findings, rnd);
  const c = draftSteps('security', rest, sub, profile, ctx, findings, rnd);

  const end = runMs * 0.97;
  const wa = a.reduce((s, d) => s + d.weight, 0);
  const wbc = [...b, ...c].reduce((s, d) => s + d.weight, 0);
  // Статика быстрая: не больше 10% прогона — дальше ИБ видимо ждёт заказ клиента A от агентов QA.
  const aEnd = Math.min(end * (wa / (wa + wbc)), runMs * 0.1);
  const stepsA = layout(a, 0, aEnd);
  const waits: ServicePlan['waits'] = [];
  let bStart = aEnd;
  if (orderReady > aEnd) {
    waits.push({
      start: Math.round(aEnd),
      end: Math.round(orderReady),
      message: WAIT_MESSAGE,
      doneMessage: 'Агент «Новичок» создал заказ клиента A — начинаем проверку изоляции клиентов',
    });
    bStart = orderReady;
  }
  const stepsBC = layout([...b, ...c], bStart, Math.max(end, bStart + 1000));
  const steps = [...stepsA, ...stepsBC];
  return { service: 'security', steps, waits, findings, totalMs: steps.at(-1)?.end ?? 0 };
}

const SERVICE_NAME: Record<ServiceKind, string> = { security: 'Сервис ИБ', qa: 'Сервис QA' };

/** Состояние сервиса через elapsedMs после старта (Infinity — завершённый прогон). */
export function simulate(plan: ServicePlan, elapsedMs: number, startedAtMs: number): ProviderStatus {
  const at = (offset: number) => iso(startedAtMs + offset);
  const timeline: TimelineEntry[] = [];
  const checks: CheckResult[] = [];
  const findings: Finding[] = [];
  const name = SERVICE_NAME[plan.service];
  let passed = 0;
  let failed = 0;
  let completed = 0;
  let currentActivity: string | undefined;

  timeline.push({ at: at(0), service: plan.service, level: 'info', message: `${name}: прогон начат, проверок — ${plan.steps.length}` });

  for (const w of plan.waits) {
    if (elapsedMs >= w.start) timeline.push({ at: at(w.start), service: plan.service, level: 'info', message: w.message });
    if (elapsedMs >= w.end) timeline.push({ at: at(w.end), service: plan.service, level: 'info', message: w.doneMessage });
    if (elapsedMs >= w.start && elapsedMs < w.end) currentActivity = w.message;
  }

  for (const s of plan.steps) {
    const base: CheckResult = {
      id: s.resultId,
      service: plan.service,
      category: s.check.category,
      title: s.check.title,
      status: 'pending',
      platform: s.platform,
    };
    if (elapsedMs < s.start) {
      checks.push(base);
      continue;
    }
    if (s.outcome !== 'skipped') timeline.push({ at: at(s.start), service: plan.service, level: 'info', message: s.activity });
    if (elapsedMs < s.end) {
      checks.push({ ...base, status: 'running' });
      currentActivity = s.activity;
      continue;
    }
    completed++;
    const result: CheckResult = { ...base, status: s.outcome, durationMs: s.end - s.start };
    if (s.outcome === 'passed') passed++;
    if (s.outcome === 'skipped') {
      timeline.push({ at: at(s.end), service: plan.service, level: 'info', message: `Пропущено: ${s.check.title}${s.platform ? ` (${PLATFORM_LABEL[s.platform]})` : ''} — ${s.skipReason}` });
    }
    if (s.outcome === 'failed' && s.findingId) {
      failed++;
      result.findingId = s.findingId;
      const f = plan.findings.get(s.findingId)!;
      if (!findings.includes(f)) {
        findings.push(f);
        timeline.push({
          at: at(s.end),
          service: plan.service,
          level: f.severity === 'critical' ? 'error' : 'warn',
          message: `Находка (${SEVERITY_LABEL[f.severity]}): ${f.title}${s.platform ? ` — ${PLATFORM_LABEL[s.platform]}` : ''}`,
        });
      }
    }
    checks.push(result);
  }

  const done = elapsedMs >= plan.totalMs;
  if (done) {
    timeline.push({
      at: at(plan.totalMs),
      service: plan.service,
      level: findings.length ? 'warn' : 'info',
      message: `${name} завершил проверку: пройдено ${passed} из ${plan.steps.length}, находок — ${findings.length}`,
    });
  }
  timeline.sort((x, y) => x.at.localeCompare(y.at));

  const progress: ServiceProgress = {
    service: plan.service,
    state: done ? 'done' : 'running',
    total: plan.steps.length,
    completed,
    passed,
    failed,
    currentActivity: done ? undefined : currentActivity ?? 'Подготовка окружения',
  };
  return { progress, checks, findings, timeline, done };
}
