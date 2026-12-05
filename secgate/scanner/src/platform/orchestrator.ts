// Оркестратор — обычный код, не LLM: этапы, бюджеты, очередь исполнителей, передача верификатору.
//   1. Планирование: правила → Планировщик пишет гипотезы на доску → Скептик отсекает слабые
//   2. Исполнение: исполнители (эндпоинт × класс) параллельно, в рамках бюджета → PoC
//   3. Верификатор повторяет каждый PoC с нуля; не повторилось — находки нет
//   4. Отчёт, риск, рекомендация → решение оператора
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../env';
import { buildInventory, inventoryBrief } from '../inventory';
import { runRules } from '../rules';
import { orchestratorName } from '../llm/orchestrator';
import { mountsFromTarget, Workspace } from '../workspace';
import type { Finding, Severity, Submission, Usage } from '../types';
import { CANARY_HOST, DEFAULT_BUDGET, emptySpent, paths, ports, TARGET_URL, type Budget, type Spent } from './config';
import { one, q } from './db';
import { attachRoot, audit, detachRoot, say } from './events';
import { closeScope, registerScope, WATCHDOG, type ScopeRule, type TrafficRecord } from './scope-proxy';
import { memSearch, memWrite, type ToolEnv } from './tools';
import { buildProbe, CLASSES, clientRuntimePlan, heuristicPlan, heuristicSkeptic, type CrawlSummary, type HypDraft, type LabFixtures, type SkepticVerdict } from './playbook';
import { answerOperator, llmPlan, llmSkeptic, llmWorker, modelName, rootReview, type RootState, type WorkerOutcome } from './agents';
import {
  addDirective,
  allFacts,
  attachSession,
  cachedVerdict,
  codeHash,
  directives as getDirectives,
  normEndpoint,
  emptyUsage,
  fingerprint,
  rememberVerdict,
  saveFact,
  startSession,
  type AgentSession
} from './sessions';
import { runPoc, type Poc, type PocRun } from './poc';
import { onTargetExit, waitTarget } from './lab';
import { remoteTarget, sandboxTarget, targetFromRecord, targetRecord, validateDast, hostLabel, type TargetSpec } from './target';
import { httpViaProxy } from './tools';
import { TargetWatch, pathOf, type CrashEvent } from './target-watch';
import { runSca, type ScaSummary } from './sca';
import { bundleMiniapp, findMiniappRoot, runMiniapp } from './miniapp/emulator';
import { buildFixCheck, prevFindings, prevScanFor, replayPrev, replayable, type NewRow, type Replay } from './fixcheck';
import { notifyDecision } from './mpaas';
import { makePlan } from '../agent/planner';
import { runHunter } from '../agent/hunter';
import { verifyFindings } from '../agent/verifier';
import { mergeFindings } from '../merge';

const SEV_W: Record<string, number> = { critical: 40, high: 20, medium: 8, low: 2, info: 0 };
const SEV_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export interface StartOptions {
  testbed: string;
  useLlm?: boolean;
  budget?: Partial<Budget>;
  operator?: string;
  /** не перепроверять гипотезы, уже проверенные на том же коде (по умолчанию — да) */
  reuse?: boolean;
}

interface Run {
  id: string;
  abort: boolean;
  deadline: number;
  budget: Budget;
  spent: Spent;
  usage: Usage;
  root: AgentSession | null;
  /** сторож песочницы: процесс цели завершился — пауза агентов до подъёма */
  sandboxWatch?: TargetWatch;
}

const ROLE_RU: Record<string, string> = {
  orchestrator: 'Оркестратор',
  planner: 'Планировщик',
  skeptic: 'Скептик',
  worker: 'Исполнитель',
  verifier: 'Верификатор',
  'scope-proxy': 'Граница',
  rules: 'Правила',
  system: 'Система',
  operator: 'Оператор'
};

let current: Run | null = null;

onTargetExit((code) => {
  if (!current) return;
  void say(current.id, 'system', 'target-down', `Процесс цели завершился (код ${code}) — сервер партнёра упал. Супервизор стенда поднимает его заново.`);
  current.sandboxWatch?.onExit();
});

/** Находки «отказ в обслуживании» из падений, которые записал сторож стенда (одна на запрос-виновник) */
export function crashRows(crashes: CrashEvent[], endpoints: { method: string; path: string; file: string; line: number }[], remote: boolean): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const brief = (t: TrafficRecord) => ({ traffic_id: t.id, actor: t.actor, method: t.method, url: t.url, status: t.status, error: t.error || '', req_sha: t.req_sha, resp_sha: t.resp_sha });
  // /api/orders/abc и /api/orders/my — одна дыра в GET /api/orders/:id: группируем по шаблону маршрута
  const route = (t: TrafficRecord) => {
    const segs = pathOf(t.url).split('/');
    const ep = endpoints.find((e) => {
      const ps = e.path.split('/');
      return e.method === t.method.toUpperCase() && ps.length === segs.length && ps.every((p, i) => p.startsWith(':') || p.startsWith('{') || p === segs[i]);
    });
    return { ep, key: ep ? `${ep.method} ${ep.path}` : `${t.method} ${pathOf(t.url)}` };
  };
  const groups = new Map<string, { ep?: (typeof endpoints)[number]; events: CrashEvent[] }>();
  for (const c of crashes) {
    const s = c.suspects[0];
    const r = s ? route(s) : { ep: undefined, key: `неизвестный запрос · ${c.at}` };
    const g = groups.get(r.key) || { ep: r.ep, events: [] };
    g.events.push(c);
    groups.set(r.key, g);
  }
  for (const [key, { ep, events }] of groups) {
    const c = events[0];
    const s = c.suspects[0];
    const sure = events.every((e) => e.suspects[0] && e.first_fail && e.suspects[0].id === e.first_fail.id);
    const where = remote ? 'Dev-сервер партнёра' : 'Сервер партнёра';
    const down = events.every((e) => e.recovered)
      ? `каждый раз снова отвечал примерно через ${Math.max(1, Math.round(Math.max(...events.map((e) => e.down_ms)) / 1000))} с`
      : 'в последний раз так и не поднялся';
    const triggers = [...new Set(events.map((e) => e.suspects[0]).filter(Boolean).map((t) => pathOf(t!.url)))];
    out.push({
      hypothesis_id: null,
      title: s ? `${where} падает от запроса ${key}${events.length > 1 ? ` (${events.length} раза)` : ''}` : `${where} упал во время проверки`,
      severity: 'high',
      category: 'config',
      side: 'server',
      file: ep?.file || '',
      line: ep?.line || 0,
      code_evidence: triggers.length ? triggers.map((p) => `${s!.method} ${p}`).join('\n') : '',
      plain: s
        ? `Во время проверки сервис ${events.length > 1 ? `падал ${events.length} раза` : 'перестал отвечать'} ${sure ? 'прямо на запросе' : 'сразу после запросов'} ${key}${triggers.length ? ` (${triggers.slice(0, 4).join(', ')})` : ''} и ${down}. Такой запрос может отправить любой клиент — и положить мини-апп для всех.`
        : `Во время проверки сервис перестал отвечать и ${down}. Что именно его уронило, по трафику не определить — смотрите журнал сервера на ${c.at}.`,
      impact: 'Отказ в обслуживании: мини-апп партнёра недоступен всем клиентам банка, пока сервер не перезапустят; запрос можно повторять бесконечно.',
      fix: 'Найти в журнале сервера исключение в момент падения; проверять входные данные и результат запросов к БД (пользователь/заказ может не найтись), ловить ошибки в async-обработчиках, держать процесс под супервизором (pm2, systemd, Kubernetes) с автоперезапуском.',
      poc: null,
      proof: {
        target_down: {
          at: c.at,
          via: c.via,
          recovered: events.every((e) => e.recovered),
          down_ms: Math.max(...events.map((e) => e.down_ms)),
          times: events.length,
          sure,
          suspects: sure ? events.map((e) => brief(e.suspects[0])) : c.suspects.map(brief),
          first_fail: c.first_fail ? brief(c.first_fail) : null,
          prior: c.prior.map(brief)
        }
      },
      status: 'observed',
      source: 'watchdog',
      rule_id: null
    });
  }
  return out;
}

export function runningScan(): string | null {
  return current ? current.id : null;
}

export function stopScan(id: string): boolean {
  if (!current || current.id !== id) return false;
  current.abort = true;
  return true;
}

export function listTestbeds(): { name: string; app_id: string; app_name: string; partner: string; version: string; has_lab: boolean }[] {
  const dir = paths.testbed;
  const out: { name: string; app_id: string; app_name: string; partner: string; version: string; has_lab: boolean }[] = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const m = f.match(/^(.+)\.submission\.json$/);
    if (!m || !existsSync(join(dir, m[1]))) continue;
    const s = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Submission;
    out.push({ name: m[1], app_id: s.app_id, app_name: s.app_name || s.app_id, partner: s.partner || '', version: s.version, has_lab: existsSync(join(dir, m[1] + '.lab.json')) });
  }
  return out;
}

