/**
 * Бизнес-логика заявок: создание, повторная подача, решение проверяющего, публикация,
 * представления для списка/деталей и санитизированный отчёт партнёру.
 *
 * Правила переходов: решение — только из in_review; resubmit — только из changes_requested;
 * publish — только из approved.
 */
import type {
  AcceptedRisk, AppCategory, CheckRun, CreateSubmissionInput, DecisionInput, Finding, PartnerFinding, PartnerReport,
  Permission, Platform, RejectReasonCode, ResubmitInput, ReviewDecision, Submission, SubmissionDetail, SubmissionListItem,
} from '@preflight/shared';
import { PERMISSION_LABEL, REJECT_REASON_LABEL, SEVERITY_LABEL } from '@preflight/shared';
import { HttpError } from '../lib/http.js';
import { hashString, iso } from '../lib/util.js';
import { store } from '../store.js';
import { normalizeDomain, verifyOwnership } from './ownership.js';
import type { RunOrchestrator } from './runOrchestrator.js';

const CATEGORIES: AppCategory[] = ['food', 'shopping', 'travel', 'services', 'entertainment', 'finance', 'other'];
const PLATFORMS: Platform[] = ['ios', 'android'];
const PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];
const REASONS = Object.keys(REJECT_REASON_LABEL) as RejectReasonCode[];
const DEFAULT_REVIEWER = 'Проверяющий BCC';

// ───────────── Валидация ─────────────

type Obj = Record<string, unknown>;

function asObject(body: unknown): Obj {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Ожидается JSON-объект в теле запроса');
  return body as Obj;
}

function str(o: Obj, key: string, label: string, required = true): string {
  const v = o[key];
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
    if (required) throw new HttpError(400, `Не заполнено поле «${label}»`);
    return '';
  }
  if (typeof v !== 'string') throw new HttpError(400, `Поле «${label}» должно быть строкой`);
  return v.trim();
}

function isDate(s: string) {
  return !Number.isNaN(Date.parse(s));
}

// ───────────── Представления ─────────────

export function toListItem(s: Submission): SubmissionListItem {
  const run = store.latestRun(s.id);
  return {
    id: s.id,
    appName: s.appName,
    partnerName: s.partnerName,
    version: s.versions.at(-1)?.version ?? '',
    status: s.status,
    sourceType: s.sourceType,
    updatedAt: s.updatedAt,
    verdict: run?.verdict,
    counts: run?.counts,
    runState: run?.state,
  };
}

