/**
 * Провайдер QA «preflight-qa» — интеграция с QA-сервисом Диаса (каталог QA/ монорепо), issue #13.
 *
 * Режим «импорт» (по умолчанию, без VPN): читает готовый прогон QA_DIR/runs/<QA_RUN>/ и «проигрывает» его
 * за PREFLIGHT_RUN_SECONDS — проверки и находки раскрываются постепенно, живой экран работает как с моком.
 * Режим «живой» (QA_LIVE=1, заготовка): запускает агента QA в BCCGalaxy (live.ts); при недоступности —
 * state 'error' с понятным currentActivity на несколько секунд и фолбэк на импорт.
 *
 * AutoQaProvider (QA_PROVIDER=auto, по умолчанию): preflight-qa для заявок, чей mpaasAppId или h5Url содержит
 * цель прогона (report.target → «bcc-hackathon-starter», без учёта регистра), остальные — мок.
 */
import type { Submission } from '@preflight/shared';
import { iso } from '../../lib/util.js';
import { runDurationMs } from '../mock/index.js';
import type { ProviderRunHandle, ProviderStartContext, ProviderStatus, QaTestProvider, TimelineEntry } from '../types.js';
import { liveAvailability, liveEnabled, LiveQaSession } from './live.js';
import { buildQaImport } from './mapping.js';
import { layoutPlayback, simulatePlayback, type QaPlayback } from './playback.js';
import { loadQaRun, qaDir, tryLoadQaRun, type QaRunData } from './source.js';

export { serveQaMedia } from './media.js';
export { loadQaRun, tryLoadQaRun, qaDir } from './source.js';
export type { QaRunData } from './source.js';

/** Сколько показывать state 'error' перед фолбэком на импорт. */
const LIVE_ERROR_MS = 3000;

interface PqaRun {
  pb: QaPlayback;
  qaRunId: string;
  prelude: TimelineEntry[];
  live?: LiveQaSession;
  /** Момент начала проигрывания импорта (после живого прогона/ошибки — позже старта). */
  playStartMs?: number;
  errorUntilMs?: number;
  errorActivity?: string;
}

export class PreflightQaProvider implements QaTestProvider {
  readonly service = 'qa' as const;
  private runs = new Map<string, PqaRun>();

  get name(): string {
    const { data, error } = tryLoadQaRun();
    if (!data) return `preflight-qa (недоступен: ${error})`;
    return `preflight-qa (импорт ${data.runId} из ${qaDir()}${liveEnabled() ? ', живой режим QA_LIVE=1' : ''})`;
  }

  /** Ключ цели прогона («bcc-hackathon-starter») или undefined, если прогон недоступен. */
  targetKey(): string | undefined {
    return tryLoadQaRun().data?.targetKey || undefined;
  }

  /** Заявка — та самая цель прогона QA (по подстроке ключа в mpaasAppId или h5Url). */
  matches(sub: Submission): boolean {
    const key = this.targetKey();
    if (!key) return false;
    return [sub.mpaasAppId, sub.h5Url].some((v) => !!v && v.toLowerCase().includes(key));
  }

