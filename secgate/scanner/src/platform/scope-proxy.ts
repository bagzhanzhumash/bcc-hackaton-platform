// Scope-прокси: единственная дорога в сеть для агентов и для самой цели. Политика — default-deny.
// Разрешено только то, что записано в скоуп проверки (scope_rules). Всё — в таблицу traffic,
// сырые запрос и ответ — в хранилище доказательств по sha256.
//   агент  → цель (127.0.0.1:8802)                                   — разрешено скоупом
//   цель   → СМС-заглушка, canary.secgate.lab (ловушка для SSRF)       — разрешено скоупом
//   кто угодно → всё остальное (интернет, 127.0.0.1:8800, облака…)    — 403, запись «заблокировано»
import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { CANARY_HOST, ports } from './config';
import { forbiddenAddress } from './target';
import { q } from './db';
import { putEvidence } from './evidence-store';

export interface ScopeRule {
  actor: 'agent' | 'target' | 'any';
  host: string;
  port: number | null;
  note?: string;
}

interface ScanScope {
  rules: ScopeRule[];
  httpLimit: number;
  http: number;
  blocked: number;
  /** коллбек: прокси сообщает оркестратору о каждом запросе */
  onTraffic?: (t: TrafficRecord) => void;
  /** запросов агентов в секунду (dev-сервер партнёра); null — без ограничения */
  rps: number | null;
  nextAt: number;
  insecureTls: boolean;
  /** цель — чужая инфраструктура: адрес проверяется после DNS (метаданные облака, наши порты) */
  remote: boolean;
  /** стенд упал: запросы агентов ждут, пока сторож не скажет «поднялся» (true) или «не поднимется» (false) */
  gate: Promise<boolean> | null;
  /** стенд не поднялся — дальше запросы агентов к цели сразу отбиваются */
  dead: string | null;
}

/** Актёр сторожа стенда: его пинги проходят паузу и не тратят бюджет агентов */
export const WATCHDOG = 'watchdog';

export interface ScopeOptions {
  rps?: number | null;
  insecureTls?: boolean;
  remote?: boolean;
}

export interface TrafficRecord {
  id: number;
  scan_id: string | null;
  actor: string;
  method: string;
  url: string;
  decision: 'allow' | 'deny';
  reason: string;
  status: number;
  req_sha: string;
  resp_sha: string;
  /** до цели не дошли: соединение отклонено, оборвано или таймаут — сам прокси ответил 502 */
  transport?: boolean;
  /** текст ошибки соединения (обрыв посреди ответа — признак, что процесс умер на этом запросе) */
  error?: string;
  ms?: number;
}

const scopes = new Map<string, ScanScope>();
let activeScan: string | null = null;

export function registerScope(scanId: string, rules: ScopeRule[], httpLimit: number, onTraffic?: (t: TrafficRecord) => void, opts: ScopeOptions = {}) {
  scopes.set(scanId, { rules, httpLimit, http: 0, blocked: 0, onTraffic, rps: opts.rps ?? null, nextAt: 0, insecureTls: Boolean(opts.insecureTls), remote: Boolean(opts.remote), gate: null, dead: null });
  activeScan = scanId;
}

/** Пауза агентов на время падения стенда: запросы ждут gate; null — снять паузу */
export function pauseScope(scanId: string, gate: Promise<boolean> | null) {
  const s = scopes.get(scanId);
  if (s) s.gate = gate;
}

/** Стенд не поднялся: оставшиеся запросы агентов к цели отбиваются сразу, с этой причиной */
export function killScope(scanId: string, reason: string) {
  const s = scopes.get(scanId);
  if (s) {
    s.dead = reason;
    s.gate = null;
  }
}

export function closeScope(scanId: string) {
  scopes.delete(scanId);
  if (activeScan === scanId) activeScan = null;
}

export function scopeCounters(scanId: string) {
  const s = scopes.get(scanId);
  return s ? { http: s.http, blocked: s.blocked } : { http: 0, blocked: 0 };
}

function matches(rule: ScopeRule, actorClass: 'agent' | 'target', host: string, port: number): boolean {
  if (rule.actor !== 'any' && rule.actor !== actorClass) return false;
  if (rule.host.toLowerCase() !== host.toLowerCase()) return false;
  return rule.port == null || rule.port === port;
}

function rawRequest(method: string, url: string, headers: http.OutgoingHttpHeaders, body: Buffer): string {
  const h = Object.entries(headers)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    .join('\r\n');
  return `${method} ${url} HTTP/1.1\r\n${h}\r\n\r\n${body.toString('utf8')}`;
}

function rawResponse(status: number, headers: Record<string, string | string[] | undefined>, body: Buffer): string {
  const h = Object.entries(headers)
    .filter(([, v]) => v != null)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    .join('\r\n');
  return `HTTP/1.1 ${status}\r\n${h}\r\n\r\n${body.toString('utf8')}`;
}

