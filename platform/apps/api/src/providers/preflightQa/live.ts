/**
 * ЗАГОТОВКА «живого» режима QA (QA_LIVE=1): запуск агента QA-сервиса `node harness/gemma-run.mjs` в QA_DIR.
 *
 * Требования QA-сервиса: macOS, IDE BCCGalaxy (/Applications/BCCGalaxy.app), корпоративный VPN (AI-шлюз банка),
 * файл QA_DIR/.env с LLM_URL/LLM_MODEL/LLM_VIRTUAL_KEY и утилита `pi`. Одна копия IDE за раз.
 * Чтобы не трогать готовые прогоны Диаса, живой прогон идёт в новый каталог runs/preflight-<время>/
 * (туда копируется scenarios.json выбранного прогона).
 *
 * Агент пишет только вердикты модели (runs/<id>/gemma/results-<профиль>.json) — это мнение агента, а не
 * доказательство, поэтому после живого прогона доказательства и находки берутся из импорта отчёта.
 * Если что-то недоступно (не macOS, нет BCCGalaxy/.env, процесс упал — например, без VPN) — понятный статус
 * и фолбэк на импорт. В тестах не запускается (QA_LIVE не задан).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { qaDir, runsDir } from './source.js';

export const BCC_GALAXY_APP = '/Applications/BCCGalaxy.app';

export const liveEnabled = () => process.env.QA_LIVE === '1' || process.env.QA_LIVE === 'true';

/** Можно ли запускать живой прогон на этой машине. */
export function liveAvailability(): { ok: true } | { ok: false; reason: string } {
  if (process.platform !== 'darwin') return { ok: false, reason: 'нужна macOS с IDE BCCGalaxy' };
  if (!existsSync(BCC_GALAXY_APP)) return { ok: false, reason: `не установлена IDE BCCGalaxy (${BCC_GALAXY_APP})` };
  const root = qaDir();
  if (!existsSync(join(root, 'harness', 'gemma-run.mjs'))) return { ok: false, reason: `нет ${join(root, 'harness', 'gemma-run.mjs')}` };
  if (!existsSync(join(root, '.env'))) return { ok: false, reason: `нет ${join(root, '.env')} с доступом к AI-шлюзу банка (нужен VPN)` };
  return { ok: true };
}

export type LiveState = 'running' | 'ok' | 'failed';

/** Один запуск агента QA. */
export class LiveQaSession {
  state: LiveState = 'running';
  lastLine = 'Запуск агента QA в симуляторе BCCGalaxy…';
  reason?: string;
  summary?: string;
  readonly liveRunId: string;
  readonly startedAtMs = Date.now();
  private child?: ChildProcess;
  private timer?: NodeJS.Timeout;

  constructor(baseRunId: string, private profile: 'ios' | 'android' = 'ios') {
    this.liveRunId = `preflight-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}`;
    try {
      const dir = join(runsDir(), this.liveRunId);
      mkdirSync(dir, { recursive: true });
      copyFileSync(join(runsDir(), baseRunId, 'scenarios.json'), join(dir, 'scenarios.json'));
      const child = spawn(process.execPath, ['harness/gemma-run.mjs', this.liveRunId, '--priority', 'critical', '--profile', profile], {
        cwd: qaDir(),
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
      });
      this.child = child;
      const onData = (buf: Buffer) => {
        const line = buf.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean).at(-1);
        if (line) this.lastLine = line.slice(0, 200);
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.on('error', (e) => this.fail(`не удалось запустить агента: ${e.message}`));
      child.on('exit', (code) => {
        clearTimeout(this.timer);
        if (this.state !== 'running') return;
        if (code === 0) {
          this.state = 'ok';
          this.summary = this.readSummary();
        } else {
          this.fail(`агент завершился с кодом ${code}: ${this.lastLine} (VPN и BCCGalaxy доступны?)`);
        }
      });
      const minutes = Number(process.env.QA_LIVE_TIMEOUT_MIN) || 30;
      this.timer = setTimeout(() => this.fail(`превышено время живого прогона (${minutes} мин)`), minutes * 60_000);
      this.timer.unref();
    } catch (e) {
      this.fail(`не удалось подготовить живой прогон: ${(e as Error).message}`);
    }
  }

  private fail(reason: string) {
    if (this.state !== 'running') return;
    this.state = 'failed';
    this.reason = reason;
    clearTimeout(this.timer);
    if (this.child && this.child.exitCode === null) this.child.kill('SIGTERM');
  }

  private readSummary(): string | undefined {
    try {
      const file = join(runsDir(), this.liveRunId, 'gemma', `results-${this.profile}.json`);
      const { results } = JSON.parse(readFileSync(file, 'utf8')) as { results: { verdict: string }[] };
      const by = (v: string) => results.filter((r) => r.verdict === v).length;
      return `агент прошёл ${results.length} сценариев: pass ${by('pass')}, fail ${by('fail')}, blocked ${by('blocked')}`;
    } catch {
      return undefined;
    }
  }
}