  async start(_sub: Submission, _version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle> {
    const data = loadQaRun(); // понятная ошибка, если QA_DIR/прогона нет → оркестратор покажет её в сервисе QA
    const pb = layoutPlayback(buildQaImport(data, ctx.runId), runDurationMs());
    const startedAtMs = ctx.startedAt.getTime();
    const run: PqaRun = { pb, qaRunId: data.runId, prelude: [] };

    if (liveEnabled()) {
      const avail = liveAvailability();
      if (avail.ok) {
        run.live = new LiveQaSession(data.runId);
        run.prelude.push({ at: iso(startedAtMs), service: 'qa', level: 'info', message: `Живой прогон QA: агент запущен в симуляторе BCCGalaxy (QA/runs/${run.live.liveRunId})` });
      } else {
        this.toFallback(run, startedAtMs, `Живой прогон QA недоступен: ${avail.reason}`);
      }
    } else {
      run.playStartMs = startedAtMs;
    }

    const externalId = `pqa-${ctx.runId}-${startedAtMs}`;
    this.runs.set(externalId, run);
    return { externalId };
  }

  private toFallback(run: PqaRun, atMs: number, reason: string) {
    run.errorUntilMs = atMs + LIVE_ERROR_MS;
    run.errorActivity = `${reason}. Переключаемся на импорт прогона ${run.qaRunId}`;
    run.playStartMs = run.errorUntilMs;
    run.prelude.push({ at: iso(atMs), service: 'qa', level: 'error', message: run.errorActivity });
  }

  async getStatus(handle: ProviderRunHandle): Promise<ProviderStatus> {
    const run = this.runs.get(handle.externalId);
    if (!run) throw new Error(`Прогон QA ${handle.externalId} не найден (сервер перезапускался?)`);
    const now = Date.now();
    const pending = () => run.pb.imp.steps.map(({ check }) => ({ id: check.id, service: 'qa' as const, category: check.category, title: check.title, status: 'pending' as const, platform: check.platform }));

    if (run.live && run.playStartMs === undefined) {
      if (run.live.state === 'running') {
        return {
          progress: { service: 'qa', state: 'running', total: run.pb.imp.steps.length, completed: 0, passed: 0, failed: 0, currentActivity: `Живой прогон QA (BCCGalaxy): ${run.live.lastLine}` },
          checks: pending(),
          findings: [],
          timeline: [...run.prelude],
          done: false,
        };
      }
      if (run.live.state === 'ok') {
        run.playStartMs = now;
        run.prelude.push({
          at: iso(now),
          service: 'qa',
          level: 'info',
          message: `Живой прогон QA завершён${run.live.summary ? `: ${run.live.summary}` : ''}. Находки и доказательства — из отчёта прогона ${run.qaRunId}`,
        });
      } else {
        this.toFallback(run, now, `Живой прогон QA не удался: ${run.live.reason}`);
      }
    }

    if (run.errorUntilMs !== undefined && now < run.errorUntilMs) {
      return {
        progress: { service: 'qa', state: 'error', total: run.pb.imp.steps.length, completed: 0, passed: 0, failed: 0, currentActivity: run.errorActivity },
        checks: pending(),
        findings: [],
        timeline: [...run.prelude],
        done: false,
      };
    }

    const start = run.playStartMs ?? now;
    const status = simulatePlayback(run.pb, now - start, start);
    return { ...status, timeline: [...run.prelude, ...status.timeline].sort((a, b) => a.at.localeCompare(b.at)) };
  }
}

/** QA_PROVIDER=auto: preflight-qa для цели прогона QA, остальные заявки — запасной провайдер (мок). */
export class AutoQaProvider implements QaTestProvider {
  readonly service = 'qa' as const;

  constructor(private fallback: QaTestProvider, private pqa: PreflightQaProvider) {}

  get name(): string {
    const key = this.pqa.targetKey();
    return key ? `auto: preflight-qa для «${key}», иначе ${this.fallback.name}` : `auto: ${this.fallback.name} (прогон QA недоступен)`;
  }

  async start(sub: Submission, version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle> {
    if (this.pqa.matches(sub)) {
      try {
        return await this.pqa.start(sub, version, ctx);
      } catch (e) {
        console.warn(`[qa] preflight-qa недоступен для ${sub.id}, используем ${this.fallback.name}: ${(e as Error).message}`);
      }
    }
    return this.fallback.start(sub, version, ctx);
  }

  getStatus(handle: ProviderRunHandle): Promise<ProviderStatus> {
    return handle.externalId.startsWith('pqa-') ? this.pqa.getStatus(handle) : this.fallback.getStatus(handle);
  }
}

/** Для сида: завершённый импорт с реальными длительностями QA (без проигрывания по времени). */
export function simulateQaImportCompleted(data: QaRunData, runId: string, startedAtMs: number) {
  const imp = buildQaImport(data, runId);
  const pb = layoutPlayback(imp, imp.realTotalMs / 0.96);
  return { status: simulatePlayback(pb, Infinity, startedAtMs), totalMs: pb.totalMs };
}
