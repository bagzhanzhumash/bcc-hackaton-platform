// HTTP-сервис по контракту с платформой (SECURITY-WORKFLOW.md):
//   POST /scan            → 202 { scan_id, status: "queued" }
//   GET  /scan/:id        → статус или полный результат
//   GET  /scan/:id/report → HTML-отчёт
// Пути к исходникам — локальные пути платформы (внутренний вызов, не для интернета).
import { config, SCANNER_ROOT } from './env';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { newScanId, runScan, type ScanEvent } from './pipeline';
import type { Mount } from './workspace';
import type { ScanResult } from './types';

interface Job {
  scan_id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  stage: ScanEvent['stage'] | null;
  progress: number;
  result?: ScanResult;
  htmlPath?: string;
  error?: string;
}

const jobs = new Map<string, Job>();
const OUT = join(SCANNER_ROOT, '..', 'runs');
const MAX_BODY = 64 * 1024;

function send(res: import('node:http').ServerResponse, code: number, body: unknown, type = 'application/json') {
  res.writeHead(code, { 'content-type': type + '; charset=utf-8' });
  res.end(type === 'application/json' ? JSON.stringify(body) : String(body));
}

createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });

  if (req.method === 'POST' && url.pathname === '/scan') {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > MAX_BODY) return send(res, 413, { error: 'too large' });
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return send(res, 400, { error: 'тело не JSON' });
    }
    const clientPath = typeof body.client_path === 'string' ? resolve(body.client_path) : '';
    const serverPath = typeof body.server_path === 'string' && body.server_path ? resolve(body.server_path) : '';
    if (!body.app_id || !body.version || !clientPath) return send(res, 400, { error: 'нужны app_id, version, client_path' });
    if (!existsSync(clientPath)) return send(res, 400, { error: 'client_path не найден' });
    if (serverPath && !existsSync(serverPath)) return send(res, 400, { error: 'server_path не найден' });

    const mounts: Mount[] = [{ prefix: 'client', dir: clientPath }];
    if (serverPath) mounts.push({ prefix: 'server', dir: serverPath });

    const scanId = newScanId() + '-' + Math.random().toString(36).slice(2, 6);
    const job: Job = { scan_id: scanId, status: 'queued', stage: null, progress: 0 };
    jobs.set(scanId, job);

    runScan({
      scanId,
      mounts,
      outDir: OUT,
      submission: {
        application_id: typeof body.application_id === 'string' ? body.application_id : undefined,
        partner: typeof body.partner === 'string' ? body.partner : undefined,
        app_name: typeof body.app_name === 'string' ? body.app_name : undefined,
        app_id: String(body.app_id),
        version: String(body.version),
        declared_domains: Array.isArray(body.declared_domains) ? body.declared_domains.map(String) : []
      },
      onEvent: (e) => {
        job.status = 'running';
        job.stage = e.stage;
        job.progress = Math.round(e.progress * 100) / 100;
      }
    })
      .then((out) => {
        job.status = 'done';
        job.progress = 1;
        job.result = out.result;
        job.htmlPath = out.htmlPath;
      })
      .catch((e: unknown) => {
        job.status = 'failed';
        job.error = e instanceof Error ? e.message : String(e);
        console.error(`[${scanId}]`, e);
      });

    return send(res, 202, { scan_id: scanId, status: 'queued' });
  }

  const m = url.pathname.match(/^\/scan\/([\w-]+)(\/report)?$/);
  if (req.method === 'GET' && m) {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'нет такой проверки' });
    if (m[2]) {
      if (!job.htmlPath) return send(res, 409, { error: 'отчёт ещё не готов', status: job.status });
      return send(res, 200, readFileSync(job.htmlPath, 'utf8'), 'text/html');
    }
    if (job.status === 'done' && job.result) return send(res, 200, job.result);
    if (job.status === 'failed') return send(res, 200, { scan_id: job.scan_id, status: 'failed', error: job.error });
    return send(res, 200, { scan_id: job.scan_id, status: job.status, stage: job.stage, progress: job.progress });
  }

  send(res, 404, { error: 'not found' });
}).listen(config.port(), () => {
  console.log(`scanner: http://localhost:${config.port()}  (POST /scan, GET /scan/:id, GET /scan/:id/report)`);
});
