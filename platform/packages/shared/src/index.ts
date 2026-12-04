/**
 * BCC Preflight — общий контракт домена и API.
 * Термины — см. CONTEXT.md. Этот файл — единственный источник правды для apps/api и apps/web.
 */

// ───────────── Базовые перечисления ─────────────

export type Role = 'partner' | 'reviewer';

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'Критичная',
  high: 'Высокая',
  medium: 'Средняя',
  low: 'Низкая',
};

export type SubmissionStatus =
  | 'draft'
  | 'auto_check'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'rejected'
  | 'published';

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  draft: 'Черновик',
  auto_check: 'Автопроверка',
  in_review: 'На ревью',
  changes_requested: 'На доработке',
  approved: 'Одобрена',
  rejected: 'Отклонена',
  published: 'Опубликована',
};

export type SourceType = 'h5' | 'mpaas';
export type Platform = 'ios' | 'android';
export type Permission = 'payment' | 'auth' | 'geo' | 'files' | 'share' | 'camera' | 'notifications';

export const PERMISSION_LABEL: Record<Permission, string> = {
  payment: 'Оплата',
  auth: 'Вход (данные клиента)',
  geo: 'Геопозиция',
  files: 'Файлы и документы',
  share: 'Поделиться',
  camera: 'Камера',
  notifications: 'Уведомления',
};

export type AppCategory = 'food' | 'shopping' | 'travel' | 'services' | 'entertainment' | 'finance' | 'other';

// ───────────── Заявка ─────────────

export interface TestClient {
  label: 'A' | 'B';
  login: string;
  /** Пароль принимается только на запись (POST) и никогда не возвращается API. */
  hasPassword: boolean;
}

export interface OwnershipProof {
  method: 'file' | 'dns';
  /** Код, который партнёр размещает в /.well-known/preflight.txt или TXT-записи. */
  token: string;
  verified: boolean;
  verifiedAt?: string;
}

export interface SubmissionVersion {
  version: string; // «1.0.3»
  submittedAt: string;
  changelog?: string;
  runId?: string;
}

export interface StatusEvent {
  at: string;
  status: SubmissionStatus;
  actor: Role | 'system';
  note?: string;
}

export interface Submission {
  id: string; // «SUB-1024»
  appName: string;
  partnerName: string;
  partnerContact: string; // email ответственного
  category: AppCategory;
  description: string;
  iconUrl?: string;

  sourceType: SourceType;
  h5Url?: string;
  ownership?: OwnershipProof;
  mpaasAppId?: string;
  packageSizeMb?: number;

  platforms: Platform[];
  permissions: Permission[];
  testClients: TestClient[];
  scenarios: string; // сценарии словами

  status: SubmissionStatus;
  versions: SubmissionVersion[]; // последняя — текущая
  history: StatusEvent[];
  decision?: ReviewDecision;
  createdAt: string;
  updatedAt: string;
}

// ───────────── Прогон автопроверки ─────────────

export type ServiceKind = 'security' | 'qa';
export const SERVICE_LABEL: Record<ServiceKind, string> = { security: 'Безопасность (ИБ)', qa: 'Работоспособность (QA)' };

export type CheckStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';

export interface Evidence {
  kind: 'screenshot' | 'video' | 'log' | 'network' | 'code';
  /** URL относительно web (например /evidence/coffee-go/idor.png). Для log/network/code может отсутствовать — тогда content. */
  url?: string;
  content?: string;
  caption: string;
  platform?: Platform;
  /** Кадр уже содержит рамку устройства/симулятора (например, QA-сервис BCCGalaxy) — не оборачивать в «рамку телефона». */
  deviceFramed?: boolean;
}

export interface CodeLocation {
  file: string;
  line: number;
  snippet: string;
}

