/**
 * Интерфейсы провайдеров автопроверки — ЕДИНСТВЕННАЯ точка замены моков на реальные сервисы.
 *
 * Сейчас: ИБ — src/providers/secgate/* (SecGate: живая проверка или записи реальных ответов);
 *         QA — src/providers/preflightQa/* (QA-сервис Диаса) и мок src/providers/mock/* для остальных заявок.
 * Заготовка: src/providers/http/* — клиенты к сервисам по HTTP.
 *
 * Как подключить реальный сервис:
 *  1. Реализуйте SecurityScanProvider / QaTestProvider (см. заготовки в src/providers/http/*):
 *     - start(): отправьте заявку и версию в сервис, верните его идентификатор прогона в handle.externalId;
 *     - getStatus(): заберите статус по externalId и смапьте его на ProviderStatus
 *       (ServiceProgress, CheckResult[], Finding[], timeline). Маппинг — единственное, что нужно написать.
 *  2. Включите через env: SECURITY_PROVIDER=http SECURITY_API_URL=https://… (и/или QA_PROVIDER=http QA_API_URL=…).
 *  3. UI и оркестратор менять не нужно: они работают только с этими интерфейсами и контрактом packages/shared.
 *
 * Оркестратор (src/services/runOrchestrator.ts) опрашивает getStatus() раз в секунду, пока done=false.
 */
import type {
  CheckResult, CheckRun, Finding, ProviderRunHandle, ServiceKind, ServiceProgress, Submission,
} from '@preflight/shared';

export type { ProviderRunHandle };

export type TimelineEntry = CheckRun['timeline'][number];

/** Контекст запуска, который оркестратор передаёт провайдерам. */
export interface ProviderStartContext {
  runId: string;
  runNumber: number;
  /** Момент старта прогона (для моков — точка отсчёта таймера). */
  startedAt: Date;
  /** Повторная подача после доработки (версия не первая в заявке). */
  isResubmission: boolean;
}

/** Снимок состояния прогона одного сервиса. */
export interface ProviderStatus {
  progress: ServiceProgress;
  checks: CheckResult[];
  findings: Finding[];
  timeline: TimelineEntry[];
  /** true — сервис закончил, больше опрашивать не нужно. */
  done: boolean;
}

interface CheckProvider {
  readonly service: ServiceKind;
  /** Человекочитаемое имя реализации для логов («mock», «http https://…»). */
  readonly name: string;
  start(submission: Submission, version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle>;
  getStatus(handle: ProviderRunHandle): Promise<ProviderStatus>;
}

/** Сервис ИБ: секреты и ПДн в бандле, трафик, изоляция клиентов, разрешения, домены. */
export interface SecurityScanProvider extends CheckProvider {
  readonly service: 'security';
}

/** Сервис QA: мосты со всеми исходами, агенты-персоны, профили, темы, навигация «назад». */
export interface QaTestProvider extends CheckProvider {
  readonly service: 'qa';
}
