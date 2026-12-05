/**
 * Источник данных QA-сервиса Диаса (каталог QA/ в корне монорепо): поиск и чтение готового прогона.
 *
 *  QA_DIR — корень QA-сервиса (по умолчанию <корень репо>/QA, вычисляется от этого файла);
 *  QA_RUN — id прогона в QA_DIR/runs/ (по умолчанию самый свежий, в котором есть report.json).
 *
 * Из прогона читаются: report.json (машинный отчёт), artifact/extra.json (short/theme/impact по багам),
 * scenarios.json (сценарии словами) и список файлов artifact/site/media/ (скриншоты шагов и видео).
 * Пути runs/<id>/evidence/… из report.json в репозиторий не попадают (сотни МБ) — доказательства берём из media.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ───────────── Формат QA-сервиса (только используемые поля) ─────────────

export interface QaResultRow {
  id: string; // «bill-05»
  title: string;
  priority?: string;
  profile: string; // «ios» | «android»
  host?: Record<string, string>;
  verdict: string; // «pass» | «fail» | …
  runs?: { run: string; status: string; seconds?: number }[];
}

export interface QaBugEvidence {
  scenario: string;
  profile: string;
  videoSecond?: number;
  consoleErrors?: unknown[];
}

export interface QaBug {
  id: string; // «BUG-01»
  title: string;
  severity: string; // critical | high | medium | low
  scenarios: string[];
  host?: string;
  steps: string[];
  expected: string;
  actual: string;
  cause?: string;
  profiles: string[];
  evidence?: QaBugEvidence[];
}

export interface QaReport {
  runId: string;
  target: string;
  profiles?: Record<string, string>;
  generatedAt?: string;
  verdict?: string;
  counts?: Record<string, number>;
  bugs: QaBug[];
  results: QaResultRow[];
  observations?: string[];
  notCovered?: string[];
  environment?: string[];
}

export interface QaBugExtra {
  short?: string;
  theme?: string;
  impact?: string;
  look?: string[];
  device?: boolean;
}

export interface QaScenario {
  id: string;
  title: string;
  priority?: string;
  profile?: string;
}

/** Прочитанный прогон QA-сервиса. */
export interface QaRunData {
  runId: string;
  runDir: string;
  report: QaReport;
  extra: Record<string, QaBugExtra>;
  scenarios: QaScenario[];
  /** Имена файлов из artifact/site/media/ (только basename). */
  media: string[];
  /** Ключ цели прогона для сопоставления заявок: «bcc-hackathon-starter». */
  targetKey: string;
}

// ───────────── Пути ─────────────

const HERE = dirname(fileURLToPath(import.meta.url));
/** <репо>/platform/apps/api/src/providers/preflightQa → <репо>/QA */
const DEFAULT_QA_DIR = resolve(HERE, '..', '..', '..', '..', '..', '..', 'QA');

export function qaDir(): string {
  return process.env.QA_DIR ? resolve(process.env.QA_DIR) : DEFAULT_QA_DIR;
}

export const runsDir = () => join(qaDir(), 'runs');
export const mediaDir = (runId: string) => join(runsDir(), runId, 'artifact', 'site', 'media');

/** Безопасный id прогона: без слэшей и «..». */
export const RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
export const isSafeRunId = (id: string) => RUN_ID_RE.test(id) && !id.includes('..');

/** Самый свежий прогон с report.json (имена прогонов — метки времени ГГГГММДД-ЧЧММ). */
export function latestRunId(): string | undefined {
  const dir = runsDir();
  if (!existsSync(dir)) return undefined;
  return readdirSync(dir)
    .filter((name) => isSafeRunId(name) && existsSync(join(dir, name, 'report.json')))
    .sort()
    .at(-1);
}

/** Id прогона для импорта: QA_RUN или самый свежий. */
export function selectedRunId(): string | undefined {
  const fromEnv = process.env.QA_RUN?.trim();
  if (fromEnv) return isSafeRunId(fromEnv) ? fromEnv : undefined;
  return latestRunId();
}

function readJson<T>(file: string, fallback?: T): T {
  if (!existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`нет файла ${file}`);
  }
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

/** «mPaaS project ~/Downloads/bcc-hackathon-starter» → «bcc-hackathon-starter». */
export function targetKeyOf(target: string): string {
  const last = target.trim().split(/[\s/\\]+/).filter(Boolean).at(-1) ?? '';
  return last.toLowerCase();
}

const cache = new Map<string, { mtimeMs: number; data: QaRunData }>();

/** Прочитать прогон (кэшируется по mtime report.json). Бросает понятную ошибку, если прогона нет. */
export function loadQaRun(runId = selectedRunId()): QaRunData {
  const root = qaDir();
  if (!existsSync(root)) throw new Error(`каталог QA-сервиса не найден: ${root} (задайте QA_DIR)`);
  if (!runId) throw new Error(`в ${runsDir()} нет прогонов с report.json (или QA_RUN задан некорректно)`);
  if (!isSafeRunId(runId)) throw new Error(`некорректный id прогона: ${runId}`);
  const runDir = join(runsDir(), runId);
  const reportFile = join(runDir, 'report.json');
  if (!existsSync(reportFile)) throw new Error(`прогон ${runId}: нет report.json в ${runDir}`);
  const mtimeMs = statSync(reportFile).mtimeMs;
  const hit = cache.get(runId);
  if (hit && hit.mtimeMs === mtimeMs) return hit.data;

  const report = readJson<QaReport>(reportFile);
  if (!Array.isArray(report.results) || !Array.isArray(report.bugs)) throw new Error(`прогон ${runId}: неизвестный формат report.json`);
  const extra = readJson<Record<string, QaBugExtra>>(join(runDir, 'artifact', 'extra.json'), {});
  const scen = readJson<{ scenarios?: QaScenario[] } | QaScenario[]>(join(runDir, 'scenarios.json'), { scenarios: [] });
  const scenarios = Array.isArray(scen) ? scen : scen.scenarios ?? [];
  const mdir = mediaDir(runId);
  const media = existsSync(mdir) ? readdirSync(mdir).filter((f) => !f.startsWith('.')) : [];
  const data: QaRunData = { runId, runDir, report, extra, scenarios, media, targetKey: targetKeyOf(report.target ?? '') };
  cache.set(runId, { mtimeMs, data });
  return data;
}

/** Мягкая версия loadQaRun: undefined + причина вместо исключения. */
export function tryLoadQaRun(runId?: string): { data?: QaRunData; error?: string } {
  try {
    return { data: loadQaRun(runId ?? selectedRunId()) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