export interface Finding {
  id: string;
  checkId: string;
  service: ServiceKind;
  severity: Severity;
  title: string;
  description: string; // что не так, языком партнёра
  impact: string; // чем грозит банку/клиенту
  platforms: Platform[];
  persona?: string;
  evidence: Evidence[];
  reproSteps: string[];
  codeLocation?: CodeLocation;
  recommendation: string; // как исправить
  guidelineRef: string; // «MASVS-STORAGE-2», «Требования BCC п. 4.3»
  /** Только для банка, вырезается из отчёта партнёру. */
  internalNote?: string;
}

export interface CheckResult {
  id: string;
  service: ServiceKind;
  category: string; // «Секреты в бандле», «Мосты: оплата», «Агенты-персоны»…
  title: string;
  status: CheckStatus;
  durationMs?: number;
  platform?: Platform;
  findingId?: string;
}

export interface ServiceProgress {
  service: ServiceKind;
  state: 'queued' | 'running' | 'done' | 'error';
  total: number;
  completed: number;
  passed: number;
  failed: number;
  /** Текущее действие для живого экрана: «Агент „Спешащий“ оплачивает заказ (iOS)». */
  currentActivity?: string;
}

export type RunVerdict = 'ready' | 'ready_with_warnings' | 'blocked';
export const VERDICT_LABEL: Record<RunVerdict, string> = {
  ready: 'Готово к публикации',
  ready_with_warnings: 'Можно публиковать с замечаниями',
  blocked: 'Не готово к публикации',
};

export interface CheckRun {
  id: string; // «RUN-7»
  submissionId: string;
  number: number;
  version: string;
  state: 'running' | 'done';
  startedAt: string;
  finishedAt?: string;
  progress: ServiceProgress[];
  checks: CheckResult[];
  findings: Finding[];
  verdict?: RunVerdict;
  counts?: Record<Severity, number> & { passed: number; total: number };
  /** Лента событий для живого экрана. */
  timeline: { at: string; service: ServiceKind; message: string; level: 'info' | 'warn' | 'error' }[];
}

// ───────────── Решение проверяющего ─────────────

export type DecisionOutcome = 'approved' | 'changes_requested' | 'rejected';

export type RejectReasonCode =
  | 'FRAUD_SUSPECTED'
  | 'POLICY_VIOLATION'
  | 'PROHIBITED_CONTENT'
  | 'UNLICENSED_ACTIVITY'
  | 'REPEATED_CRITICAL';

export const REJECT_REASON_LABEL: Record<RejectReasonCode, string> = {
  FRAUD_SUSPECTED: 'Подозрение на мошенничество',
  POLICY_VIOLATION: 'Нарушение правил размещения BCC',
  PROHIBITED_CONTENT: 'Запрещённый контент или услуги',
  UNLICENSED_ACTIVITY: 'Деятельность требует лицензии, которой нет',
  REPEATED_CRITICAL: 'Повторные критичные нарушения безопасности',
};

export interface AcceptedRisk {
  findingId: string;
  justification: string;
  fixDeadline: string; // ISO date
}

export interface ReviewDecision {
  outcome: DecisionOutcome;
  reviewer: string;
  decidedAt: string;
  runId: string;
  /** Комментарий партнёру (виден ему). */
  comment: string;
  /** Внутренняя заметка банка (партнёр не видит). */
  internalNote?: string;
  acceptedRisks: AcceptedRisk[];
  /** Для changes_requested: срок повторной подачи. */
  resubmitDeadline?: string;
  /** Для rejected. */
  reasonCode?: RejectReasonCode;
}

// ───────────── Отчёт партнёру (санитизированный) ─────────────

export type PartnerFinding = Omit<Finding, 'internalNote'> & { mustFix: boolean };

export interface PartnerReport {
  submissionId: string;
  appName: string;
  version: string;
  runNumber: number;
  status: SubmissionStatus;
  verdict?: RunVerdict;
  counts?: CheckRun['counts'];
  outcome?: DecisionOutcome;
  comment?: string;
  resubmitDeadline?: string;
  reasonCode?: RejectReasonCode;
  reasonLabel?: string;
  /** Для rejected — пусто (без технических деталей). */
  mustFix: PartnerFinding[];
  canFixLater: PartnerFinding[];
  acceptedRisks: (AcceptedRisk & { title: string })[];
}