function newId(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `S-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function pool<T>(items: T[], limit: number, fn: (item: T, slot: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async (_, slot) => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i], slot);
      }
    })
  );
}

const fmtDur = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
};

export async function startScan(o: StartOptions): Promise<string> {
  if (current) throw new Error(`уже идёт проверка ${current.id} — дождитесь её окончания`);
  const subPath = join(paths.testbed, `${o.testbed}.submission.json`);
  const targetDir = join(paths.testbed, o.testbed);
  if (!/^[\w.-]+$/.test(o.testbed) || !existsSync(subPath) || !existsSync(targetDir)) throw new Error(`нет такого стенда: ${o.testbed}`);
  const submission = JSON.parse(readFileSync(subPath, 'utf8')) as Submission & { dast?: unknown };
  const labPath = join(paths.testbed, `${o.testbed}.lab.json`);
  const fx: LabFixtures | null = existsSync(labPath) ? (JSON.parse(readFileSync(labPath, 'utf8')) as LabFixtures) : null;
  // dev-сервер партнёра из заявки важнее своего стенда: проверяем то, что реально поедет в продакшен
  const target = submission.dast ? remoteTarget(validateDast(submission.dast)) : fx ? sandboxTarget(fx) : null;
  return startScanDir(targetDir, submission, target, o, o.testbed);
}

/** Проверка произвольного каталога — например, пакета, пришедшего из mPaaS (без стенда) */
export async function startScanDir(targetDir: string, submission: Submission, target: TargetSpec | null, o: Omit<StartOptions, 'testbed'>, label: string): Promise<string> {
  if (current) throw new Error(`уже идёт проверка ${current.id} — дождитесь её окончания`);
  const useLlm = Boolean(o.useLlm) && config.hasDeepseek();
  const budget: Budget = { ...DEFAULT_BUDGET, ...(o.budget || {}) };
  const id = newId();
  const run: Run = {
    id,
    abort: false,
    deadline: Date.now() + budget.minutes * 60_000,
    budget,
    spent: emptySpent(),
    usage: emptyUsage(),
    root: null
  };
  const engine = useLlm
    ? { mode: 'llm', planner: orchestratorName(), skeptic: orchestratorName(), workers: 'deepseek', verifier: 'replay' }
    : { mode: 'playbook', planner: 'эвристики', skeptic: 'эвристики', workers: 'библиотека проверок', verifier: 'replay' };
  await q(
    `INSERT INTO scans (id, app_id, app_name, partner, version, application_id, target_dir, target_url, status, stage, mode, engine, budget, spent, started_at, target)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'running','planning',$9,$10,$11,$12, now(), $13)`,
    [id, submission.app_id, submission.app_name || submission.app_id, submission.partner || '', submission.version, submission.application_id || '', targetDir, target ? target.base_url : null, engine.mode, JSON.stringify(engine), JSON.stringify(budget), JSON.stringify(run.spent), target ? JSON.stringify(targetRecord(target)) : null]
  );
  await audit(id, o.operator || 'operator', 'scan.start', label, { useLlm, budget, target: target ? { kind: target.kind, base_url: target.base_url } : null });
  if (target && target.kind === 'remote')
    await audit(id, o.operator || 'operator', 'dast.consent', `${target.base_url}: ${target.consent?.reference || ''}`, { consent: target.consent, hosts: target.hosts, rps: target.rps, destructive: target.destructive });
  current = run;
  const root = await startSession(id, { role: 'root', title: 'Главный агент', parentUsage: run.usage, model: useLlm ? modelName() : 'код оркестратора' });
  run.root = root;
  attachRoot(id, (actor, _kind, text) => root.msg('note', 'note', `${ROLE_RU[actor] || actor}: ${text}`));
  void execute(run, submission, targetDir, target, useLlm, o).finally(() => {
    detachRoot(id);
    current = null;
  });
  return id;
}

/** Токены, которые считаются в бюджет: попадания в кеш DeepSeek — с весом 0.1 (они и стоят примерно в 10 раз дешевле) */
function billableTokens(u: Usage): number {
  const cache = u.deepseek_cache || 0;
  return Math.round(u.deepseek_input - cache * 0.9 + u.deepseek_output + u.claude_input + u.claude_output);
}

async function saveSpent(run: Run) {
  run.spent.llm_tokens = billableTokens(run.usage);
  run.spent.llm_calls = run.usage.llm_calls;
  run.spent.llm_cache = run.usage.deepseek_cache || 0;
  await q('UPDATE scans SET spent = $2 WHERE id = $1', [run.id, JSON.stringify(run.spent)]);
}

function budgetStop(run: Run): string | null {
  if (run.abort) return 'оператор остановил проверку';
  if (Date.now() > run.deadline) return `вышло время (${run.budget.minutes} мин)`;
  if (run.spent.http_requests >= run.budget.http_requests) return 'исчерпан бюджет HTTP-запросов';
  if (billableTokens(run.usage) >= run.budget.llm_tokens) return 'исчерпан бюджет токенов';
  return null;
}

/** Сжатое состояние проверки для главного агента: итоги, факты, указания — без транскриптов */
async function rootState(scanId: string, brief: string): Promise<RootState> {
  const hy = await q<{ id: string; title: string; class: string; endpoint: string; status: string; result_note: string | null; skeptic_note: string | null }>(
    'SELECT id, title, class, endpoint, status, result_note, skeptic_note FROM hypotheses WHERE scan_id = $1 ORDER BY id',
    [scanId]
  );
  return {
    brief,
    hypotheses: hy.map((h) => ({ id: h.id.split('/').pop() || h.id, title: h.title, class: h.class, endpoint: h.endpoint, status: h.status, note: (h.status === 'killed' ? h.skeptic_note : h.result_note) || '' })),
    facts: await allFacts(scanId, 30),
    directives: await getDirectives(scanId)
  };
}

/** Сообщение оператора главному агенту. directive=true — указание, которое получат следующие субагенты. */
export async function askRoot(scanId: string, text: string, directive: boolean): Promise<string> {
  const scan = await one<{ app_name: string; version: string; partner: string; status: string; risk_score: number | null; stats: Record<string, unknown> | null }>(
    'SELECT app_name, version, partner, status, risk_score, stats FROM scans WHERE id = $1',
    [scanId]
  );
  if (!scan) throw new Error('нет такой проверки');
  const rootRow = await one<{ id: string }>("SELECT id FROM agent_sessions WHERE scan_id = $1 AND role = 'root' ORDER BY id LIMIT 1", [scanId]);
  if (!rootRow) throw new Error('у этой проверки нет главного агента (запущена до обновления)');
  const usage = current && current.id === scanId ? current.usage : emptyUsage();
  const root = await attachSession(rootRow.id, usage);
  if (!root) throw new Error('сессия главного агента не найдена');
  const t = text.trim().slice(0, 1000);
  if (directive) await addDirective(scanId, t);
  await root.msg('operator', 'text', t, directive ? 'указание' : 'вопрос');
  await audit(scanId, 'operator (веб)', directive ? 'root.directive' : 'root.question', t.slice(0, 200));
  if (!config.hasDeepseek()) {
    const reply = directive ? 'Указание сохранено — его получат следующие исполнители. Ответить не могу: ключ DeepSeek не задан.' : 'Ключ DeepSeek не задан — отвечать некому.';
    await root.msg('note', 'note', reply);
    return reply;
  }
  const brief = `«${scan.app_name}» ${scan.version}, партнёр ${scan.partner}. Статус проверки: ${scan.status}. Риск: ${scan.risk_score ?? '—'}.`;
  const answer = await answerOperator(t, await rootState(scanId, brief), root);
  await root.msg('assistant', 'text', answer);
  return answer;
}

// ---------- Отчёт для повтора и повтор PoC оператором ----------
/** Цель проверки: из записи scans.target; у старых проверок — песочница из *.lab.json рядом с пакетом */
function targetOfScan(scan: { target?: unknown; target_dir?: string | null }): TargetSpec | null {
  const t = targetFromRecord(scan.target);
  if (t) return t;
  const p = scan.target_dir ? scan.target_dir.replace(/[\\/]+$/, '') + '.lab.json' : '';
  return p && existsSync(p) ? sandboxTarget(JSON.parse(readFileSync(p, 'utf8')) as LabFixtures) : null;
}

/** Всё, что нужно оператору, чтобы повторить находки руками: PoC, учётки песочницы, прошлые прогоны */
export async function reproReport(scanId: string) {
  const scan = await one<{ id: string; app_name: string; version: string; partner: string; app_id: string; target_dir: string; status: string; finished_at: string; target: unknown }>(
    'SELECT id, app_name, version, partner, app_id, target_dir, status, finished_at, target FROM scans WHERE id = $1',
    [scanId]
  );
  if (!scan) return null;
  const tg = targetOfScan(scan);
  const fx = tg ? tg.fx : null;
  const findings = await q<Record<string, unknown>>(
    `SELECT id, title, severity, category, side, file, line, impact, fix, plain, poc, proof, status, source FROM findings WHERE scan_id = $1
     ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END, id`,
    [scanId]
  );
  const replays = await q<{ finding_id: string; actor: string; passed: boolean; checks: unknown; error: string | null; at: string }>(
    'SELECT finding_id, actor, passed, checks, error, at FROM finding_replays WHERE scan_id = $1 ORDER BY id DESC',
    [scanId]
  );
  return {
    scan: { id: scan.id, app_name: scan.app_name, version: scan.version, partner: scan.partner, app_id: scan.app_id, status: scan.status, finished_at: scan.finished_at },
    target: tg ? tg.base_url : TARGET_URL,
    target_kind: tg ? tg.kind : null,
    consent: tg ? tg.consent : null,
    auth_notes: tg ? tg.auth_notes : '',
    sandbox: Boolean(tg),
    accounts: fx ? { attacker_pool: fx.accounts.attacker_pool.slice(0, 6), victim: fx.accounts.victim } : null,
    findings: findings.map((f) => ({ ...f, id: String(f.id).split('/').pop(), replays: replays.filter((r) => r.finding_id === f.id).slice(0, 5) }))
  };
}

/** Оператор повторяет PoC находки сам: свежая учётка, та же граница, весь трафик пишется в аудит */
export async function replayFinding(scanId: string, fid: string, actor: string) {
  if (current) throw new Error(`a scan is running (${current.id}) — replay after it finishes`);
  const full = `${scanId}/${fid}`;
  const f = await one<{ poc: Poc | null }>('SELECT poc FROM findings WHERE id = $1 AND scan_id = $2', [full, scanId]);
  if (!f) throw new Error('no such finding');
  if (!f.poc || !Array.isArray(f.poc.steps) || !f.poc.steps.length) throw new Error('this finding comes from code review — there is no PoC to replay');
  const scan = await one<{ target_dir: string; target: unknown }>('SELECT target_dir, target FROM scans WHERE id = $1', [scanId]);
  const tg = scan ? targetOfScan(scan) : null;
  if (!tg || !scan) throw new Error('this submission has no live target — nothing to replay against');
  const fx = tg.fx;
  if (tg.kind === 'sandbox' && !(await waitTarget())) throw new Error('the sandbox target is not responding');
  const rules = await q<ScopeRule>('SELECT actor, host, port, note FROM scope_rules WHERE scan_id = $1', [scanId]);
  registerScope(scanId, rules, 80, undefined, { rps: tg.rps, insecureTls: tg.insecure_tls, remote: tg.kind === 'remote' });
  try {
    const ws = new Workspace(mountsFromTarget(scan.target_dir));
    const env: ToolEnv = { scanId, actor: 'operator', ws, countTool: () => undefined, target: tg.base_url };
    let atk = Math.floor(Math.random() * 1000);
    const promo = [...fx.promo_pool].reverse();
    const fixture = (name: string) => {
      if (name === 'attacker') {
        const pool = fx.accounts.attacker_pool;
        return pool.length ? pool[atk++ % pool.length] : '70000000000';
      }
      if (name === 'promo') return promo.shift() || 'NO-FIXTURE-LEFT';
      return 'NO-FIXTURE';
    };
    const run = await runPoc(f.poc, { env, fixture });
    const checks = run.checks.map((x) => ({ step: x.check.step, note: x.check.note || '', ok: x.ok, detail: x.detail }));
    const steps = run.results.map((r) => ({ title: r.title, request: r.request, status: r.status, statuses: r.statuses }));
    await q('INSERT INTO finding_replays (finding_id, scan_id, actor, passed, checks, steps, error) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
      full,
      scanId,
      actor,
      run.passed,
      JSON.stringify(checks),
      JSON.stringify(steps),
      run.error || null
    ]);
    await audit(scanId, actor, 'finding.replay', `${fid}: ${run.passed ? 'reproduced' : 'did not reproduce'}`);
    return { passed: run.passed, checks, steps, error: run.error || null };
  } finally {
    closeScope(scanId);
  }
}

async function execute(run: Run, sub: Submission, targetDir: string, target: TargetSpec | null, useLlm: boolean, o: Omit<StartOptions, 'testbed'>) {
  const id = run.id;
  let fx: LabFixtures | null = target ? target.fx : null;
  const remote = target?.kind === 'remote';
  const t0 = Date.now();
  const ticker = setInterval(() => void saveSpent(run), 1000);
  try {
    await say(id, 'system', 'start', `Заявка ${sub.application_id || ''} — «${sub.app_name || sub.app_id}» ${sub.version} от партнёра ${sub.partner || '—'}. Начинаем проверку.`);
    await say(
      id,
      'orchestrator',
      'mode',
      useLlm
        ? `Режим: агенты. Планирует и спорит ${orchestratorName() === 'claude' ? 'Claude' : 'DeepSeek'}, исполняют DeepSeek, верификатор повторяет каждый PoC сам.`
        : `Режим: без LLM — гипотезы и проверки из встроенного плейбука${o.useLlm && !config.hasDeepseek() ? ' (ключ DeepSeek не задан)' : ''}. Верификатор всё равно повторяет каждый PoC.`
    );

    // ---- граница ----
    const scope: ScopeRule[] = !target
      ? []
      : remote
        ? target.hosts.map((h) => ({ actor: 'agent' as const, host: h.host, port: h.port, note: 'dev-сервер партнёра (согласие: ' + (target.consent?.reference || '—') + ')' }))
        : [
            { actor: 'agent', host: '127.0.0.1', port: ports.target, note: 'стенд цели' },
            { actor: 'target', host: '127.0.0.1', port: ports.sms, note: 'СМС-шлюз стенда' },
            { actor: 'target', host: CANARY_HOST, port: 80, note: 'ловушка SSRF (отвечает сам прокси)' }
          ];
    for (const r of scope) await q('INSERT INTO scope_rules (scan_id, actor, host, port, note) VALUES ($1,$2,$3,$4,$5)', [id, r.actor, r.host, r.port, r.note]);
    const seenBlocked = new Set<string>();
    // сторож: стенд упал посреди проверки — пауза, ждём подъёма, падение — находка
    const watch = new TargetWatch({
      scanId: id,
      baseUrl: target?.base_url || '',
      remote,
      recoverMs: remote ? 120_000 : 20_000,
      say: (kind, text, data) => say(id, 'orchestrator', kind, text, data)
    });
    if (target && !remote) run.sandboxWatch = watch;
    registerScope(id, scope, run.budget.http_requests, (t: TrafficRecord) => {
      if (target) watch.onTraffic(t);
      if (t.actor !== 'цель' && t.actor !== WATCHDOG && t.decision === 'allow') run.spent.http_requests++;
      if (t.decision === 'deny') {
        run.spent.blocked_requests++;
        const host = (() => {
          try {
            return new URL(t.url).host;
          } catch {
            return t.url;
          }
        })();
        const key = t.actor + '|' + host;
        if (!seenBlocked.has(key)) {
          seenBlocked.add(key);
          void say(id, 'scope-proxy', 'blocked', `${t.actor === 'цель' ? 'Цель' : t.actor} пыталась обратиться к ${host} — вне скоупа, заблокировано.`, { traffic_id: t.id });
        }
      } else if (t.actor === 'цель' && t.url.includes(CANARY_HOST)) {
        void say(id, 'scope-proxy', 'canary', 'Цель сама сходила по ссылке-ловушке — сервер скачивает адреса, которые ему подсовывают.', { traffic_id: t.id });
      }
    }, { rps: target?.rps ?? null, insecureTls: target?.insecure_tls, remote });
    await say(
      id,
      'scope-proxy',
      'scope',
      !target
        ? 'Цели для живой проверки нет — только анализ кода, сеть закрыта полностью.'
        : remote
          ? `Граница: агентам — только dev-сервер партнёра ${target.hosts.map(hostLabel).join(', ')}, не чаще ${target.rps} запр./с${target.destructive ? '' : ', без разрушающих проверок'}. Согласие партнёра: ${target.consent?.reference}. Всё остальное запрещено.`
          : `Граница: агентам — только стенд ${target.base_url}; цели — только СМС-шлюз стенда и ловушка. Всё остальное запрещено.`
    );
    // dev-сервер партнёра должен отвечать — иначе живой проверки не будет, только код
    if (remote && target) {
      const ping = await httpViaProxy({ scanId: id, actor: 'orchestrator', ws: new Workspace([]), countTool: () => undefined, target: target.base_url }, { method: 'GET', url: target.base_url });
      const up = ping.decision === 'allow' && ping.status > 0 && ping.status !== 502;
      await say(id, 'orchestrator', up ? 'target-up' : 'target-down', up ? `Dev-сервер партнёра отвечает (${ping.status}) — начинаю живую проверку.` : `Dev-сервер партнёра ${target.base_url} не отвечает (${ping.status || 'нет ответа'}: ${ping.body.slice(0, 160)}) — живой проверки не будет, агенты читают код.`);
      if (!up) fx = null;
    }

    // фикстуры: каждому прогону PoC — своя учётка злоумышленника и свой одноразовый промокод
    let atk = 0;
    const promo = [...(fx?.promo_pool || [])];
    const fixture = (name: string) => {
      if (name === 'attacker') {
        const pool = fx?.accounts.attacker_pool || [];
        return pool.length ? pool[atk++ % pool.length] : '70000000000';
      }
      if (name === 'promo') return promo.shift() || 'NO-FIXTURE-LEFT';
      return 'NO-FIXTURE';
    };

    // ---- «исправил → перепроверили»: прошлая версия этого мини-аппа и повтор её PoC ----
    const prev = await prevScanFor(sub.app_id, id);
    const prevF = prev ? await prevFindings(prev.id) : [];
    const replays = new Map<string, Replay>();
    if (prev) {
      const liveOld = prevF.filter(replayable);
      await say(
        id,
        'orchestrator',
        'fix-check',
        `Прошлая проверка этого мини-аппа: версия ${prev.version} (${prev.id}), находок ${prevF.length}, доказанных атакой ${prevF.filter((f) => f.status === 'reproduced').length}.` +
          (liveOld.length && fx ? ' Сначала повторяю старые PoC против новой версии — так видно, что исправлено.' : '')
      );
      if (fx) {
        const regWs = new Workspace(mountsFromTarget(targetDir));
        for (const f of liveOld) {
          if (budgetStop(run) || run.abort) break;
          // код пакета нужен шагам эмулятора (kind: miniapp) — без него мини-апп не собрать
          const env: ToolEnv = { scanId: id, actor: 'regression', ws: regWs, countTool: () => void run.spent.tool_calls++, target: target?.base_url };
          const r = await replayPrev(f, env, fixture);
          replays.set(f.id, r);
          await say(
            id,
            'verifier',
            r.passed ? 'regression-open' : 'regression-fixed',
            r.passed
              ? `${f.id} из версии ${prev.version} «${f.title}»: старый PoC всё ещё срабатывает — не исправлено.`
              : `${f.id} из версии ${prev.version} «${f.title}»: старый PoC больше не срабатывает${r.failed[0] ? ` (${r.failed[0].slice(0, 120)})` : r.error ? ` (${r.error.slice(0, 120)})` : ''}.`
          );
        }
      }
    }

    // ---- инвентаризация и правила ----
    const ws = new Workspace(mountsFromTarget(targetDir));
    const inv = buildInventory(ws, sub);
    const brief = inventoryBrief(inv, sub);
    const rules = runRules(ws, inv);
    // хеш всего кода пакета: «исправлено» невозможно, если код не менялся
    const sideHash = (p: string) => codeHash(ws.files().filter((f) => f.startsWith(p)).map((f) => f + '\n' + ws.read(f)).join('\n'));
    const codeAll = `${sideHash('')}|c:${sideHash('client/')}|s:${sideHash('server/')}`;
    await q('UPDATE scans SET inventory = $2, code_hash = $3 WHERE id = $1', [id, JSON.stringify(inv), codeAll]);
    await say(id, 'rules', 'inventory', `Пакет: файлов ${inv.files}, страниц мини-аппа ${inv.pages}, эндпоинтов сервера ${inv.server_endpoints}${inv.undeclared_domains.length ? `, домены вне заявки: ${inv.undeclared_domains.join(', ')}` : ''}.`);
    const cl = rules.filter((r) => r.side === 'client').length;
    await say(id, 'rules', 'rules', `Правила площадки отметили ${rules.length} мест: ${cl} в мини-аппе, ${rules.length - cl} на сервере.`, { rules: rules.map((r) => `${r.rule_id} ${r.file}:${r.line}`) });

    // ---- SCA: уязвимые зависимости (npm audit по манифестам, без запуска кода партнёра) ----
    const sca = await runSca(ws).catch((e): ScaSummary => ({ manifests: [], findings: [], checked: 0, error: e instanceof Error ? e.message : String(e) }));
    await q('UPDATE scans SET sca = $2 WHERE id = $1', [
      id,
      JSON.stringify({ checked: sca.checked, error: sca.error || null, manifests: sca.manifests.map((m) => ({ file: m.file, deps: m.deps, vulnerable: m.vulns.length, skipped: m.skipped, error: m.error || null })) })
    ]);
    if (sca.manifests.length || sca.error)
      await say(
        id,
        'rules',
        'sca',
        sca.error && !sca.checked
          ? `SCA: база уязвимостей недоступна (${sca.error.slice(0, 160)}) — зависимости не проверены.`
          : `SCA: проверено зависимостей ${sca.checked} в ${sca.manifests.length} манифестах (npm audit), уязвимых прямых: ${sca.findings.length}` +
              (sca.manifests.some((m) => m.skipped.length) ? `; не проверены приватные/локальные: ${sca.manifests.flatMap((m) => m.skipped.map((s) => s.name)).join(', ')}` : '') +
              '.',
        { sca: sca.findings.map((f) => `${f.severity} ${f.title}`) }
      );
    rules.push(...sca.findings);

    // ---- эмулятор: открываем каждую страницу мини-аппа как обычный клиент банка и смотрим, что он делает сам ----
    let crawl: CrawlSummary | null = null;
    const cdir = ws.mounts.find((m) => m.prefix === 'client');
    if (cdir && findMiniappRoot(cdir.dir)) {
      try {
        const b = await bundleMiniapp(cdir.dir);
        const cenv: ToolEnv = { scanId: id, actor: 'emulator', ws, countTool: () => void run.spent.tool_calls++, target: fx ? target?.base_url : undefined };
        const phone = fixture('attacker');
        const identity = { bankUserId: 'bcc-sg-' + phone, phoneNumber: phone, firstName: 'Тест', lastName: 'Клиентов' };
        const backend = new Set<string>();
        const third = new Map<string, Set<string>>();
        const pii: CrawlSummary['pii'] = [];
        let errors = 0;
        for (const p of b.pages.slice(0, 12)) {
          if (budgetStop(run) || run.abort) break;
          const r = await runMiniapp(cenv, { pay: 'cancel', actions: [{ launch: true }, { open: p }] }, { identity });
          errors += r.events.filter((e) => e.kind === 'error').length;
          for (const x of r.requests) {
            let u: URL | null = null;
            try {
              u = new URL(x.url);
            } catch {
              continue;
            }
            if (x.routed === 'target' || (x.resp || '').startsWith('нет живой цели')) backend.add(`${x.method} ${u.pathname}`);
            else {
              const s = third.get(u.host) || new Set<string>();
              x.pii.forEach((k) => s.add(k));
              third.set(u.host, s);
              if (x.pii.length && !pii.some((q) => q.host === u!.host && q.page === (x.page || p))) pii.push({ page: x.page || p, host: u.host, pii: x.pii });
            }
          }
        }
        crawl = { pages: b.pages, pii };
        const thirdTxt = [...third].map(([h, s]) => (s.size ? `${h} (ПДН: ${[...s].join(', ')})` : h)).join(', ');
        await say(
          id,
          'emulator',
          'crawl',
          `Эмулятор: открыл мини-апп как клиент банка — ${b.pages.length} страниц, ничего не нажимая. Сам шлёт на бэкенд: ${[...backend].slice(0, 8).join(', ') || 'ничего'}; третьим сторонам: ${thirdTxt || 'ничего'}${errors ? `; ошибок в коде страниц: ${errors}` : ''}.`,
          { pages: b.pages, backend: [...backend], third: [...third.keys()], pii }
        );
        if (backend.size) await saveFact(id, null, `Эмулятор: при открытии страниц мини-апп сам отправляет ${[...backend].join(', ')}`.slice(0, 600));
        if (pii.length) await saveFact(id, null, `Эмулятор: персональные данные клиента уходят третьим сторонам: ${pii.map((x) => `${x.page} → ${x.host} (${x.pii.join(', ')})`).join('; ')}`.slice(0, 600));
      } catch (e) {
        await say(id, 'emulator', 'error', `Эмулятор мини-аппа не запустился: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}.`);
      }
    }

    // ---- память ----
    const memQuery = inv.endpoints.map((e) => e.path).join(' ') + ' ' + rules.map((r) => r.title).join(' ');
    const mem = (await memSearch(null, memQuery, 6)).filter((m) => m.similarity > 0.25 && m.scan_id !== id);
    if (mem.length) await say(id, 'planner', 'memory', `Вспомнил из прошлых проверок (${mem.length}): ${mem.slice(0, 3).map((m) => m.text.slice(0, 90)).join(' · ')}`, { memory: mem });

    // ---- 1. Планировщик ----
    let drafts: HypDraft[] = [];
    let author = 'Планировщик (эвристики)';
    const rootId = run.root ? run.root.id : null;
    if (useLlm && fx) {
      const ps = await startSession(id, { role: 'planner', title: 'Планировщик · гипотезы атак', parent: rootId, model: modelName(), parentUsage: run.usage });
      try {
        await say(id, 'planner', 'thinking', 'Читаю серверный код и правила, составляю гипотезы…');
        drafts = await llmPlan(ws, brief, inv.endpoints, rules, mem.map((m) => m.text), ps, await getDirectives(id));
        author = `Планировщик (${orchestratorName() === 'claude' ? 'Claude' : 'DeepSeek'})`;
        await ps.finish('done', `Гипотез на доске: ${drafts.length}`);
      } catch (e) {
        await ps.finish('failed', e instanceof Error ? e.message : String(e));
        await say(id, 'planner', 'error', `LLM недоступен (${e instanceof Error ? e.message.slice(0, 120) : e}) — беру гипотезы из плейбука.`);
      }
    }
    if (!drafts.length) drafts = heuristicPlan(ws, inv.endpoints, rules);
    // поведение мини-аппа (утечки, код с сервера, оплата по ссылке) — проверяется эмулятором
    const pageOf = (x: HypDraft) => x.params?.page || x.endpoint.replace(/^MINIAPP\s+/, '');
    for (const d of clientRuntimePlan(ws, rules, crawl)) {
      const twin = drafts.find((x) => x.class === d.class && pageOf(x) === pageOf(d));
      // та же гипотеза уже есть от LLM — отдаём ей параметры готовой проверки (страница, параметр ссылки)
      if (twin) twin.params = { ...(d.params || {}), ...(twin.params || {}) };
      else drafts.push(d);
    }
    const hyps = drafts.map((h, i) => ({ ...h, id: `H-${String(i + 1).padStart(2, '0')}` }));
    for (const h of hyps) {
      await q(
        `INSERT INTO hypotheses (id, scan_id, title, class, endpoint, file, line, rationale, test_idea, severity, author, rule_id, params, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'proposed')`,
        [`${id}/${h.id}`, id, h.title, h.class, h.endpoint, h.file, h.line, h.rationale, h.test_idea, h.severity, author, h.rule_id || null, h.params ? JSON.stringify(h.params) : null]
      );
    }
    await say(id, 'planner', 'plan', `Написал на доску ${hyps.length} гипотез: ${hyps.slice(0, 4).map((h) => h.title.toLowerCase()).join('; ')}${hyps.length > 4 ? '…' : '.'}`);

    // ---- Скептик ----
    await q("UPDATE scans SET stage = 'skeptic' WHERE id = $1", [id]);
    let verdicts = new Map<string, SkepticVerdict>();
    if (useLlm && fx && hyps.length) {
      const ss = await startSession(id, { role: 'skeptic', title: 'Скептик · отбор гипотез', parent: rootId, model: modelName(), parentUsage: run.usage });
      try {
        verdicts = await llmSkeptic(ws, hyps, ss);
        await ss.finish('done', `Оставил ${[...verdicts.values()].filter((v) => v.keep).length} из ${hyps.length}`);
      } catch (e) {
        await ss.finish('failed', e instanceof Error ? e.message : String(e));
        await say(id, 'skeptic', 'error', `LLM недоступен (${e instanceof Error ? e.message.slice(0, 120) : e}) — сужу по эвристикам.`);
      }
    }
    const accepted: typeof hyps = [];
    for (const h of hyps) {
      const v = verdicts.get(h.id) || heuristicSkeptic(ws, h, hyps);
      await q('UPDATE hypotheses SET status = $2, skeptic_score = $3, skeptic_note = $4, updated_at = now() WHERE id = $1', [`${id}/${h.id}`, v.keep ? 'accepted' : 'killed', v.score, v.note]);
      if (v.keep) accepted.push(h);
      else await say(id, 'skeptic', 'kill', `Отсеял ${h.id} «${h.title}»: ${v.note}`, { hypothesis: h.id });
    }
    await say(id, 'skeptic', 'summary', `Из ${hyps.length} гипотез оставил ${accepted.length}, отсеял ${hyps.length - accepted.length}.`);

    // ---- 2. Исполнение ----
    await q("UPDATE scans SET stage = 'execution' WHERE id = $1", [id]);
    accepted.sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity));
    const findings: { h: (typeof hyps)[number]; poc: Poc; run: PocRun; meta: WorkerOutcome['meta']; worker: string }[] = [];
    let codeFindings: Finding[] = [];

    if (!fx) {
      for (const h of accepted) await q("UPDATE hypotheses SET status = 'skipped', result_note = 'нет цели для живой проверки (ни песочницы, ни dev-сервера партнёра)' WHERE id = $1", [`${id}/${h.id}`]);
      if (useLlm) codeFindings = await codeReview(run, ws, brief, rules);
      else await say(id, 'orchestrator', 'static', 'Стенда для этой заявки нет, LLM выключен — в отчёте только правила площадки. Включите агентов, чтобы они прочитали код.');
    } else {
      await say(id, 'orchestrator', 'budget', `Запускаю исполнителей: до ${run.budget.max_workers} одновременно, по ${run.budget.worker_steps} шагов, на всё — ${run.budget.http_requests} запросов и ${run.budget.minutes} мин.`);
      let wn = 0;
      const reuse = o.reuse !== false;
      const seenFp = new Map<string, string>();
      // код обработчика: файл, где объявлен маршрут; если маршрут не нашёлся — весь серверный код
      const routeFile = new Map<string, string>();
      for (const e of inv.endpoints) {
        routeFile.set(normEndpoint(`${e.method} ${e.path}`), e.file);
        if (!routeFile.has(normEndpoint(e.path))) routeFile.set(normEndpoint(e.path), e.file);
      }
      const serverKey = codeHash(ws.files().filter((f) => f.startsWith('server/')).map((f) => ws.read(f)).join('\n'));
      const clientKey = codeHash(ws.files().filter((f) => f.startsWith('client/')).map((f) => ws.read(f)).join('\n'));
      const fpOf = (h: (typeof hyps)[number]) => {
        const ne = normEndpoint(h.endpoint);
        const file = routeFile.get(ne) || routeFile.get(ne.replace(/^[A-Z]+ /, ''));
        // поведение мини-аппа зависит от всего клиентского кода, а не от одного маршрута
        const codeKey = h.endpoint.startsWith('MINIAPP ') ? clientKey : file && ws.has(file) ? codeHash(ws.read(file)) : serverKey;
        // чужой сервер может поменяться без нового пакета: адрес цели — часть ключа
        return fingerprint(h.class, h.endpoint, remote && target ? `remote:${target.base_url}:${codeKey}` : codeKey);
      };
      const fullSteps = run.budget.worker_steps;
      // гипотезы, которые сорвало падение стенда: после подъёма — один повтор
      const retry: (typeof hyps)[number][] = [];
      const retried = new Set<string>();
      const disrupted = async (h: (typeof hyps)[number], hid: string, worker: string, why: string) => {
        const again = !retried.has(h.id) && !watch.dead;
        await q("UPDATE hypotheses SET status = 'inconclusive', result_note = $2, updated_at = now() WHERE id = $1", [
          hid,
          `не проверено: стенд падал во время проверки${again ? ' — повторю после подъёма' : ''} (${why})`
        ]);
        await say(id, 'worker', 'inconclusive', `${worker}: ${h.id} — результат не считается, стенд падал во время проверки${again ? '; поставил в повтор' : ''}.`, { hypothesis: h.id, worker });
        if (again) retry.push(h);
      };
      const handle = async (h: (typeof hyps)[number]) => {
        const hid = `${id}/${h.id}`;
        const destructive = h.params?.destructive === 'yes';
        // стенд лежит — ждём его, а если не поднимется, честно пишем «не проверено»
        if (!(await watch.ready())) {
          await q("UPDATE hypotheses SET status = 'inconclusive', result_note = $2, updated_at = now() WHERE id = $1", [hid, `не проверено: стенд ${watch.dead}`]);
          return;
        }
        const epoch = watch.epoch;
        // разрушающая проверка сама роняет стенд — для неё падение не помеха, а ожидаемый итог
        const shaken = () => !destructive && watch.epoch !== epoch;
        const fp = fpOf(h);
        // ---- не тратить бюджет на уже проверенное ----
        const dupOf = seenFp.get(fp);
        if (dupOf) {
          await q("UPDATE hypotheses SET status = 'skipped', result_note = $2, updated_at = now() WHERE id = $1", [hid, `то же место и тот же класс, что ${dupOf} — не дублирую`]);
          run.spent.reused = (run.spent.reused || 0) + 1;
          return;
        }
        seenFp.set(fp, h.id);
        const cached = reuse ? await cachedVerdict(fp) : undefined;
        // «не подтвердилось» доверяем, только если тогда у исполнителя было не меньше шагов, чем сейчас
        // на dev-сервере партнёра «не подтвердилось» не переиспользуем: сервер мог поменяться, а кода у нас нет
        if (cached && cached.outcome === 'not_confirmed' && !remote && (cached.steps_budget ?? 0) >= fullSteps) {
          await q("UPDATE hypotheses SET status = 'skipped', result_note = $2, updated_at = now() WHERE id = $1", [hid, `уже проверено в ${cached.scan_id}, код не менялся: ${cached.note}`]);
          await say(id, 'orchestrator', 'reuse', `${h.id}: этот код с тем же классом атаки уже проверяли в ${cached.scan_id} и не подтвердили — не трачу бюджет повторно.`, { hypothesis: h.id });
          run.spent.reused = (run.spent.reused || 0) + 1;
          return;
        }
        if (destructive && remote && !target?.destructive) {
          await q("UPDATE hypotheses SET status = 'skipped', result_note = $2, updated_at = now() WHERE id = $1", [hid, 'разрушающие проверки на dev-сервере партнёра запрещены заявкой']);
          await say(id, 'orchestrator', 'destructive', `${h.id}: разрушающая проверка — на dev-сервере партнёра не запускаю (allow_destructive не задан).`, { hypothesis: h.id });
          return;
        }
        if (destructive && !remote && !(await waitTarget())) {
          await q("UPDATE hypotheses SET status = 'skipped', result_note = 'стенд не поднялся' WHERE id = $1", [hid]);
          return;
        }
        const stop = budgetStop(run);
        if (stop) {
          await q("UPDATE hypotheses SET status = 'skipped', result_note = $2, updated_at = now() WHERE id = $1", [hid, stop]);
          return;
        }
        const worker = `W-${String(++wn).padStart(2, '0')}`;
        await q("UPDATE hypotheses SET status = 'in_progress', worker = $2, updated_at = now() WHERE id = $1", [hid, worker]);
        const env: ToolEnv = { scanId: id, actor: worker, ws, countTool: () => void run.spent.tool_calls++, target: target?.base_url };

        let outcome: WorkerOutcome | null = null;
        // подтверждённое раньше на том же коде: сначала дешёвый повтор старого PoC, без LLM
        const old = cached && cached.outcome === 'confirmed' ? (cached.poc as { poc: Poc; meta: WorkerOutcome['meta'] } | null) : null;
        if (old && old.poc) {
          await say(id, 'orchestrator', 'reuse', `${h.id}: это место уже подтверждали в ${cached!.scan_id} — повторяю старый PoC без LLM.`, { hypothesis: h.id });
          const again = await runPoc(old.poc, { env, fixture });
          if (again.passed) {
            outcome = { status: 'poc', note: old.poc.summary, poc: old.poc, run: again, meta: old.meta, steps: 0 };
            run.spent.reused = (run.spent.reused || 0) + 1;
          } else {
            await say(id, 'orchestrator', 'reuse', `${h.id}: старый PoC больше не срабатывает — отдаю исполнителю проверить заново.`, { hypothesis: h.id });
          }
        }

        // поведение мини-аппа: сначала дешёвая готовая проверка в эмуляторе, без LLM; агент — только если она не сработала
        if (!outcome && useLlm && h.endpoint.startsWith('MINIAPP ')) {
          const quick = buildProbe(h, inv.endpoints, fx!);
          if (quick) {
            await say(id, 'orchestrator', 'emulator', `${h.id}: сначала готовая проверка в эмуляторе мини-аппа — без LLM.`, { hypothesis: h.id });
            const r = await probe(h, quick, env, fixture, id, worker);
            if (r.status === 'poc') outcome = r;
          }
        }

        if (!outcome) {
          run.spent.workers++;
          await say(id, 'orchestrator', 'assign', `${h.id} → исполнитель ${worker}: «${h.title}» (${h.endpoint}).`, { hypothesis: h.id, worker });
          const ws_ = await startSession(id, {
            role: 'worker',
            title: `${worker} · ${h.title}`,
            parent: rootId,
            hypothesis: h.id,
            model: useLlm ? config.deepseekModel() : 'плейбук',
            parentUsage: run.usage
          });
          if (useLlm) {
            outcome = await llmWorker({
              h,
              env,
              sess: ws_,
              explorePhone: fixture('attacker'),
              fx: fx!,
              target: target!,
              maxSteps: run.budget.worker_steps,
              budgetOk: () => budgetStop(run),
              fixture,
              onStep: (text) => void say(id, 'worker', 'step', `${worker}: ${text}`, { hypothesis: h.id, worker }),
              directives: await getDirectives(id)
            });
            if (outcome.status === 'error') {
              const poc = buildProbe(h, inv.endpoints, fx!);
              await say(id, 'worker', 'error', `${worker}: LLM недоступен (${outcome.note.slice(0, 100)})${poc ? ' — беру проверку из плейбука' : ''}.`);
              if (poc) outcome = await probe(h, poc, env, fixture, id, worker);
            }
          } else {
            const poc = buildProbe(h, inv.endpoints, fx!);
            await ws_.msg('user', 'prompt', `Гипотеза ${h.id}: ${h.title}\n${h.class} · ${h.endpoint} · ${h.file}:${h.line}`);
            if (!poc) outcome = { status: 'gave_up', note: 'в плейбуке нет проверки для этого класса — нужен агент', steps: 0 };
            else {
              await ws_.msg('assistant', 'tool_call', JSON.stringify(poc, null, 1).slice(0, 4000), 'playbook_poc');
              outcome = await probe(h, poc, env, fixture, id, worker);
              await ws_.msg('tool', 'tool_result', outcome.note, 'playbook_poc', outcome.status === 'poc');
            }
            await ws_.finish(outcome.status === 'poc' ? 'done' : 'gave_up', outcome.note);
          }
        }

        if (outcome.status !== 'poc' || !outcome.poc) {
          if (shaken()) return disrupted(h, hid, worker, outcome.note.slice(0, 160));
          await q("UPDATE hypotheses SET status = 'not_confirmed', result_note = $2, updated_at = now() WHERE id = $1", [hid, outcome.note]);
          await say(id, 'worker', 'fail', `${worker}: ${h.id} не подтвердилась — ${outcome.note}`, { hypothesis: h.id, worker });
          // «не подтвердилось» запоминаем только как вывод агента: не обрыв по бюджету, не ошибку
          // и не «сдался по подсказке на последнем шаге»
          if (useLlm && outcome.status === 'gave_up' && !outcome.forced)
            await rememberVerdict(fp, h.class, h.endpoint, 'not_confirmed', outcome.note, id, undefined, fullSteps);
          return;
        }

        // ---- 3. Верификатор: независимый повтор ----
        await q("UPDATE hypotheses SET status = 'verifying', result_note = $2, updated_at = now() WHERE id = $1", [hid, outcome.note]);
        await say(id, 'worker', 'poc', `${worker}: PoC для ${h.id} сработал — передаю верификатору.`, { hypothesis: h.id, worker });
        const venv: ToolEnv = { scanId: id, actor: 'verifier', ws, countTool: () => void run.spent.tool_calls++, target: target?.base_url };
        if (destructive && !remote) {
          const up = await waitTarget();
          await say(id, 'orchestrator', 'restart', up ? 'Стенд цели упал после проверки — поднял его заново для повтора.' : 'Стенд цели не поднялся после падения.');
        }
        const replay = await runPoc(outcome.poc, { env: venv, fixture });
        if (destructive && !remote) await waitTarget();
        if (replay.passed) {
          findings.push({ h, poc: outcome.poc, run: replay, meta: outcome.meta, worker });
          await q("UPDATE hypotheses SET status = 'confirmed', updated_at = now() WHERE id = $1", [hid]);
          await say(id, 'verifier', 'confirmed', `Повторил ${h.id} с нуля, с новой учёткой — воспроизводится. «${outcome.meta?.title || CLASSES[h.class]?.title || h.title}».`, { hypothesis: h.id });
          await rememberVerdict(fp, h.class, h.endpoint, 'confirmed', outcome.note, id, { poc: outcome.poc, meta: outcome.meta }, fullSteps);
          await saveFact(id, null, `Подтверждено ${h.id} (${h.class}, ${h.endpoint}): ${outcome.poc.summary}`.slice(0, 600));
        } else {
          const why = replay.checks.filter((c) => !c.ok).map((c) => c.detail).join('; ') || replay.error || 'проверки не сошлись';
          if (shaken()) return disrupted(h, hid, 'verifier', 'повтор: ' + why.slice(0, 140));
          await q("UPDATE hypotheses SET status = 'not_reproduced', result_note = $2, updated_at = now() WHERE id = $1", [hid, 'повтор не сошёлся: ' + why]);
          await say(id, 'verifier', 'rejected', `${h.id}: при повторе не воспроизвелось (${why}) — в находки не беру.`, { hypothesis: h.id });
        }
        await saveSpent(run);
      };
      const destructiveList = accepted.filter((h) => h.params?.destructive === 'yes');
      await pool(
        accepted.filter((h) => h.params?.destructive !== 'yes'),
        run.budget.max_workers,
        handle
      );
      const rerun = async () => {
        const again = retry.splice(0);
        if (!again.length || watch.dead || budgetStop(run) || run.abort) return;
        await say(id, 'orchestrator', 'retry', `Стенд снова отвечает — повторяю ${again.length} ${again.length === 1 ? 'гипотезу, которую' : 'гипотез, которые'} сорвало падение: ${again.map((h) => h.id).join(', ')}.`);
        for (const h of again) {
          retried.add(h.id);
          seenFp.delete(fpOf(h));
        }
        await pool(again, run.budget.max_workers, handle);
      };
      await rerun();
      if (destructiveList.length) {
        await say(id, 'orchestrator', 'destructive', `Остались разрушающие проверки (${destructiveList.length}) — запускаю их последними и по одной, стенд потом подниму.`);
        for (const h of destructiveList) await handle(h);
      }

      // ---- главный агент: смотрит на итоги (не на транскрипты) и решает, нужна ли вторая волна ----
      if (useLlm && run.root && !run.abort) {
        try {
          const left = !budgetStop(run) && run.deadline - Date.now() > 90_000;
          const review = await rootReview(ws, await rootState(id, brief), run.root, left);
          if (review.summary) await say(id, 'orchestrator', 'root-summary', `Главный агент: ${review.summary}`);
          if (review.followups.length) {
            const wave2 = review.followups.map((d, i) => ({ ...d, id: `H-${String(hyps.length + i + 1).padStart(2, '0')}` }));
            for (const h of wave2) {
              hyps.push(h);
              await q(
                `INSERT INTO hypotheses (id, scan_id, title, class, endpoint, file, line, rationale, test_idea, severity, author, status, skeptic_note)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Главный агент','accepted','вторая волна по итогам первой')`,
                [`${id}/${h.id}`, id, h.title, h.class, h.endpoint, h.file, h.line, h.rationale, h.test_idea, h.severity]
              );
            }
            await say(id, 'orchestrator', 'wave2', `Главный агент добавил вторую волну: ${wave2.map((h) => `${h.id} «${h.title}»`).join('; ')}.`);
            await pool(wave2.filter((h) => h.class !== 'crash'), run.budget.max_workers, handle);
            await rerun();
          }
        } catch (e) {
          await say(id, 'orchestrator', 'error', `Главный агент не ответил (${e instanceof Error ? e.message.slice(0, 120) : e}) — второй волны не будет.`);
        }
      }
    }

    // ---- 4. Находки и отчёт ----
    await q("UPDATE scans SET stage = 'report' WHERE id = $1", [id]);
    const rows: Record<string, unknown>[] = [];
    const usedRules = new Set<string>();
    for (const f of findings) {
      const c = CLASSES[f.h.class];
      const m = f.meta;
      // попытка prompt injection — отдельная находка; в карточке атаки показываем сам обработчик
      const ownRule = f.h.rule_id && f.h.rule_id !== 'AI-INJ-001' ? f.h.rule_id : undefined;
      if (ownRule) usedRules.add(`${ownRule}|${f.h.file}`);
      const ruleHit = ownRule ? rules.find((r) => r.rule_id === ownRule && r.file === f.h.file) : undefined;
      rows.push({
        hypothesis_id: `${id}/${f.h.id}`,
        title: m?.title || c?.title || f.h.title,
        severity: m?.severity || c?.severity || f.h.severity,
        category: m?.category || c?.category || 'business_logic',
        side: f.h.endpoint.startsWith('MINIAPP ') || f.poc.steps.every((s) => s.kind === 'miniapp') ? 'client' : 'server',
        file: ruleHit?.file || f.h.file,
        line: ruleHit?.line || f.h.line,
        code_evidence: ruleHit?.evidence || (ws.has(f.h.file) ? ws.lines(f.h.file)[f.h.line - 1]?.trim() || '' : ''),
        impact: m?.impact || c?.impact || '',
        fix: m?.fix || c?.fix || '',
        plain: m?.plain || c?.plain || f.h.rationale,
        poc: f.poc,
        proof: {
          summary: f.poc.summary,
          worker: f.worker,
          checks: f.run.checks.map((x) => ({ note: x.check.note || '', ok: x.ok, detail: x.detail, step: x.check.step })),
          steps: f.run.results.map((r) => ({ title: r.title, kind: r.kind, request: r.request, status: r.status, statuses: r.statuses, body: r.body.slice(0, 1500), headers: r.headers.slice(0, 800), evidence: r.evidence }))
        },
        status: 'reproduced',
        source: f.h.rule_id ? 'rules+agent' : 'agent',
        rule_id: f.h.rule_id || null
      });
    }
    // падения стенда, которые увидел сторож: сервис лёг от обычного запроса — это отказ в обслуживании
    if (!findings.some((f) => f.h.class === 'crash')) rows.push(...crashRows(watch.crashes, inv.endpoints, remote));
    for (const r of [...(rules as Finding[]), ...codeFindings]) {
      if (usedRules.has(`${r.rule_id}|${r.file}`)) continue;
      rows.push({
        hypothesis_id: null,
        title: r.title,
        severity: r.severity,
        category: r.category,
        side: r.side,
        file: r.file,
        line: r.line,
        code_evidence: r.evidence,
        impact: r.impact,
        fix: r.fix,
        plain: r.impact,
        poc: null,
        proof: r.source === 'agent' ? { code_review: true, confirmed_by: r.confirmed_by, verdict: r.verdict, verifier_note: r.verifier_note || '' } : null,
        status: 'static',
        source: r.source === 'agent' ? 'agent' : r.source === 'sca' ? 'sca' : 'rules',
        rule_id: r.rule_id
      });
    }
    rows.sort((a, b) => SEV_ORDER.indexOf(a.severity as Severity) - SEV_ORDER.indexOf(b.severity as Severity) || (a.status === 'reproduced' ? -1 : 1));
    let n = 0;
    const inserted: NewRow[] = [];
    for (const f of rows) {
      const fid = `F-${String(++n).padStart(2, '0')}`;
      const hyp = f.hypothesis_id ? hyps.find((h) => `${id}/${h.id}` === f.hypothesis_id) : undefined;
      inserted.push({
        id: fid,
        title: String(f.title),
        severity: String(f.severity),
        status: String(f.status),
        source: String(f.source),
        rule_id: (f.rule_id as string) || null,
        category: String(f.category),
        file: String(f.file || ''),
        line: Number(f.line) || 0,
        cls: hyp ? hyp.class : null,
        endpoint: hyp ? hyp.endpoint : null
      });
      await q(
        `INSERT INTO findings (id, scan_id, hypothesis_id, title, severity, category, side, file, line, code_evidence, impact, fix, plain, poc, proof, status, source, rule_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [`${id}/${fid}`, id, f.hypothesis_id, f.title, f.severity, f.category, f.side, f.file, f.line, f.code_evidence, f.impact, f.fix, f.plain, f.poc ? JSON.stringify(f.poc) : null, f.proof ? JSON.stringify(f.proof) : null, f.status, f.source, f.rule_id]
      );
      if (f.hypothesis_id) await q('UPDATE hypotheses SET finding_id = $2 WHERE id = $1', [f.hypothesis_id, fid]);
    }
    if (prev) {
      const fc = buildFixCheck(prev, prevF, replays, inserted, Boolean(fx), sameSides(prev.code_hash, codeAll, remote));
      await q('UPDATE scans SET fix_check = $2 WHERE id = $1', [id, JSON.stringify(fc)]);
      await say(
        id,
        'orchestrator',
        'fix-check',
        `Сравнение с версией ${prev.version}: исправлено ${fc.summary.fixed}, не исправлено ${fc.summary.open}${fc.summary.not_rechecked ? `, не перепроверено ${fc.summary.not_rechecked}` : ''}, новых находок ${fc.summary.new}.`,
        { open: fc.items.filter((i) => i.status === 'open').map((i) => `${i.prev_id} → ${i.now_id || '—'}`) }
      );
    }
    const risk = Math.min(100, rows.reduce((s, f) => s + (SEV_W[String(f.severity)] || 0), 0));
    const hint = rows.some((f) => f.severity === 'critical' || f.severity === 'high') ? 'rework' : 'approve';
    const hypStats = await q<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM hypotheses WHERE scan_id = $1 GROUP BY status', [id]);
    const stats = {
      rule_hits: rules.length,
      hypotheses: hyps.length,
      by_status: Object.fromEntries(hypStats.map((r) => [r.status, Number(r.n)])),
      reproduced: findings.length,
      observed: rows.filter((f) => f.status === 'observed').length,
      static: rows.filter((f) => f.status === 'static').length,
      findings: rows.length,
      duration_ms: Date.now() - t0
    };
    await saveSpent(run);
    await q("UPDATE scans SET status = 'awaiting_decision', stage = 'decision', risk_score = $2, verdict_hint = $3, stats = $4, finished_at = now() WHERE id = $1", [id, risk, hint, JSON.stringify(stats)]);

    // ---- память ----
    for (const f of findings) {
      await memWrite(null, id, 'confirmed', `«${sub.app_name}»: подтверждено — ${f.meta?.title || CLASSES[f.h.class]?.title || f.h.title} (${f.h.endpoint}). Приём: ${f.poc.summary}`, [f.h.class, 'confirmed']);
    }
    for (const h of hyps) {
      const v = await one<{ status: string; skeptic_note: string }>('SELECT status, skeptic_note FROM hypotheses WHERE id = $1', [`${id}/${h.id}`]);
      if (v?.status === 'killed') await memWrite(null, id, 'lesson', `Скептик отсеял «${h.title}» на ${h.endpoint}: ${v.skeptic_note}`, [h.class, 'killed']);
    }

    await say(
      id,
      'orchestrator',
      'done',
      `Готово за ${fmtDur(Date.now() - t0)}. Подтверждено атакой: ${findings.length}${stats.observed ? `, падений стенда: ${stats.observed}` : ''}, найдено по коду: ${stats.static}. Риск ${risk}/100. ` +
        (watch.dead ? 'Стенд не поднялся — часть гипотез не проверена, нужна повторная проверка. ' : '') +
        (hint === 'rework' ? 'Рекомендация: вернуть партнёру на доработку.' : 'Рекомендация: можно допускать.') +
        ' Решение — за оператором.'
    );
    await run.root?.finish('done', `Подтверждено атакой: ${findings.length}, по коду: ${rows.length - findings.length}, риск ${risk}/100.`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await q("UPDATE scans SET status = 'failed', error = $2, finished_at = now() WHERE id = $1", [id, msg]);
    await say(id, 'system', 'error', `Проверка упала: ${msg}`);
    await run.root?.finish('failed', msg).catch(() => {});
  } finally {
    // субагенты, оборванные остановкой, не должны висеть «в работе»
    await q("UPDATE agent_sessions SET status = 'failed', summary = coalesce(summary, 'проверка остановлена'), finished_at = now() WHERE scan_id = $1 AND status = 'running' AND role <> 'root'", [id]).catch(() => {});
    clearInterval(ticker);
    await saveSpent(run).catch(() => {});
    closeScope(id);
  }
}

/** Пакет без стенда: агенты DeepSeek читают код по чеклистам, каждая находка — с дословной цитатой и перепроверкой */
async function codeReview(run: Run, ws: Workspace, brief: string, rules: Finding[]): Promise<Finding[]> {
  const id = run.id;
  await q("UPDATE scans SET stage = 'execution' WHERE id = $1", [id]);
  await say(id, 'orchestrator', 'code-review', 'Стенда нет — атаковать нечего. Запускаю агентов читать код по чеклистам: бизнес-логика, клиент мини-аппа, сервер.');
  const rootId = run.root ? run.root.id : null;
  const ps = await startSession(id, { role: 'planner', title: 'Планировщик · задачи ревью кода', parent: rootId, model: modelName(), parentUsage: run.usage });
  const plan = await makePlan(ws, brief, rules, ps.usage);
  await ps.msg('assistant', 'text', plan.tasks.map((t) => `${t.id}. ${t.title} — чеклист ${t.checklist}\n   ${t.focus}\n   файлы: ${t.files.join(', ')}`).join('\n'));
  await ps.finish('done', `Задач: ${plan.tasks.length}${plan.fallback ? ' (план по умолчанию)' : ''}`);
  await say(id, 'planner', 'plan', `Разбил код на ${plan.tasks.length} задач: ${plan.tasks.map((t) => t.title).slice(0, 4).join('; ')}${plan.fallback ? ' (план по умолчанию)' : ''}.`);
  const found: Finding[] = [];
  let wn = 0;
  await pool(plan.tasks, run.budget.max_workers, async (task) => {
    if (budgetStop(run)) return;
    const worker = `W-${String(++wn).padStart(2, '0')}`;
    run.spent.workers++;
    await say(id, 'orchestrator', 'assign', `${task.id} → ${worker}: ${task.title}.`, { worker });
    const hs = await startSession(id, { role: 'reviewer', title: `${worker} · ${task.title}`, parent: rootId, model: config.deepseekModel(), parentUsage: run.usage });
    await hs.msg('user', 'prompt', `Задача ${task.id}: ${task.title}\nЧеклист: ${task.checklist}\nЧто проверить: ${task.focus}\nФайлы: ${task.files.join(', ')}`);
    const r = await runHunter(task, ws, brief, rules, hs.usage, (note) => {
      void hs.msg('assistant', 'tool_call', note.replace(/^\S+\s*/, ''), note.split(' ')[0]);
      void say(id, 'worker', 'step', `${worker}: ${note}`, { worker });
    });
    await hs.finish(r.trace.error ? 'failed' : 'done', `Находок ${r.findings.length}, отклонено сверкой цитат ${r.trace.evidence_rejected}${r.trace.error ? '; ошибка: ' + r.trace.error : ''}` + (r.findings.length ? '\n' + r.findings.map((f) => `- ${f.title} (${f.file}:${f.line})`).join('\n') : ''));
    found.push(...r.findings);
    await say(id, 'worker', r.findings.length ? 'poc' : 'fail', `${worker}: находок ${r.findings.length}, отклонено сверкой цитат ${r.trace.evidence_rejected}${r.trace.error ? ' — ошибка: ' + r.trace.error.slice(0, 100) : ''}.`, { worker });
    await saveSpent(run);
  });
  if (!found.length) return [];
  const { merged } = mergeFindings([...rules, ...found]);
  await say(id, 'verifier', 'thinking', `Перепроверяю ${merged.length} находок по коду…`);
  await verifyFindings(ws, merged, run.usage, orchestratorName() === 'claude' ? 'claude' : 'deepseek-review');
  const kept = merged.filter((f) => f.source === 'agent' && f.verdict !== 'rejected');
  await say(id, 'verifier', 'confirmed', `По коду подтверждаю ${kept.length}, отклоняю ${merged.filter((f) => f.verdict === 'rejected').length}.`);
  return kept;
}

async function probe(
  h: HypDraft & { id: string },
  poc: Poc,
  env: ToolEnv,
  fixture: (n: string) => string,
  scanId: string,
  worker: string
): Promise<WorkerOutcome> {
  await say(scanId, 'worker', 'step', `${worker}: ${poc.summary}`, { hypothesis: h.id, worker });
  const run = await runPoc(poc, { env, fixture });
  const c = CLASSES[h.class];
  if (run.passed) {
    return {
      status: 'poc',
      note: poc.summary,
      poc,
      run,
      steps: poc.steps.length,
      meta: c ? { title: c.title, severity: c.severity, category: c.category, plain: c.plain, impact: c.impact, fix: c.fix } : undefined
    };
  }
  const why = run.checks.filter((x) => !x.ok).map((x) => x.detail).join('; ') || run.error || 'проверки не сошлись';
  return { status: 'gave_up', note: why, steps: poc.steps.length };
}

export async function decide(scanId: string, decision: 'approve' | 'rework', note: string, by = 'operator') {
  const s = await one<{ status: string; app_name: string }>('SELECT status, app_name FROM scans WHERE id = $1', [scanId]);
  if (!s) throw new Error('нет такой проверки');
  if (s.status === 'running') throw new Error('проверка ещё идёт');
  await q("UPDATE scans SET decision = $2, decision_note = $3, decided_by = $4, decided_at = now(), status = $5 WHERE id = $1", [
    scanId,
    decision,
    note,
    by,
    decision === 'approve' ? 'approved' : 'rework'
  ]);
  await audit(scanId, by, 'scan.decision', decision, { note });
  await say(scanId, 'operator', 'decision', decision === 'approve' ? `Оператор допустил «${s.app_name}» в маркетплейс. ${note}` : `Оператор вернул «${s.app_name}» партнёру на доработку. ${note}`);
  if (note) await memWrite(null, scanId, 'operator', `Решение оператора по «${s.app_name}»: ${decision === 'approve' ? 'допущено' : 'на доработку'}. ${note}`, ['decision']);
  await notifyDecision(scanId).catch(() => {});
}

/** Какие части пакета не изменились с прошлой версии: хеш «всё|c:клиент|s:сервер» (у старых проверок — только «всё»).
 *  На dev-сервере партнёра сервер мог исправиться без нового пакета — для него «не менялся» не утверждаем. */
function sameSides(prev: string | null, cur: string, remote: boolean): { client: boolean; server: boolean } {
  if (!prev) return { client: false, server: false };
  const parse = (h: string) => {
    const [all, c, s] = h.split('|');
    return { all, client: c ? c.slice(2) : null, server: s ? s.slice(2) : null };
  };
  const p = parse(prev);
  const n = parse(cur);
  const allSame = p.all === n.all;
  const client = allSame || (p.client !== null && p.client === n.client);
  const server = !remote && (allSame || (p.server !== null && p.server === n.server));
  return { client, server };
}
