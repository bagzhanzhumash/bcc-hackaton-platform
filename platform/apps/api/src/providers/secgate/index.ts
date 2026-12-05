/**
 * Провайдер ИБ «secgate» — SecGate, шлюз безопасности мини-аппов (каталог secgate/ монорепо), issue #18.
 *
 * Живой режим (SECGATE_URL задан и сервис отвечает на /health): для заявок с известным кодом (демо Coffee Go,
 * apps/demo-miniapp) — POST /scan с локальным путём к коду, опрос GET /scan/:id, маппинг ответа.
 * Иначе — «проигрывание» записи реального ответа SecGate (recordings/*.json) за PREFLIGHT_RUN_SECONDS.
 * Ошибка живой проверки (сервис недоступен, проверка упала, таймаут) → фолбэк на запись.
 * Выбор записи для заявки — select.ts.
 */
import type { Submission } from '@preflight/shared';
import { iso, normalizeName } from '../../lib/util.js';
import { runDurationMs } from '../mock/index.js';
import type { ProviderRunHandle, ProviderStartContext, ProviderStatus, SecurityScanProvider, TimelineEntry } from '../types.js';
import { pollLiveScan, secgateReachable, secgateUrl, startLiveScan } from './live.js';
import { buildSecgateImport } from './mapping.js';
import { layoutPlayback, simulatePlayback, type SecgatePlayback } from './playback.js';
import { selectSecgateSource, type SecgateSource } from './select.js';
import { loadRecording, SECGATE_CATEGORY, SECGATE_RULES, type SgScanResult } from './source.js';

export { selectSecgateSource, STARTER_SUBSETS } from './select.js';
export { loadRecording, SECGATE_RULES } from './source.js';
export type { SecgateSource } from './select.js';

/** За сколько раскрыть результат живой проверки на экране. */
const LIVE_REVEAL_MS = 2000;
const MAX_POLL_ERRORS = 3;

const liveTimeoutMs = () => (Number(process.env.SECGATE_TIMEOUT_SEC) || 180) * 1000;

interface SgRun {
  runId: string;
  source: SecgateSource;
  sub: Pick<Submission, 'appName'>;
  version: string;
  prelude: TimelineEntry[];
  pb?: SecgatePlayback;
  playStartMs?: number;
  live?: { base: string; scanId: string; startedMs: number; errors: number; activity: string };
}

const recordingLabel = (scan: SgScanResult) => `запись ${scan.scan_id} (${scan.app_id} ${scan.version})`;

/** Заметка для банка, если запись снята с другого приложения или показана частично. */
function reuseNote(scan: SgScanResult, source: SecgateSource, appName: string, version: string): string | undefined {
  const scannedName = scan.submission?.app_name ?? scan.app_id;
  const same = normalizeName(scannedName) === normalizeName(appName);
  if (same && !source.pick) return undefined;
  return `Демо: для «${appName}» ${version} показана запись реального скана SecGate ${scan.scan_id} приложения «${scannedName}» ${scan.version}${source.pick ? ` (подмножество находок: ${source.pick.join(', ')})` : ''}.`;
}

/** Построить проигрывание записи для заявки. */
export function recordingPlayback(source: SecgateSource, runId: string, appName: string, version: string, durationMs: number): SecgatePlayback {
  const scan = loadRecording(source.recording);
  const imp = buildSecgateImport(scan, runId, { pick: source.pick, reuseNote: reuseNote(scan, source, appName, version) });
  return layoutPlayback(imp, durationMs, recordingLabel(scan));
}

export class SecgateSecurityProvider implements SecurityScanProvider {
  readonly service = 'security' as const;
  private runs = new Map<string, SgRun>();

  get name(): string {
    const url = secgateUrl();
    return url ? `secgate (живой режим ${url} для известного кода, иначе записи)` : 'secgate (записи реальных ответов SecGate)';
  }

