/**
 * Оркестратор прогонов: создаёт CheckRun, запускает оба провайдера (ИБ и QA), раз в секунду опрашивает их,
 * объединяет результаты, по завершении считает counts и verdict и переводит заявку auto_check → in_review.
 * Работает только с интерфейсами провайдеров — моки и реальные сервисы взаимозаменяемы.
 */
import type { CheckRun, ServiceKind, ServiceProgress, Submission } from '@preflight/shared';
import { SERVICE_LABEL, VERDICT_LABEL } from '@preflight/shared';
import { iso } from '../lib/util.js';
import type { ProviderRunHandle, ProviderStatus, QaTestProvider, SecurityScanProvider, TimelineEntry } from '../providers/types.js';
import { store } from '../store.js';
import { bySeverity, computeCounts, computeVerdict, suspiciousSkips } from './verdict.js';

const POLL_MS = 1000;
const MAX_ERRORS = 5;

interface ServiceSlot {
  handle?: ProviderRunHandle;
  last?: ProviderStatus;
  errors: number;
  error?: string;
  done: boolean;
}

interface ActiveRun {
  runId: string;
  slots: Record<ServiceKind, ServiceSlot>;
  own: TimelineEntry[];
  polling: boolean;
}

const queued = (service: ServiceKind): ServiceProgress => ({ service, state: 'queued', total: 0, completed: 0, passed: 0, failed: 0 });

export class RunOrchestrator {
  private active = new Map<string, ActiveRun>();
  private timer?: NodeJS.Timeout;

  constructor(private security: SecurityScanProvider, private qa: QaTestProvider) {}

  get providerNames() {
    return { security: this.security.name, qa: this.qa.name };
  }