export function listSubmissions(partner?: string): SubmissionListItem[] {
  return store
    .listSubmissions()
    .filter((s) => !partner || s.partnerName === partner)
    .map(toListItem)
    // Партнёру по окончательно отклонённой заявке — без технических деталей (вердикта и счётчиков).
    .map((i) => (partner && i.status === 'rejected' ? { ...i, verdict: undefined, counts: undefined } : i))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getSubmissionOr404(id: string): Submission {
  const s = store.getSubmission(id);
  if (!s) throw new HttpError(404, `Заявка ${id} не найдена`);
  return s;
}

export function getDetail(id: string): SubmissionDetail {
  const submission = getSubmissionOr404(id);
  const runs = store.runsFor(id);
  return {
    submission,
    currentRun: runs[0],
    runs: runs.map(({ id, number, version, state, verdict, counts, startedAt, finishedAt }) => ({ id, number, version, state, verdict, counts, startedAt, finishedAt })),
  };
}

// ───────────── Отчёт партнёру (санитизация) ─────────────

// Префиксные ключи: cg_live_ (Coffee Go), zk_live_ (SecGate: «Зерно»), sk_live_/sk_test_/pk_live_/rk_live_, AKIA, ghp_, xoxb-.
const PREFIX_SECRET_RE = /\b([a-z]{2}_(?:live|test)_|AKIA|ghp_|xox[bp]-)([A-Za-z0-9]{2})[A-Za-z0-9_\-]{4,}/g;
// Присваивание секрета: API_KEY = '…', PARTNER_API_SECRET = '…', JWT_SECRET = process.env.JWT_SECRET || '…'.
const ASSIGN_SECRET_RE = /((?:api[_-]?key|secret|password|passwd|token)\w*\s*[:=]\s*(?:[^\n"'`]*?(?:\|\||\?\?)\s*)?["'`])([^"'`…\s]{0,4})[^"'`…\s]{4,}(["'`])/gi;

/** Маскирует значения секретов до префикса: cg_live_DEMO… → cg_live_DE…*** */
export function maskSecrets(text: string): string {
  return text.replace(PREFIX_SECRET_RE, '$1$2…***').replace(ASSIGN_SECRET_RE, '$1$2…***$3');
}

function toPartnerFinding(f: Finding, mustFix: boolean): PartnerFinding {
  const { internalNote: _internal, ...rest } = f;
  return {
    ...rest,
    evidence: rest.evidence.map((e) => (e.content ? { ...e, content: maskSecrets(e.content) } : { ...e })),
    codeLocation: rest.codeLocation ? { ...rest.codeLocation, snippet: maskSecrets(rest.codeLocation.snippet) } : undefined,
    reproSteps: [...rest.reproSteps],
    mustFix,
  };
}

export function buildPartnerReport(id: string, partner?: string): PartnerReport {
  const sub = getSubmissionOr404(id);
  if (partner && sub.partnerName !== partner) throw new HttpError(404, `Заявка ${id} не найдена`);
  const run = store.latestRun(id);
  const decision = sub.decision && (sub.decision.runId === run?.id || sub.status === 'rejected') ? sub.decision : undefined;
  const base = {
    submissionId: sub.id,
    appName: sub.appName,
    version: run?.version ?? sub.versions.at(-1)?.version ?? '',
    runNumber: run?.number ?? 0,
    status: sub.status,
  };

  if (sub.status === 'rejected') {
    // Окончательный отказ: только код причины и короткое объяснение, без технических деталей.
    return {
      ...base,
      outcome: 'rejected',
      comment: decision?.comment,
      reasonCode: decision?.reasonCode,
      reasonLabel: decision?.reasonCode ? REJECT_REASON_LABEL[decision.reasonCode] : undefined,
      mustFix: [],
      canFixLater: [],
      acceptedRisks: [],
    };
  }

  const done = run?.state === 'done';
  const accepted = decision?.acceptedRisks ?? [];
  const acceptedIds = new Set(accepted.map((r) => r.findingId));
  const findings = done ? run!.findings : [];
  const mustFix = findings.filter((f) => f.severity === 'critical' || (f.severity === 'high' && !acceptedIds.has(f.id)));
  const later = findings.filter((f) => !mustFix.includes(f));
  return {
    ...base,
    verdict: done ? run!.verdict : undefined,
    counts: done ? run!.counts : undefined,
    outcome: decision?.outcome,
    comment: decision?.comment,
    resubmitDeadline: decision?.resubmitDeadline,
    mustFix: mustFix.map((f) => toPartnerFinding(f, true)),
    canFixLater: later.map((f) => toPartnerFinding(f, false)),
    acceptedRisks: accepted.map((r) => ({ ...r, title: findings.find((f) => f.id === r.findingId)?.title ?? r.findingId })),
  };
}

/**
 * Представления для портала партнёра (GET /submissions/:id?partner=…, GET /runs/:id?partner=…):
 * без внутренних заметок банка и с замаскированными секретами. Чужая заявка → 404.
 */
function assertPartner(sub: Submission, partner: string) {
  if (sub.partnerName !== partner) throw new HttpError(404, `Заявка ${sub.id} не найдена`);
}

export function toPartnerRun(run: CheckRun): CheckRun {
  return {
    ...run,
    findings: run.findings.map((f) => {
      const { mustFix: _m, ...rest } = toPartnerFinding(f, false);
      return rest;
    }),
  };
}

export function getPartnerDetail(id: string, partner: string): SubmissionDetail {
  const detail = getDetail(id);
  assertPartner(detail.submission, partner);
  const { decision } = detail.submission;
  const safeDecision = decision ? (({ internalNote: _n, ...rest }) => rest)(decision) : undefined;
  if (detail.submission.status === 'rejected') {
    // Окончательный отказ: без технических деталей — ни находок, ни вердиктов и счётчиков прогонов.
    const history = detail.submission.history.map((e) =>
      e.actor === 'system' && e.status === 'in_review' ? { ...e, note: 'Автопроверка завершена' } : e);
    return {
      submission: { ...detail.submission, decision: safeDecision, history },
      currentRun: undefined,
      runs: detail.runs.map(({ id, number, version, state, startedAt, finishedAt }) => ({ id, number, version, state, startedAt, finishedAt })),
    };
  }
  return {
    ...detail,
    submission: { ...detail.submission, decision: safeDecision },
    currentRun: detail.currentRun ? toPartnerRun(detail.currentRun) : undefined,
  };
}

export function getPartnerRun(run: CheckRun, partner: string): CheckRun {
  const sub = getSubmissionOr404(run.submissionId);
  assertPartner(sub, partner);
  if (sub.status === 'rejected') throw new HttpError(404, `Прогон ${run.id} недоступен: заявка отклонена`);
  return toPartnerRun(run);
}

// ───────────── Команды ─────────────

export async function createSubmission(body: unknown, orchestrator: RunOrchestrator): Promise<Submission> {
  const o = asObject(body);
  const input = o as Partial<CreateSubmissionInput>;
  const appName = str(o, 'appName', 'Название мини-приложения');
  const partnerName = str(o, 'partnerName', 'Компания-партнёр');
  const partnerContact = str(o, 'partnerContact', 'Email ответственного');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partnerContact)) throw new HttpError(400, 'Укажите корректный email ответственного');
  const description = str(o, 'description', 'Описание');
  const version = str(o, 'version', 'Версия');
  const scenarios = str(o, 'scenarios', 'Сценарии проверки');
  const category = input.category;
  if (!category || !CATEGORIES.includes(category)) throw new HttpError(400, 'Выберите категорию мини-приложения');
  const sourceType = input.sourceType;
  if (sourceType !== 'h5' && sourceType !== 'mpaas') throw new HttpError(400, 'Выберите способ подачи: H5 или mPaaS');

  const platforms = Array.isArray(input.platforms) ? input.platforms.filter((p): p is Platform => PLATFORMS.includes(p)) : [];
  if (!platforms.length) throw new HttpError(400, 'Выберите хотя бы один профиль: iOS или Android');
  const permissions = Array.isArray(input.permissions) ? [...new Set(input.permissions.filter((p): p is Permission => PERMISSIONS.includes(p)))] : [];

  const clients = Array.isArray(input.testClients) ? input.testClients : [];
  const byLabel = (label: 'A' | 'B') => clients.find((c) => c && c.label === label);
  for (const label of ['A', 'B'] as const) {
    const c = byLabel(label);
    if (!c || typeof c.login !== 'string' || !c.login.trim()) throw new HttpError(400, `Укажите логин тестового клиента ${label}`);
    if (typeof c.password !== 'string' || !c.password) throw new HttpError(400, `Укажите пароль тестового клиента ${label}`);
  }

  let h5Url: string | undefined;
  let ownership: Submission['ownership'];
  let mpaasAppId: string | undefined;
  let packageSizeMb: number | undefined;
  if (sourceType === 'h5') {
    h5Url = str(o, 'h5Url', 'Ссылка на тест-стенд H5');
    if (!/^https?:\/\//i.test(h5Url)) throw new HttpError(400, 'Ссылка на H5 должна начинаться с https://');
    const domain = normalizeDomain(h5Url);
    const token = str(o, 'ownershipToken', 'Код подтверждения владения доменом', false);
    if (!token) throw new HttpError(400, `Подтвердите владение доменом ${domain}: получите код и разместите его на домене`);
    const check = verifyOwnership(domain, token);
    if (!check.verified) throw new HttpError(400, check.reason ?? 'Владение доменом не подтверждено');
    ownership = { method: check.method, token, verified: true, verifiedAt: check.checkedAt };
  } else {
    mpaasAppId = str(o, 'mpaasAppId', 'ID мини-приложения в mPaaS');
    // Мок: платформа «забрала» пакет из консоли mPaaS — размер детерминирован по ID.
    packageSizeMb = Math.round((1.4 + (hashString(mpaasAppId) % 220) / 100) * 10) / 10;
  }

  const now = iso(Date.now());
  const id = store.nextSubmissionId();
  const changelog = str(o, 'changelog', 'Что нового', false) || undefined;
  const sub: Submission = {
    id,
    appName,
    partnerName,
    partnerContact,
    category,
    description,
    sourceType,
    h5Url,
    ownership,
    mpaasAppId,
    packageSizeMb,
    platforms: PLATFORMS.filter((p) => platforms.includes(p)),
    permissions,
    testClients: (['A', 'B'] as const).map((label) => ({ label, login: byLabel(label)!.login.trim(), hasPassword: true })),
    scenarios,
    status: 'auto_check',
    versions: [{ version, submittedAt: now, changelog }],
    history: [
      { at: now, status: 'draft', actor: 'partner', note: 'Черновик заявки создан' },
      { at: now, status: 'auto_check', actor: 'partner', note: `Заявка подана: версия ${version}` },
    ],
    createdAt: now,
    updatedAt: now,
  };
  for (const label of ['A', 'B'] as const) store.setTestClientSecret(id, label, byLabel(label)!.password);
  store.addSubmission(sub);
  await orchestrator.startRun(sub);
  return sub;
}

export async function resubmit(id: string, body: unknown, orchestrator: RunOrchestrator): Promise<Submission> {
  const sub = getSubmissionOr404(id);
  if (sub.status !== 'changes_requested') throw new HttpError(409, 'Новую версию можно подать только по заявке на доработке');
  const o = asObject(body);
  const input: ResubmitInput = { version: str(o, 'version', 'Версия'), changelog: str(o, 'changelog', 'Что исправлено') };
  if (sub.versions.some((v) => v.version === input.version)) throw new HttpError(409, `Версия ${input.version} уже подавалась — укажите новую версию`);
  const now = iso(Date.now());
  sub.versions.push({ version: input.version, submittedAt: now, changelog: input.changelog });
  sub.status = 'auto_check';
  sub.decision = undefined; // прошлое решение остаётся в истории
  sub.updatedAt = now;
  sub.history.push({ at: now, status: 'auto_check', actor: 'partner', note: `Подана версия ${input.version}: ${input.changelog}` });
  store.save();
  await orchestrator.startRun(sub);
  return sub;
}

export function decide(id: string, body: unknown): Submission {
  const sub = getSubmissionOr404(id);
  if (sub.status !== 'in_review') throw new HttpError(409, 'Решение можно принять только по заявке в статусе «На ревью»');
  const run = store.latestRun(id);
  if (!run || run.state !== 'done') throw new HttpError(409, 'Автопроверка ещё не завершена');
  const o = asObject(body);
  const input = o as Partial<DecisionInput>;
  const outcome = input.outcome;
  if (outcome !== 'approved' && outcome !== 'changes_requested' && outcome !== 'rejected') {
    throw new HttpError(400, 'Укажите решение: approved, changes_requested или rejected');
  }
  const reviewer = str(o, 'reviewer', 'Проверяющий', false) || DEFAULT_REVIEWER;
  const comment = str(o, 'comment', 'Комментарий партнёру', false);
  const internalNote = str(o, 'internalNote', 'Внутренняя заметка', false) || undefined;
  const now = iso(Date.now());
  const decision: ReviewDecision = { outcome, reviewer, decidedAt: now, runId: run.id, comment, internalNote, acceptedRisks: [] };
  let note: string;

  if (outcome === 'approved') {
    const critical = run.findings.filter((f) => f.severity === 'critical');
    if (critical.length) {
      throw new HttpError(409, `Одобрить нельзя: есть критичные находки (${critical.length}) — ${critical.map((f) => f.title).join('; ')}`);
    }
    const risks = Array.isArray(input.acceptedRisks) ? input.acceptedRisks : [];
    const valid = (r: AcceptedRisk | undefined) =>
      !!r && typeof r.justification === 'string' && r.justification.trim().length > 0 && typeof r.fixDeadline === 'string' && isDate(r.fixDeadline);
    const highs = run.findings.filter((f) => f.severity === 'high');
    const missing = highs.filter((f) => !valid(risks.find((r) => r && r.findingId === f.id)));
    if (missing.length) {
      throw new HttpError(
        409,
        `Для одобрения примите риск по каждой находке с серьёзностью «${SEVERITY_LABEL.high}» (обоснование и срок исправления): ${missing.map((f) => f.title).join('; ')}`,
      );
    }
    const known = new Set(run.findings.map((f) => f.id));
    decision.acceptedRisks = risks
      .filter((r) => valid(r) && known.has(r.findingId))
      .map((r) => ({ findingId: r.findingId, justification: r.justification.trim(), fixDeadline: r.fixDeadline }));
    sub.status = 'approved';
    note = decision.acceptedRisks.length ? `Одобрена с принятым риском (${decision.acceptedRisks.length})` : 'Одобрена';
    if (comment) note += `: ${comment}`;
  } else if (outcome === 'changes_requested') {
    if (!comment) throw new HttpError(400, 'Добавьте комментарий партнёру: что нужно исправить');
    const deadline = str(o, 'resubmitDeadline', 'Срок повторной подачи', false);
    if (deadline && !isDate(deadline)) throw new HttpError(400, 'Срок повторной подачи — дата в формате ГГГГ-ММ-ДД');
    decision.resubmitDeadline = deadline || undefined;
    sub.status = 'changes_requested';
    note = `Возвращена на доработку: ${comment}`;
  } else {
    const reasonCode = input.reasonCode;
    if (!reasonCode || !REASONS.includes(reasonCode)) throw new HttpError(400, 'Укажите код причины отказа');
    decision.reasonCode = reasonCode;
    sub.status = 'rejected';
    note = `Отклонена: ${REJECT_REASON_LABEL[reasonCode]}`;
  }

  sub.decision = decision;
  sub.updatedAt = now;
  sub.history.push({ at: now, status: sub.status, actor: 'reviewer', note });
  store.save();
  return sub;
}

export function publish(id: string): Submission {
  const sub = getSubmissionOr404(id);
  if (sub.status !== 'approved') throw new HttpError(409, 'Опубликовать можно только одобренную заявку');
  const now = iso(Date.now());
  sub.status = 'published';
  sub.updatedAt = now;
  // Публикует партнёр из портала после одобрения банком.
  sub.history.push({ at: now, status: 'published', actor: 'partner', note: 'Опубликована в суперапп BCC' });
  store.save();
  return sub;
}