  async start(sub: Submission, version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle> {
    const source = selectSecgateSource(sub, version, ctx.isResubmission);
    const startedAtMs = ctx.startedAt.getTime();
    const run: SgRun = { runId: ctx.runId, source, sub: { appName: sub.appName }, version, prelude: [] };
    const base = secgateUrl();

    if (source.live && base) {
      try {
        if (!(await secgateReachable(base))) throw new Error(`сервис ${base} не отвечает на /health`);
        const scanId = await startLiveScan(base, {
          appId: sub.mpaasAppId || normalizeName(sub.appName).replace(/\s+/g, '-'),
          version,
          appName: sub.appName,
          partner: sub.partnerName,
          applicationId: sub.id,
          clientPath: source.live.clientPath,
          serverFile: source.live.serverFile,
          declaredDomains: source.live.declaredDomains,
        });
        run.live = { base, scanId, startedMs: startedAtMs, errors: 0, activity: `Живая проверка SecGate ${scanId}: в очереди` };
        run.prelude.push({ at: iso(startedAtMs), service: 'security', level: 'info', message: `Живая проверка SecGate запущена: ${scanId} (${base})` });
      } catch (e) {
        this.toPlayback(run, startedAtMs, `Живая проверка SecGate недоступна: ${(e as Error).message}`);
      }
    } else {
      this.toPlayback(run, startedAtMs);
    }

    const externalId = `sg-${ctx.runId}-${startedAtMs}`;
    this.runs.set(externalId, run);
    return { externalId };
  }

  /** Перейти к проигрыванию записи (с причиной — если это фолбэк живого режима). */
  private toPlayback(run: SgRun, atMs: number, reason?: string) {
    run.live = undefined;
    run.pb = recordingPlayback(run.source, run.runId, run.sub.appName, run.version, runDurationMs());
    run.playStartMs = atMs;
    if (reason) {
      run.prelude.push({ at: iso(atMs), service: 'security', level: 'warn', message: `${reason}. Показываем ${run.pb.sourceLabel}` });
    }
  }

  async getStatus(handle: ProviderRunHandle): Promise<ProviderStatus> {
    const run = this.runs.get(handle.externalId);
    if (!run) throw new Error(`Прогон SecGate ${handle.externalId} не найден (сервер перезапускался?)`);
    const now = Date.now();

    if (run.live && !run.pb) {
      const live = run.live;
      if (now - live.startedMs > liveTimeoutMs()) {
        this.toPlayback(run, now, `Живая проверка SecGate ${live.scanId} не уложилась в ${liveTimeoutMs() / 1000} с`);
      } else {
        try {
          const poll = await pollLiveScan(live.base, live.scanId);
          live.errors = 0;
          if (poll.state === 'running') live.activity = poll.activity;
          if (poll.state === 'failed') this.toPlayback(run, now, `Живая проверка SecGate ${live.scanId} не удалась: ${poll.reason}`);
          if (poll.state === 'done') {
            const scan = poll.result;
            run.pb = layoutPlayback(buildSecgateImport(scan, run.runId), LIVE_REVEAL_MS, `живая проверка ${scan.scan_id} (${scan.app_id} ${scan.version})`);
            run.playStartMs = now;
            run.prelude.push({ at: iso(now), service: 'security', level: 'info', message: `Живая проверка SecGate ${scan.scan_id} завершена: находок ${scan.findings.length}` });
          }
        } catch (e) {
          if (++live.errors >= MAX_POLL_ERRORS) this.toPlayback(run, now, `SecGate не отвечает: ${(e as Error).message}`);
        }
      }
      if (!run.pb) {
        return {
          progress: { service: 'security', state: 'running', total: SECGATE_RULES.length, completed: 0, passed: 0, failed: 0, currentActivity: live.activity },
          checks: SECGATE_RULES.map((r) => ({ id: r.id, service: 'security' as const, category: SECGATE_CATEGORY[r.category], title: r.title, status: 'pending' as const })),
          findings: [],
          timeline: [...run.prelude],
          done: false,
        };
      }
    }

    const start = run.playStartMs ?? now;
    const status = simulatePlayback(run.pb!, now - start, start);
    return { ...status, timeline: [...run.prelude, ...status.timeline].sort((a, b) => a.at.localeCompare(b.at)) };
  }
}

/** Для сида: завершённая проверка ИБ по записи SecGate (без проигрывания по времени). */
export function simulateSecgateCompleted(sub: Submission, version: string, runId: string, startedAtMs: number, runMs = 75_000) {
  const source = selectSecgateSource(sub, version, false);
  const pb = recordingPlayback(source, runId, sub.appName, version, runMs);
  return { status: simulatePlayback(pb, Infinity, startedAtMs), totalMs: pb.totalMs };
}