// ───────────── API ─────────────
// Базовый URL: /api (web проксирует на api: http://localhost:8787)

export interface CreateSubmissionInput {
  appName: string;
  partnerName: string;
  partnerContact: string;
  category: AppCategory;
  description: string;
  sourceType: SourceType;
  h5Url?: string;
  ownershipToken?: string;
  mpaasAppId?: string;
  version: string;
  changelog?: string;
  platforms: Platform[];
  permissions: Permission[];
  testClients: { label: 'A' | 'B'; login: string; password: string }[];
  scenarios: string;
}

export interface ResubmitInput {
  version: string;
  changelog: string;
}

export interface DecisionInput {
  outcome: DecisionOutcome;
  reviewer: string;
  comment: string;
  internalNote?: string;
  acceptedRisks?: AcceptedRisk[];
  resubmitDeadline?: string;
  reasonCode?: RejectReasonCode;
}

export interface SubmissionListItem {
  id: string;
  appName: string;
  partnerName: string;
  version: string;
  status: SubmissionStatus;
  sourceType: SourceType;
  updatedAt: string;
  verdict?: RunVerdict;
  counts?: CheckRun['counts'];
  runState?: CheckRun['state'];
}

export interface SubmissionDetail {
  submission: Submission;
  currentRun?: CheckRun;
  runs: Pick<CheckRun, 'id' | 'number' | 'version' | 'state' | 'verdict' | 'counts' | 'startedAt' | 'finishedAt'>[];
}

/**
 * Эндпоинты:
 *  GET  /api/submissions?partner=<name>        → SubmissionListItem[] (без partner — все, для проверяющего)
 *  POST /api/submissions        CreateSubmissionInput → Submission (сразу status=auto_check, стартует прогон)
 *  GET  /api/submissions/:id                   → SubmissionDetail   (для проверяющего: полные находки)
 *  GET  /api/submissions/:id/report            → PartnerReport      (санитизированный отчёт партнёру)
 *  POST /api/submissions/:id/resubmit  ResubmitInput → Submission (новая версия, новый прогон)
 *  POST /api/submissions/:id/decision  DecisionInput → Submission (409 если approved при критичных или high без acceptedRisks)
 *  POST /api/submissions/:id/publish            → Submission (approved → published)
 *  GET  /api/runs/:id                          → CheckRun (полный, для живого экрана опрашивать раз в 1 с)
 *  POST /api/ownership/token   {domain}        → { token, fileUrl, dnsRecord }
 *  POST /api/ownership/verify  {domain, token} → { verified: boolean, method, checkedAt }
 *  POST /api/demo/reset                        → { ok: true } (вернуть сидовые данные)
 */
export const API_BASE = '/api';

/** Ответ POST /api/ownership/token (добавлено аддитивно: instructions — опционально). */
export interface OwnershipTokenResponse {
  token: string;
  fileUrl: string;
  dnsRecord: string;
  /** Пошаговые инструкции для партнёра (по-русски). */
  instructions?: string[];
}

/** Ответ POST /api/ownership/verify (добавлено аддитивно: reason — опционально, причина отказа). */
export interface OwnershipVerifyResponse {
  verified: boolean;
  method: 'file' | 'dns';
  checkedAt: string;
  /** Понятная причина, если verified=false. */
  reason?: string;
}

/** Демо-партнёр, от лица которого работает портал партнёра (до Keycloak). */
export const DEMO_PARTNER = 'ТОО «Coffee Go Kazakhstan»';

/** Сервер-сайд интерфейсы провайдеров — реализуются моками сейчас и реальными API позже. */
export interface ProviderRunHandle {
  externalId: string;
}