function readBody(req: http.IncomingMessage, limit = 2 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on('data', (c: Buffer) => {
      n += c.length;
      if (n <= limit) chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Куда на самом деле ведёт имя: для чужой цели адрес проверяется после DNS и фиксируется для соединения (без DNS-rebinding) */
async function resolveFor(host: string, port: number): Promise<{ address: string; family: number } | { error: string }> {
  try {
    const all = await lookup(host.replace(/^\[|\]$/g, ''), { all: true });
    for (const a of all) {
      const why = forbiddenAddress(a.address, port);
      if (why) return { error: `${host} указывает на ${a.address} — ${why}` };
    }
    return all[0] ? { address: all[0].address, family: all[0].family } : { error: `${host}: DNS не вернул адресов` };
  } catch (e) {
    return { error: `${host}: имя не разрешается (${e instanceof Error ? e.message : e})` };
  }
}

function forward(
  url: URL,
  method: string,
  headers: http.OutgoingHttpHeaders,
  body: Buffer,
  opts: { pinned?: { address: string; family: number }; insecureTls?: boolean } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const mod = url.protocol === 'https:' ? https : http;
  const pinned = opts.pinned;
  return new Promise((resolve, reject) => {
    const r = mod.request(
      {
        host: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        method,
        path: url.pathname + url.search,
        headers,
        timeout: 12_000,
        agent: false,
        rejectUnauthorized: !opts.insecureTls,
        ...(pinned
          ? {
              lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) =>
                o && o.all ? cb(null, [pinned]) : cb(null, pinned.address, pinned.family)) as never
            }
          : {})
      },
      (res) => {
        const chunks: Buffer[] = [];
        let n = 0;
        res.on('data', (c: Buffer) => {
          n += c.length;
          if (n <= 2 * 1024 * 1024) chunks.push(c);
        });
        res.on('end', () => resolve({ status: res.statusCode || 502, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      }
    );
    r.on('timeout', () => r.destroy(new Error('таймаут 12 с')));
    r.on('error', reject);
    if (body.length) r.write(body);
    r.end();
  });
}

async function record(
  scanId: string | null,
  actor: string,
  method: string,
  url: string,
  host: string,
  port: number,
  decision: 'allow' | 'deny',
  reason: string,
  status: number,
  ms: number,
  reqRaw: string,
  respRaw: string
): Promise<TrafficRecord> {
  const req_sha = await putEvidence(reqRaw, 'http-request');
  const resp_sha = await putEvidence(respRaw, 'http-response');
  const rows = await q<{ id: number }>(
    `INSERT INTO traffic (scan_id, actor, method, url, host, port, decision, reason, status, ms, req_sha, resp_sha, req_size, resp_size)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [scanId, actor, method, url.slice(0, 2000), host, port, decision, reason, status, ms, req_sha, resp_sha, reqRaw.length, respRaw.length]
  );
  return { id: Number(rows[0].id), scan_id: scanId, actor, method, url, decision, reason, status, req_sha, resp_sha };
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const t0 = Date.now();
  const method = String(req.method || 'GET').toUpperCase();
  const body = await readBody(req);
  const source = String(req.headers['x-secgate-source'] || '');
  const actorClass: 'agent' | 'target' = source === 'target' ? 'target' : 'agent';
  const actor = actorClass === 'target' ? 'цель' : String(req.headers['x-secgate-actor'] || 'agent');
  const scanId = actorClass === 'target' ? activeScan : String(req.headers['x-secgate-scan'] || '') || null;

  const fwdHeaders: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.startsWith('x-secgate-') || k === 'proxy-connection' || k === 'proxy-authorization' || k === 'connection') continue;
    fwdHeaders[k] = v;
  }

  let url: URL;
  try {
    url = new URL(String(req.url));
    if (!/^https?:$/.test(url.protocol)) throw new Error('protocol');
  } catch {
    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ secgate: 'bad-request', reason: 'нужен абсолютный http(s) URL' }));
    return;
  }
  const host = url.hostname;
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  // Host — адрес цели, а не прокси: иначе виртуальные хосты (nginx) на dev-сервере партнёра ответят не тем сайтом
  fwdHeaders.host = url.host;
  const reqRaw = rawRequest(method, url.toString(), fwdHeaders, body);

  const deny = async (reason: string) => {
    const payload = Buffer.from(JSON.stringify({ secgate: 'blocked', reason, host, port }));
    const headers = { 'content-type': 'application/json; charset=utf-8', 'x-secgate-decision': 'deny' };
    const t = await record(scanId, actor, method, url.toString(), host, port, 'deny', reason, 403, Date.now() - t0, reqRaw, rawResponse(403, headers, payload));
    const sc = scanId ? scopes.get(scanId) : undefined;
    if (sc) {
      sc.blocked++;
      sc.onTraffic?.(t);
    }
    res.writeHead(403, { ...headers, 'x-secgate-traffic-id': String(t.id), 'x-secgate-req-sha': t.req_sha, 'x-secgate-resp-sha': t.resp_sha });
    res.end(payload);
  };

  const scope = scanId ? scopes.get(scanId) : undefined;
  if (!scope) return deny('нет активной проверки — без скоупа запрещено всё');
  if (!scope.rules.some((r) => matches(r, actorClass, host, port))) return deny(`${host}:${port} вне скоупа проверки`);
  const watchdog = actor === WATCHDOG;
  // стенд упал: агенты ждут, пока он поднимется, а не жгут шаги и бюджет об мёртвый порт
  if (actorClass === 'agent' && !watchdog && host.toLowerCase() !== CANARY_HOST) {
    if (scope.gate && !(await scope.gate) && !scope.dead) scope.dead = 'стенд не поднялся';
    if (scope.dead) {
      const payload = Buffer.from(JSON.stringify({ secgate: 'target-down', reason: scope.dead }));
      const headers = { 'content-type': 'application/json; charset=utf-8', 'x-secgate-decision': 'target-down' };
      const t = await record(scanId, actor, method, url.toString(), host, port, 'deny', 'стенд недоступен: ' + scope.dead, 503, Date.now() - t0, reqRaw, rawResponse(503, headers, payload));
      res.writeHead(503, { ...headers, 'x-secgate-traffic-id': String(t.id) });
      res.end(payload);
      return;
    }
  }
  if (actorClass === 'agent' && !watchdog) {
    if (scope.http >= scope.httpLimit) return deny('бюджет HTTP-запросов исчерпан');
    scope.http++;
    // чужой dev-сервер: не чаще rps запросов в секунду — очередь, а не отказ
    if (scope.rps) {
      const now = Date.now();
      const at = Math.max(now, scope.nextAt);
      scope.nextAt = at + 1000 / scope.rps;
      if (at > now) await new Promise((r) => setTimeout(r, at - now));
    }
  }
  let pinned: { address: string; family: number } | undefined;
  if (scope.remote && host.toLowerCase() !== CANARY_HOST) {
    const r = await resolveFor(host, port);
    if ('error' in r) return deny(r.error);
    pinned = r;
  }

  let status: number;
  let respHeaders: Record<string, string | string[] | undefined>;
  let respBody: Buffer;
  let transport = false;
  let error = '';
  if (host.toLowerCase() === CANARY_HOST) {
    // ловушка: если сюда пришла ЦЕЛЬ — значит, она скачивает URL, который ей подсунули (SSRF)
    status = 200;
    respHeaders = { 'content-type': 'text/plain; charset=utf-8' };
    respBody = Buffer.from(`SECGATE-CANARY ${url.pathname.replace(/^\//, '')}\nэтот ответ отдал scope-прокси, а не интернет\n`);
  } else {
    try {
      const r = await forward(url, method, fwdHeaders, body, { pinned, insecureTls: scope.insecureTls });
      status = r.status;
      respHeaders = r.headers;
      respBody = r.body;
    } catch (e) {
      status = 502;
      transport = true;
      error = e instanceof Error ? `${(e as NodeJS.ErrnoException).code || ''} ${e.message}`.trim() : String(e);
      respHeaders = { 'content-type': 'application/json; charset=utf-8' };
      respBody = Buffer.from(JSON.stringify({ secgate: 'upstream-error', reason: e instanceof Error ? e.message : String(e) }));
    }
  }

  const t = await record(scanId, actor, method, url.toString(), host, port, 'allow', transport ? 'в скоупе · нет связи с целью' : 'в скоупе', status, Date.now() - t0, reqRaw, rawResponse(status, respHeaders, respBody));
  t.transport = transport;
  if (error) t.error = error;
  t.ms = Date.now() - t0;
  scope.onTraffic?.(t);
  const out: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(respHeaders)) {
    if (v == null || k === 'transfer-encoding' || k === 'connection' || k === 'content-length') continue;
    out[k] = v;
  }
  out['x-secgate-decision'] = 'allow';
  out['x-secgate-traffic-id'] = String(t.id);
  out['x-secgate-req-sha'] = t.req_sha;
  out['x-secgate-resp-sha'] = t.resp_sha;
  res.writeHead(status, out);
  res.end(respBody);
}

export function startScopeProxy(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      try {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ secgate: 'proxy-error', reason: String(e) }));
      } catch {
        /* ответ уже ушёл */
      }
    });
  });
  // HTTPS-туннели (CONNECT) не открываем: содержимое не проверить — значит, запрещено
  server.on('connect', (req: http.IncomingMessage, socket: import('node:net').Socket) => {
    const [host, p] = String(req.url || '').split(':');
    const actor = String(req.headers['x-secgate-actor'] || (req.headers['x-secgate-source'] === 'target' ? 'цель' : 'agent'));
    void record(activeScan, actor, 'CONNECT', String(req.url), host, Number(p) || 443, 'deny', 'CONNECT-туннели запрещены', 403, 0, `CONNECT ${req.url}`, 'HTTP/1.1 403');
    socket.end('HTTP/1.1 403 Forbidden\r\nx-secgate-decision: deny\r\n\r\n');
  });
  return new Promise((resolve) => server.listen(ports.proxy, '127.0.0.1', () => resolve(server)));
}