  /** Запустить фоновый опрос. */
  startPolling() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      for (const id of this.active.keys()) void this.refresh(id);
    }, POLL_MS);
  }

  stopPolling() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Забыть все активные прогоны (для /demo/reset). */
  forgetAll() {
    this.active.clear();
  }

  /** Новый прогон по текущей (последней) версии заявки. */
  async startRun(sub: Submission): Promise<CheckRun> {
    const current = sub.versions.at(-1);
    if (!current) throw new Error(`У заявки ${sub.id} нет версий`);
    const number = (store.latestRun(sub.id)?.number ?? 0) + 1;
    const run: CheckRun = {
      id: `RUN-${sub.id.replace(/^SUB-/, '')}-${number}`,
      submissionId: sub.id,
      number,
      version: current.version,
      state: 'running',
      startedAt: iso(Date.now()),
      progress: [queued('security'), queued('qa')],
      checks: [],
      findings: [],
      timeline: [],
    };
    current.runId = run.id;
    store.addRun(run);
    await this.launch(run, sub);
    return run;
  }

  /** После старта сервера: перезапустить прогоны, которые были в процессе, и создать недостающие. */
  async resumeAll() {
    for (const run of store.runningRuns()) {
      const sub = store.getSubmission(run.submissionId);
      if (!sub) continue;
      run.startedAt = iso(Date.now());
      run.checks = [];
      run.findings = [];
      run.timeline = [];
      run.progress = [queued('security'), queued('qa')];
      await this.launch(run, sub);
    }
    for (const sub of store.listSubmissions()) {
      if (sub.status !== 'auto_check') continue;
      const runId = sub.versions.at(-1)?.runId;
      const run = runId ? store.getRun(runId) : undefined;
      if (!run || run.state !== 'running') await this.startRun(sub);
    }
  }

  private async launch(run: CheckRun, sub: Submission) {
    const ctx = {
      runId: run.id,
      runNumber: run.number,
      startedAt: new Date(run.startedAt),
      isResubmission: sub.versions.length > 1,
    };
    const active: ActiveRun = {
      runId: run.id,
      slots: { security: { errors: 0, done: false }, qa: { errors: 0, done: false } },
      own: [],
      polling: false,
    };
    this.active.set(run.id, active);
    const providers = { security: this.security, qa: this.qa } as const;
    await Promise.all(
      (['security', 'qa'] as const).map(async (service) => {
        const slot = active.slots[service];
        try {
          slot.handle = await providers[service].start(sub, run.version, ctx);
        } catch (e) {
          this.failSlot(active, service, `не удалось запустить: ${(e as Error).message}`);
        }
      }),
    );
    console.log(`[run] ${run.id} запущен: ${sub.appName} ${run.version} (ИБ: ${this.security.name}, QA: ${this.qa.name})`);
    await this.refresh(run.id);
  }

  private failSlot(active: ActiveRun, service: ServiceKind, message: string) {
    const slot = active.slots[service];
    slot.done = true;
    slot.error = message;
    active.own.push({ at: iso(Date.now()), service, level: 'error', message: `${SERVICE_LABEL[service]}: ${message}` });
    console.warn(`[run] ${active.runId} ${service}: ${message}`);
  }

  /** Опросить провайдеров и обновить прогон. Вызывается таймером и при GET /api/runs/:id. */
  async refresh(runId: string): Promise<void> {
    const active = this.active.get(runId);
    const run = store.getRun(runId);
    if (!active || !run || run.state !== 'running' || active.polling) return;
    active.polling = true;
    try {
      const providers = { security: this.security, qa: this.qa } as const;
      await Promise.all(
        (['security', 'qa'] as const).map(async (service) => {
          const slot = active.slots[service];
          if (slot.done || !slot.handle) return;
          try {
            slot.last = await providers[service].getStatus(slot.handle);
            slot.errors = 0;
            if (slot.last.done) slot.done = true;
          } catch (e) {
            slot.errors++;
            if (slot.errors >= MAX_ERRORS) this.failSlot(active, service, `сервис недоступен: ${(e as Error).message}`);
          }
        }),
      );
      this.merge(run, active);
      if (active.slots.security.done && active.slots.qa.done) this.finalize(run, active);
      store.save();
    } finally {
      active.polling = false;
    }
  }

  private merge(run: CheckRun, active: ActiveRun) {
    const { security, qa } = active.slots;
    run.progress = (['security', 'qa'] as const).map((service) => {
      const slot = active.slots[service];
      const p = slot.last?.progress ?? queued(service);
      return slot.error ? { ...p, state: 'error' as const, currentActivity: `Ошибка сервиса: ${slot.error}` } : p;
    });
    run.checks = [...(security.last?.checks ?? []), ...(qa.last?.checks ?? [])];
    run.findings = [...(security.last?.findings ?? []), ...(qa.last?.findings ?? [])].sort(bySeverity);
    run.timeline = [...(security.last?.timeline ?? []), ...(qa.last?.timeline ?? []), ...active.own].sort((a, b) => a.at.localeCompare(b.at));
  }

  private finalize(run: CheckRun, active: ActiveRun) {
    const sub = store.getSubmission(run.submissionId);
    const permissions = sub?.permissions ?? [];
    const now = iso(Date.now());
    const skips = suspiciousSkips(run.checks, permissions);
    for (const c of skips) {
      run.timeline.push({ at: now, service: c.service, level: 'warn', message: `Проверка «${c.title}» не выполнена — нужен ручной разбор` });
    }
    run.state = 'done';
    run.finishedAt = now;
    run.counts = computeCounts(run.checks, run.findings);
    run.verdict = computeVerdict(run.findings, run.checks, run.progress, permissions);
    this.active.delete(run.id);
    console.log(`[run] ${run.id} завершён: ${run.verdict}, находок ${run.findings.length}`);

    if (sub && sub.status === 'auto_check' && sub.versions.at(-1)?.runId === run.id) {
      sub.status = 'in_review';
      sub.updatedAt = now;
      sub.history.push({ at: now, status: 'in_review', actor: 'system', note: `Автопроверка №${run.number} завершена: ${VERDICT_LABEL[run.verdict]}` });
    }
  }
}
