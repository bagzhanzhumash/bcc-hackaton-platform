/**
 * Живой режим SecGate: HTTP-сервис сканера (secgate/scanner/src/server.ts).
 *
 *   SECGATE_URL=http://127.0.0.1:8790  (запуск: cd secgate/scanner && node --import tsx src/server.ts)
 *   POST /scan {app_id, version, client_path, server_path?, declared_domains?, app_name?, partner?} → 202 {scan_id}
 *   GET  /scan/:id → {status: queued|running, stage, progress} | {status: failed, error} | ScanResult
 *
 * Пути к коду — локальные пути платформы (внутренний вызов). Серверный код демо Coffee Go (server.mjs)
 * копируется во временный каталог, чтобы сканер не видел клиентские файлы второй раз.
 */
import { copyFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { SgScanResult } from './source.js';

const HEALTH_TIMEOUT_MS = 1500;
const REQUEST_TIMEOUT_MS = 5000;

export function secgateUrl(): string | undefined {
  const url = process.env.SECGATE_URL?.trim();
  return url ? url.replace(/\/+$/, '') : undefined;
}

export interface LiveScanRequest {
  appId: string;
  version: string;
  appName?: string;
  partner?: string;
  applicationId?: string;
  clientPath: string;
  serverFile?: string;
  declaredDomains: string[];
}

export type LivePoll =
  | { state: 'running'; activity: string }
  | { state: 'done'; result: SgScanResult }
  | { state: 'failed'; reason: string };

const STAGE_LABEL: Record<string, string> = {
  inventory: 'инвентаризация пакета',
  rules: 'правила площадки',
  plan: 'план проверки',
  hunt: 'агенты-охотники',
  verify: 'верификация находок',
  report: 'отчёт',
};

async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

/** Доступен ли сервис SecGate (GET /health). */
export async function secgateReachable(base: string): Promise<boolean> {
  try {
    const { status, body } = await fetchJson(`${base}/health`, {}, HEALTH_TIMEOUT_MS);
    return status === 200 && body.ok === true;
  } catch {
    return false;
  }
}

/** Отправить код на проверку. Возвращает scan_id. */
export async function startLiveScan(base: string, req: LiveScanRequest): Promise<string> {
  if (!existsSync(req.clientPath)) throw new Error(`нет кода мини-приложения: ${req.clientPath}`);
  let serverPath: string | undefined;
  if (req.serverFile && existsSync(req.serverFile)) {
    serverPath = mkdtempSync(join(tmpdir(), 'preflight-secgate-'));
    copyFileSync(req.serverFile, join(serverPath, basename(req.serverFile)));
  }
  const { status, body } = await fetchJson(`${base}/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: req.appId,
      version: req.version,
      app_name: req.appName,
      partner: req.partner,
      application_id: req.applicationId,
      client_path: req.clientPath,
      server_path: serverPath,
      declared_domains: req.declaredDomains,
    }),
  });
  if (status !== 202 || typeof body.scan_id !== 'string') throw new Error(`SecGate ответил ${status}: ${String(body.error ?? 'нет scan_id')}`);
  return body.scan_id;
}

export async function pollLiveScan(base: string, scanId: string): Promise<LivePoll> {
  const { status, body } = await fetchJson(`${base}/scan/${encodeURIComponent(scanId)}`);
  if (status !== 200) return { state: 'failed', reason: `GET /scan/${scanId} → ${status}` };
  if (body.status === 'failed') return { state: 'failed', reason: String(body.error ?? 'проверка не удалась') };
  if (body.status === 'done' && Array.isArray(body.findings)) return { state: 'done', result: body as unknown as SgScanResult };
  const stage = typeof body.stage === 'string' ? STAGE_LABEL[body.stage] ?? body.stage : 'в очереди';
  const pct = typeof body.progress === 'number' ? ` (${Math.round(body.progress * 100)}%)` : '';
  return { state: 'running', activity: `Живая проверка SecGate ${scanId}: ${stage}${pct}` };
}
