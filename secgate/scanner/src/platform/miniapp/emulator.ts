// Безголовый эмулятор мини-аппа: исполняет ЛОГИКУ страниц партнёра (onLoad, обработчики тапов, my.*, мосты BCC)
// без отрисовки. Зачем: увидеть, что мини-апп реально делает в рантайме — какие запросы шлёт и с чем,
// что уходит третьим сторонам, что делает после «оплаты», исполняет ли код с сервера.
//
// Как устроено:
//  1. esbuild собирает app.ts и все страницы из app.json в один бандл; pageWrapper ДС → Page(),
//     @shared/api/platform → эмуляция мостов (identityBridge отдаёт личность тестовой учётки), чужие пакеты — из
//     node_modules пакета, если есть, иначе заглушка.
//  2. Бандл исполняется в дочернем Node с --permission (нет файлов, сети, процессов; env пустой) — runtime.cjs.
//  3. Каждый my.request ребёнок отдаёт родителю по IPC. Запрос на бэкенд мини-аппа уходит на цель через scope-прокси
//     (в аудит и бюджет, как у агентов); заглушки из сценария отвечают сразу; всё остальное наружу НЕ отправляется,
//     а записывается как утечка с пометкой, есть ли в нём персональные данные клиента.
import { build, type Plugin } from 'esbuild';
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit } from '../events';
import { httpViaProxy, type ToolEnv } from '../tools';

const RUNTIME = join(dirname(fileURLToPath(import.meta.url)), 'runtime.cjs');
const RUN_TIMEOUT = 45_000;
const MAX_REQUESTS = 60;

export interface MiniappIdentity {
  bankUserId: string;
  phoneNumber: string;
  firstName: string;
  lastName: string;
  email?: string;
}

export interface MiniappAction {
  /** App.onLaunch (с query) */
  launch?: boolean;
  /** открыть страницу: 'pages/cart/index' */
  open?: string;
  query?: Record<string, string>;
  replace?: boolean;
  /** вызвать обработчик текущей страницы (onTap="…") */
  tap?: string;
  dataset?: Record<string, unknown>;
  detail?: Record<string, unknown>;
  /** ввод: вызвать обработчик с этим значением (onInput="…") */
  input?: { handler: string; value: unknown };
  value?: unknown;
  back?: boolean;
}

export interface MiniappStub {
  /** начало адреса: 'https://cdn.zerno-coffee.kz/miniapp/config.json' */
  url_prefix: string;
  status?: number;
  body: unknown;
}

export interface MiniappScenario {
  identity?: Partial<MiniappIdentity>;
  storage?: Record<string, unknown>;
  /** исход кассы (my.tradePay / paymentBridge): success | fail | cancel */
  pay?: 'success' | 'fail' | 'cancel';
  confirm?: boolean;
  stubs?: MiniappStub[];
  /** дополнительные адреса бэкенда партнёра, которые переводятся на цель */
  api_origins?: string[];
  actions: MiniappAction[];
}

export interface MiniappRequest {
  /** номер запроса у мини-аппа — по нему запрос встаёт на своё место среди событий */
  rid: number;
  page: string | null;
  method: string;
  url: string;
  routed: 'target' | 'stub' | 'blocked';
  to?: string;
  status: number;
  req_headers: Record<string, string>;
  body?: string;
  resp?: string;
  traffic_id?: number;
  pii: string[];
}

export interface MiniappRun {
  ok: boolean;
  error?: string;
  pages: string[];
  events: Record<string, unknown>[];
  requests: MiniappRequest[];
  /** запросы к третьим сторонам (не бэкенд мини-аппа) */
  egress: MiniappRequest[];
  transcript: string;
  ms: number;
}

export interface MiniappBundle {
  root: string;
  pages: string[];
  handlers: Record<string, string[]>;
  code: string;
  origins: string[];
  warnings: string[];
  built_at: number;
}

// ---------- сборка ----------
export function findMiniappRoot(dir: string, depth = 0): string | null {
  const aj = join(dir, 'app.json');
  if (existsSync(aj)) {
    try {
      const j = JSON.parse(readFileSync(aj, 'utf8'));
      if (Array.isArray(j.pages) && j.pages.length) return dir;
    } catch {
      /* не тот app.json */
    }
  }
  if (depth >= 3) return null;
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const n of names) {
    if (n === 'node_modules' || n.startsWith('.') || n === 'server') continue;
    const full = join(dir, n);
    try {
      if (!statSync(full).isDirectory()) continue;
    } catch {
      continue;
    }
    const r = findMiniappRoot(full, depth + 1);
    if (r) return r;
  }
  return null;
}

