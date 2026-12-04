/**
 * ЗАГОТОВКА HTTP-провайдеров для реальных сервисов ИБ и QA коллег.
 *
 * Включается: SECURITY_PROVIDER=http SECURITY_API_URL=https://sec.example  (аналогично QA_PROVIDER / QA_API_URL).
 * Опционально: SECURITY_API_TOKEN / QA_API_TOKEN — уходят в заголовок Authorization: Bearer.
 *
 * Предполагаемый протокол (уточнить у коллег и поправить в TODO ниже):
 *   POST {BASE}/runs           { submission, version, context } → { id }
 *   GET  {BASE}/runs/{id}      → статус прогона в формате сервиса
 *
 * Всё, что нужно сделать при подключении: реализовать mapStatus() — перевести ответ сервиса
 * в ProviderStatus (ServiceProgress, CheckResult[], Finding[], timeline, done).
 * Пока mapStatus() ожидает, что сервис уже отвечает в формате ProviderStatus (удобно для стаба).
 */
import type { ServiceKind, Submission } from '@preflight/shared';
import type { ProviderRunHandle, ProviderStartContext, ProviderStatus, QaTestProvider, SecurityScanProvider } from '../types.js';

abstract class HttpProvider {
  abstract readonly service: ServiceKind;
  constructor(private baseUrl: string, private token?: string) {}

  get name() {
    return `http ${this.baseUrl}`;
  }

  private headers(): Record<string, string> {
    return { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) };
  }

  async start(submission: Submission, version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle> {
    // TODO(интеграция): согласовать формат запроса. Пароли тест-клиентов в Submission не хранятся —
    // если сервису они нужны, передавать отдельно из защищённого хранилища (store.getTestClientSecret).
    const res = await fetch(`${this.baseUrl}/runs`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        submission,
        version,
        context: { runId: ctx.runId, runNumber: ctx.runNumber, isResubmission: ctx.isResubmission },
      }),
    });
    if (!res.ok) throw new Error(`${this.service}: сервис ответил ${res.status} при запуске прогона`);
    const body = (await res.json()) as { id?: string; runId?: string };
    const externalId = body.id ?? body.runId;
    if (!externalId) throw new Error(`${this.service}: сервис не вернул идентификатор прогона`);
    return { externalId };
  }

  async getStatus(handle: ProviderRunHandle): Promise<ProviderStatus> {
    const res = await fetch(`${this.baseUrl}/runs/${encodeURIComponent(handle.externalId)}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`${this.service}: сервис ответил ${res.status} на запрос статуса`);
    return this.mapStatus(await res.json());
  }

  /**
   * TODO(интеграция): маппинг ответа сервиса коллег → ProviderStatus.
   *  - статус сервиса → progress.state ('running' | 'done' | 'error'), счётчики total/completed/passed/failed;
   *  - текущий шаг сервиса → progress.currentActivity (по-русски, для живого экрана);
   *  - список правил/тестов → CheckResult[] (id, category, title, status, platform, findingId);
   *  - уязвимости/дефекты → Finding[]: severity по шкале critical/high/medium/low, тексты для партнёра,
   *    evidence (url на скриншоты/видео в хранилище доказательств), reproSteps, codeLocation, guidelineRef;
   *    внутренние сигнатуры сканера — только в internalNote (в отчёт партнёру не попадёт).
   */
  protected mapStatus(raw: unknown): ProviderStatus {
    const s = raw as Partial<ProviderStatus>;
    if (!s || !s.progress || !Array.isArray(s.checks)) throw new Error(`${this.service}: неизвестный формат ответа сервиса`);
    return {
      progress: { ...s.progress, service: this.service },
      checks: s.checks.map((c) => ({ ...c, service: this.service })),
      findings: (s.findings ?? []).map((f) => ({ ...f, service: this.service })),
      timeline: s.timeline ?? [],
      done: Boolean(s.done),
    };
  }
}

export class HttpSecurityProvider extends HttpProvider implements SecurityScanProvider {
  readonly service = 'security' as const;
}

export class HttpQaProvider extends HttpProvider implements QaTestProvider {
  readonly service = 'qa' as const;
}
