// Инструменты агентов: http (только через scope-прокси), shell (песочница), mem.* и board.* (единственный путь к БД),
// плюс чтение кода пакета. Каждый вызов — в аудит и в бюджет.
import http from 'node:http';
import { CANARY_HOST, ports, TARGET_URL } from './config';
import { q } from './db';
import { embed, toPgVector } from './embed';
import { audit } from './events';
import { runShell } from './shell';
import type { Workspace } from '../workspace';

export interface ToolEnv {
  scanId: string;
  actor: string;
  ws: Workspace;
  countTool: () => void;
  /** базовый адрес цели: свой стенд или dev-сервер партнёра; относительные пути — от него */
  target?: string;
}

export interface HttpArgs {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface HttpResult {
  decision: 'allow' | 'deny';
  status: number;
  headers: Record<string, string>;
  body: string;
  traffic_id: number;
  req_sha: string;
  resp_sha: string;
  ms: number;
}

/** Абсолютный URL: относительный путь считается путём на цели */
export function absUrl(url: string, base: string = TARGET_URL): string {
  const u = String(url || '/').trim();
  const full = /^https?:\/\//i.test(u) ? u : base.replace(/\/+$/, '') + (u.startsWith('/') ? u : '/' + u);
  // пробелы, кавычки и кириллицу в адресе кодируем — иначе http.request бросает исключение
  try {
    return new URL(full).href;
  } catch {
    return encodeURI(full);
  }
}

export function httpViaProxy(env: ToolEnv, a: HttpArgs): Promise<HttpResult> {
  const method = String(a.method || 'GET').toUpperCase();
  const url = absUrl(String(a.url || '/'), env.target || TARGET_URL);
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(a.headers || {})) headers[k.toLowerCase()] = String(v);
  let body: Buffer | null = null;
  if (a.body !== undefined && a.body !== null && method !== 'GET' && method !== 'HEAD') {
    if (typeof a.body === 'string') body = Buffer.from(a.body);
    else {
      body = Buffer.from(JSON.stringify(a.body));
      if (!headers['content-type']) headers['content-type'] = 'application/json';
    }
  }
  headers['x-secgate-scan'] = env.scanId;
  headers['x-secgate-actor'] = env.actor;
  if (body) headers['content-length'] = String(body.length);
  const t0 = Date.now();
  return new Promise((resolve) => {
    const fail = (e: unknown) =>
      resolve({ decision: 'deny', status: 0, headers: {}, body: 'запрос не отправлен: ' + (e instanceof Error ? e.message : String(e)), traffic_id: 0, req_sha: '', resp_sha: '', ms: Date.now() - t0 });
    let req: http.ClientRequest;
    try {
      req = http.request(
      { host: '127.0.0.1', port: ports.proxy, method, path: url, headers, agent: false, timeout: 180_000 }, // прокси сам ограничивает ответ цели 12 с; дольше ждём только паузу на время падения стенда
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const h: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (v != null && !k.startsWith('x-secgate-')) h[k] = Array.isArray(v) ? v.join(', ') : String(v);
          }
          resolve({
            decision: res.headers['x-secgate-decision'] === 'allow' ? 'allow' : 'deny',
            status: res.statusCode || 0,
            headers: h,
            body: Buffer.concat(chunks).toString('utf8'),
            traffic_id: Number(res.headers['x-secgate-traffic-id'] || 0),
            req_sha: String(res.headers['x-secgate-req-sha'] || ''),
            resp_sha: String(res.headers['x-secgate-resp-sha'] || ''),
            ms: Date.now() - t0
          });
        });
      }
      );
    } catch (e) {
      return fail(e);
    }
    req.on('timeout', () => req.destroy(new Error('таймаут')));
    req.on('error', fail);
    if (body) req.write(body);
    req.end();
  });
}

export async function toolHttp(env: ToolEnv, a: HttpArgs): Promise<HttpResult> {
  env.countTool();
  const r = await httpViaProxy(env, a);
  await audit(env.scanId, env.actor, 'tool.http', `${String(a.method || 'GET').toUpperCase()} ${absUrl(String(a.url || '/'), env.target || TARGET_URL)}`, {
    decision: r.decision,
    status: r.status,
    traffic_id: r.traffic_id
  });
  return r;
}

export async function toolShell(env: ToolEnv, cmd: string): Promise<string> {
  env.countTool();
  const out = runShell(cmd, env.ws);
  await audit(env.scanId, env.actor, 'tool.shell', cmd.slice(0, 300));
  return out;
}

// ---------- mem.* — память между проверками (pgvector) ----------
export interface MemHit {
  id: number;
  scan_id: string;
  kind: string;
  text: string;
  tags: string[];
  similarity: number;
}

export async function memSearch(env: ToolEnv | null, query: string, k = 5): Promise<MemHit[]> {
  env?.countTool();
  const rows = await q<MemHit>(
    `SELECT id, scan_id, kind, text, tags, 1 - (embedding <=> $1) AS similarity
       FROM memory ORDER BY embedding <=> $1 LIMIT $2`,
    [toPgVector(embed(query)), Math.min(20, Math.max(1, k))]
  );
  if (env) await audit(env.scanId, env.actor, 'mem.search', query.slice(0, 200), { hits: rows.length });
  return rows.map((r) => ({ ...r, id: Number(r.id), similarity: Math.round(Number(r.similarity) * 100) / 100 }));
}

export async function memWrite(env: ToolEnv | null, scanId: string, kind: string, text: string, tags: string[] = []) {
  env?.countTool();
  const vec = toPgVector(embed(text + ' ' + tags.join(' ')));
  // почти такая же запись уже есть (повторная проверка той же версии) — не дублируем
  const dup = await q<{ sim: number }>('SELECT 1 - (embedding <=> $1) AS sim FROM memory WHERE kind = $2 ORDER BY embedding <=> $1 LIMIT 1', [vec, kind]);
  if (dup[0] && Number(dup[0].sim) > 0.98) return;
  await q('INSERT INTO memory (scan_id, kind, text, tags, embedding) VALUES ($1, $2, $3, $4, $5)', [scanId, kind, text.slice(0, 4000), tags, vec]);
  if (env) await audit(env.scanId, env.actor, 'mem.write', kind, { tags });
}

// ---------- board.* — доска гипотез ----------
export async function boardNote(env: ToolEnv, hypothesisId: string, note: string) {
  env.countTool();
  await q('UPDATE hypotheses SET result_note = $2, updated_at = now() WHERE id = $1 AND scan_id = $3', [
    hypothesisId,
    note.slice(0, 1000),
    env.scanId
  ]);
  await audit(env.scanId, env.actor, 'board.note', hypothesisId);
}

export const CANARY_URL = `http://${CANARY_HOST}`;