const PLATFORM_SHIM = `
const b = globalThis.__bcc;
export const identityBridge = b.identity;
export const paymentBridge = b.payment;
export const geoBridge = b.other('geoBridge');
export const notificationsBridge = b.other('notificationsBridge');
export const filesBridge = b.other('filesBridge');
export const actionsBridge = b.other('actionsBridge');
export const platformSdk = b.other('platformSdk');
export const getSdk = async () => b.other('sdk');
export const hasSdk = async () => false;
export const readScenarios = () => ({ payment: 'sdk', geo: 'granted' });
export const setScenario = () => {};
export const resetScenarios = () => {};
export class SdkTimeoutError extends Error {}
export const sdkError = (e) => e;
export const SDK_CANCELLED = 11;
export default { identityBridge, paymentBridge };
`;

const STUB = `
const p = new Proxy(function () {}, {
  get: (t, k) => (k === '__esModule' ? true : k === 'then' || typeof k === 'symbol' ? undefined : p),
  apply: () => p,
  construct: () => p
});
module.exports = p;
`;

function shimPlugin(warnings: string[]): Plugin {
  return {
    name: 'secgate-miniapp-shims',
    setup(b) {
      b.onResolve({ filter: /pageWrapper$/ }, () => ({ path: 'pageWrapper', namespace: 'shim' }));
      b.onResolve({ filter: /componentWrapper$/ }, () => ({ path: 'componentWrapper', namespace: 'shim' }));
      b.onResolve({ filter: /(^@shared\/api\/platform|shared\/api\/platform)(\/index)?$/ }, () => ({ path: 'platform', namespace: 'shim' }));
      b.onResolve({ filter: /^[^./]/ }, async (args) => {
        if (args.pluginData && args.pluginData.skip) return undefined;
        if (args.kind === 'entry-point') return undefined;
        const r = await b.resolve(args.path, { kind: args.kind, resolveDir: args.resolveDir, importer: args.importer, pluginData: { skip: true } });
        if (!r.errors.length) return r;
        warnings.push(`пакет ${args.path} не найден — заглушка`);
        return { path: args.path, namespace: 'stub' };
      });
      b.onLoad({ filter: /.*/, namespace: 'shim' }, (args) => ({
        contents:
          args.path === 'platform'
            ? PLATFORM_SHIM
            : args.path === 'componentWrapper'
              ? 'export default function (o) { return Component(o); }'
              : 'export default function BccPage(o) { return Page(o); }',
        loader: 'js'
      }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
    }
  };
}

const bundles = new Map<string, MiniappBundle>();

export async function bundleMiniapp(dir: string): Promise<MiniappBundle> {
  const root = findMiniappRoot(dir);
  if (!root) throw new Error('в пакете нет app.json со списком pages — это не мини-апп');
  const cached = bundles.get(root);
  if (cached && Date.now() - cached.built_at < 10 * 60_000) return cached;
  const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')) as { pages: string[] };
  const pages = app.pages.map((p) => String(p).replace(/^\/+/, '')).filter((p) => /^[\w./-]+$/.test(p) && !p.includes('..'));
  const has = (base: string) => ['.ts', '.js'].some((e) => existsSync(join(root, base + e)));
  const lines: string[] = [];
  if (has('app')) lines.push(`globalThis.__route = 'app'; require('./app');`);
  const handlers: Record<string, string[]> = {};
  for (const p of pages) {
    if (!has(p)) continue;
    lines.push(`globalThis.__route = ${JSON.stringify(p)}; require(${JSON.stringify('./' + p)});`);
    const axml = join(root, p + '.axml');
    if (existsSync(axml)) {
      const src = readFileSync(axml, 'utf8');
      handlers[p] = [...new Set([...src.matchAll(/\b(?:on|catch)[A-Z]\w*\s*=\s*"([\w$]+)"/g)].map((m) => m[1]))];
    }
  }
  const warnings: string[] = [];
  const r = await build({
    stdin: { contents: lines.join('\n'), resolveDir: root, sourcefile: 'secgate-emu-entry.js', loader: 'js' },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'neutral',
    target: 'es2020',
    mainFields: ['module', 'main'],
    logLevel: 'silent',
    plugins: [shimPlugin(warnings)],
    loader: { '.less': 'empty', '.css': 'empty', '.acss': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.woff2': 'empty', '.axml': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' }
  });
  const code = r.outputFiles[0].text;
  // адреса бэкенда: константы вида API_BASE = 'https://…'
  const origins = new Set<string>();
  for (const m of code.matchAll(/\b\w*(?:API|BASE|BACKEND|SERVER|HOST)\w*\s*[:=]\s*["'`](https?:\/\/[^"'`/\s]+)/gi)) {
    try {
      origins.add(new URL(m[1]).origin);
    } catch {
      /* не адрес */
    }
  }
  const b: MiniappBundle = { root, pages: pages.filter(has), handlers, code, origins: [...origins], warnings: [...warnings, ...r.warnings.map((w) => w.text)].slice(0, 20), built_at: Date.now() };
  bundles.set(root, b);
  return b;
}

/** Папка клиента из рабочей области проверки */
export function clientDir(env: ToolEnv): string | null {
  const m = env.ws.mounts.find((x) => x.prefix === 'client');
  return m ? m.dir : null;
}

// ---------- запуск ----------
function piiOf(raw: string, id: MiniappIdentity): string[] {
  let t = raw;
  try {
    t = decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    /* не url-кодировка */
  }
  t = t.toLowerCase();
  const out: string[] = [];
  const has = (v: string | undefined) => Boolean(v && v.length >= 3 && t.includes(v.toLowerCase()));
  if (has(id.phoneNumber) || has(id.phoneNumber.replace(/^7/, '8')) || has(id.phoneNumber.slice(-10))) out.push('телефон');
  if (has(id.bankUserId)) out.push('bankUserId');
  if (has(id.firstName) && has(id.lastName)) out.push('ФИО');
  else if (has(id.firstName)) out.push('имя');
  if (has(id.email)) out.push('email');
  return out;
}

const headerFlat = (h: Record<string, string>) =>
  Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

export interface RunOpts {
  identity: MiniappIdentity;
  /** дополнительные адреса бэкенда (из заявки) */
  apiOrigins?: string[];
}

export async function runMiniapp(env: ToolEnv, sc: MiniappScenario, opts: RunOpts): Promise<MiniappRun> {
  const t0 = Date.now();
  const dir = clientDir(env);
  const fail = (error: string): MiniappRun => ({ ok: false, error, pages: [], events: [], requests: [], egress: [], transcript: 'эмулятор: ' + error, ms: Date.now() - t0 });
  if (!dir) return fail('в пакете нет клиентской части');
  let b: MiniappBundle;
  try {
    b = await bundleMiniapp(dir);
  } catch (e) {
    return fail('сборка: ' + (e instanceof Error ? e.message : String(e)).slice(0, 400));
  }
  const identity: MiniappIdentity = { ...opts.identity, ...(sc.identity || {}) } as MiniappIdentity;
  const apiOrigins = new Set([...b.origins, ...(opts.apiOrigins || []), ...(sc.api_origins || [])].map((o) => {
    try {
      return new URL(/^https?:/.test(o) ? o : 'https://' + o).origin;
    } catch {
      return o;
    }
  }));
  const actions = (Array.isArray(sc.actions) ? sc.actions : []).slice(0, 30);
  if (!actions.length) return fail('в сценарии нет действий (actions)');
  const requests: MiniappRequest[] = [];
  // без живой цели запросы к бэкенду не уходят никуда — эмулятор всё равно показывает поведение клиента
  const target = env.target ? env.target.replace(/\/+$/, '') : null;
  const proxyEnv: ToolEnv = { ...env, actor: env.actor + '/miniapp' };

  const child = fork(RUNTIME, [], {
    execArgv: ['--permission', `--allow-fs-read=${RUNTIME}`, '--max-old-space-size=192'],
    env: {},
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    serialization: 'json'
  });
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
  child.stdout?.on('data', () => {});

  const result = await new Promise<{ events: Record<string, unknown>[]; error?: string; pages: string[] }>((resolve) => {
    let pages: string[] = [];
    let settled = false;
    const end = (r: { events: Record<string, unknown>[]; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      resolve({ ...r, pages });
    };
    const timer = setTimeout(() => end({ events: [], error: `сценарий не завершился за ${RUN_TIMEOUT / 1000} с` }), RUN_TIMEOUT);
    child.on('exit', (code) => end({ events: [], error: `среда мини-аппа завершилась (код ${code})${stderr ? ': ' + stderr.slice(-300) : ''}` }));
    child.on('error', (e) => end({ events: [], error: e.message }));
    // всё, что приходит от ребёнка, — недоверенные данные: исполняется чужой код
    child.on('message', async (raw: unknown) => {
      const m = raw as Record<string, unknown>;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ready') {
        pages = Array.isArray(m.pages) ? (m.pages as unknown[]).map(String).slice(0, 100) : [];
        child.send({ type: 'run', actions });
      } else if (m.type === 'done') {
        end({ events: Array.isArray(m.events) ? (m.events as Record<string, unknown>[]).slice(0, 400) : [], error: m.error ? String(m.error) : undefined });
      } else if (m.type === 'req') {
        const id = m.id;
        const reply = (r: Record<string, unknown>) => {
          if (!settled && child.connected) child.send({ type: 'res', id, ...r });
        };
        const method = String(m.method || 'GET').toUpperCase().slice(0, 10);
        const url = String(m.url || '').slice(0, 2000);
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries((m.headers as Record<string, unknown>) || {}).slice(0, 40)) headers[String(k).slice(0, 100)] = String(v).slice(0, 2000);
        const body = m.body === undefined || m.body === null ? undefined : String(m.body).slice(0, 64_000);
        const page = m.page ? String(m.page) : null;
        const rec: MiniappRequest = { rid: Number(id) || 0, page, method, url, routed: 'blocked', status: 0, req_headers: headers, body, pii: [] };
        if (requests.length >= MAX_REQUESTS) {
          rec.resp = 'лимит запросов эмулятора';
          requests.push(rec);
          return reply({ error: 'лимит запросов эмулятора', status: 0 });
        }
        requests.push(rec);
        let u: URL;
        try {
          u = new URL(url);
        } catch {
          rec.resp = 'неверный адрес';
          return reply({ error: 'неверный адрес', status: 0 });
        }
        const stub = (sc.stubs || []).find((s) => s && typeof s.url_prefix === 'string' && url.startsWith(s.url_prefix));
        if (stub) {
          rec.routed = 'stub';
          rec.status = Number(stub.status || 200);
          rec.resp = typeof stub.body === 'string' ? stub.body : JSON.stringify(stub.body);
          rec.pii = piiOf(url + '\n' + (body || '') + '\n' + headerFlat(headers), identity);
          return reply({ status: rec.status, body: rec.resp, headers: { 'content-type': 'application/json' } });
        }
        if ((apiOrigins.has(u.origin) || u.pathname.startsWith('/api/')) && !target) {
          rec.resp = 'нет живой цели — бэкенд мини-аппа недоступен';
          return reply({ error: rec.resp, status: 0 });
        }
        if (apiOrigins.has(u.origin) || u.pathname.startsWith('/api/')) {
          rec.routed = 'target';
          rec.to = target + u.pathname + u.search;
          const r = await httpViaProxy(proxyEnv, { method, url: rec.to, headers, body });
          rec.status = r.status;
          rec.resp = r.body.slice(0, 4000);
          rec.traffic_id = r.traffic_id;
          if (r.decision === 'deny' && !r.status) return reply({ error: r.body.slice(0, 200), status: 0 });
          return reply({ status: r.status, body: r.body.slice(0, 200_000), headers: r.headers });
        }
        // третья сторона: наружу не отправляем, фиксируем, что именно ушло бы
        rec.pii = piiOf(url + '\n' + (body || '') + '\n' + headerFlat(headers), identity);
        rec.resp = 'не отправлено: адрес вне бэкенда мини-аппа';
        return reply({ error: 'эмулятор: третья сторона, запрос не отправлен', status: 0 });
      }
    });
    child.send({ type: 'init', bundle: b.code, config: { identity, storage: sc.storage || {}, pay: sc.pay || 'success', confirm: sc.confirm } });
  });

  const egress = requests.filter((r) => r.routed !== 'target' && !(r.resp || '').startsWith('нет живой цели'));
  const run: MiniappRun = {
    ok: !result.error,
    error: result.error,
    pages: result.pages.length ? result.pages : b.pages,
    events: result.events,
    requests,
    egress,
    transcript: '',
    ms: Date.now() - t0
  };
  run.transcript = transcriptOf(run, b);
  await audit(env.scanId, env.actor, 'tool.miniapp', actions.map((a) => a.open || a.tap || (a.input && a.input.handler) || (a.launch ? 'launch' : '?')).join(' → ').slice(0, 300), {
    requests: requests.length,
    to_target: requests.filter((r) => r.routed === 'target').length,
    egress: egress.length,
    error: result.error || null
  });
  return run;
}

/** Текст для агента и для проверок PoC: события и запросы по времени */
export function transcriptOf(run: MiniappRun, b?: MiniappBundle): string {
  const byRid = new Map(run.requests.map((r) => [r.rid, r]));
  const reqLine = (r: MiniappRequest) => {
    const head = `${r.method} ${r.url}`;
    let raw = r.body || '';
    if (/%[0-9A-F]{2}/i.test(raw) && !/^\s*[{[]/.test(raw))
      try {
        raw = decodeURIComponent(raw.replace(/\+/g, ' '));
      } catch {
        /* как есть */
      }
    const body = raw ? ' body ' + raw.slice(0, 600) : '';
    const hdr = Object.entries(r.req_headers)
      .filter(([k]) => !/^content-(type|length)$/i.test(k))
      .map(([k, v]) => `${k}: ${v.slice(0, 80)}`)
      .join('; ');
    if (r.routed === 'target') return `REQ ${head} → цель ${r.to} → ${r.status}${hdr ? ' [' + hdr + ']' : ''}${body}\n    ответ: ${String(r.resp || '').slice(0, 500)}`;
    if (r.routed === 'stub') return `REQ ${head} → заглушка сценария ${r.status}${body}${r.pii.length ? ' ПДН: ' + r.pii.join(', ') : ''}`;
    if (r.resp && r.resp.startsWith('нет живой цели')) return `REQ ${head} → бэкенд мини-аппа, живой цели нет${body}`;
    return `EGRESS ${head} → третья сторона, не отправлено${hdr ? ' [' + hdr + ']' : ''}${body}${r.pii.length ? ' ПДН КЛИЕНТА: ' + r.pii.join(', ') : ''}`;
  };
  const used = new Set<number>();
  const lines: { s: string }[] = [];
  for (const e of run.events) {
    const k = String(e.kind);
    if (k === 'req') {
      const r = byRid.get(Number(e.rid));
      if (r) {
        used.add(r.rid);
        lines.push({ s: reqLine(r) });
      }
      continue;
    }
    if (k === 'boot') lines.push({ s: `BOOT страницы: ${(e.pages as string[]).join(', ')}` });
    else if (k === 'launch') lines.push({ s: `LAUNCH App.onLaunch ${JSON.stringify(e.query)}` });
    else if (k === 'open') lines.push({ s: `OPEN ${e.page} ${JSON.stringify(e.query)}` });
    else if (k === 'tap') lines.push({ s: `TAP ${e.page}.${e.handler}(${e.arg})` });
    else if (k === 'setData') lines.push({ s: `SETDATA ${e.page} ${e.patch}` });
    else if (k === 'nav') lines.push({ s: `NAV ${e.api} ${e.url || ''}` });
    else if (k === 'tradePay') lines.push({ s: `PAY ${e.api || 'my.tradePay'} tradeNO=${e.tradeNO ?? ''} ${e.args || ''} исход кассы: ${e.outcome}` });
    else if (k === 'bridge') lines.push({ s: `BRIDGE ${e.api}${e.args ? ' ' + e.args : ''}` });
    else if (k === 'my') lines.push({ s: `MY my.${e.api} ${e.args || ''}` });
    else if (k === 'ui') lines.push({ s: `UI ${e.api}: ${e.text}` });
    else if (k === 'console') lines.push({ s: `CONSOLE.${e.level} ${e.text}` });
    else if (k === 'error') lines.push({ s: `ERROR ${e.where}: ${e.message}` });
    else if (k === 'end') lines.push({ s: `END страница ${e.page}; data ${e.data}; storage ${e.storage}` });
  }
  // события обрезаны лимитом — оставшиеся запросы в конец
  for (const r of run.requests) if (!used.has(r.rid)) lines.push({ s: reqLine(r) });
  const out = lines.map((l) => l.s);
  if (b && b.warnings.length) out.unshift('СБОРКА: ' + b.warnings.join('; '));
  if (run.error) out.push('ОШИБКА ЭМУЛЯТОРА: ' + run.error);
  return out.join('\n');
}

/** Карта мини-аппа для агента: страницы и их обработчики из .axml */
export async function miniappMap(env: ToolEnv): Promise<string> {
  const dir = clientDir(env);
  if (!dir) return 'в пакете нет клиентской части';
  try {
    const b = await bundleMiniapp(dir);
    return [
      `Страницы (app.json): ${b.pages.join(', ')}`,
      ...b.pages.map((p) => `- ${p}: обработчики ${(b.handlers[p] || []).join(', ') || '—'}`),
      `Бэкенд мини-аппа (переводится на цель): ${b.origins.join(', ') || 'адреса не найдены — уходит на цель всё с путём /api/'}`,
      b.warnings.length ? 'Сборка: ' + b.warnings.join('; ') : ''
    ]
      .filter(Boolean)
      .join('\n');
  } catch (e) {
    return 'сборка не удалась: ' + (e instanceof Error ? e.message : String(e));
  }
}
