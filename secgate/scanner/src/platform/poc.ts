// PoC — воспроизводимое доказательство: шаги (HTTP через scope-прокси или команда песочницы)
// и проверки результата. Исполнитель пишет PoC, верификатор прогоняет его заново с нуля
// (новый nonce, новые фикстуры) — если проверки не сошлись, находки нет. Словам агента не верим.
import { randomBytes } from 'node:crypto';
import { CANARY_URL, toolHttp, toolShell, type ToolEnv } from './tools';
import { TARGET_URL } from './config';
import { runMiniapp, type MiniappScenario } from './miniapp/emulator';

export interface PocExtract {
  var: string;
  regex: string;
  from?: 'body' | 'headers';
}

export interface PocStep {
  kind?: 'http' | 'shell' | 'miniapp';
  title?: string;
  /** шаг-сценарий для эмулятора мини-аппа: запуск страниц, тапы, заглушки ответов */
  miniapp?: MiniappScenario;
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
  /** сколько одинаковых запросов отправить одновременно (гонки, перебор) */
  parallel?: number;
  shell?: string;
  extract?: PocExtract[];
}

export interface PocCheck {
  step: number;
  in?: 'body' | 'headers';
  status?: number;
  contains?: string;
  not_contains?: string;
  regex?: string;
  /** для параллельного шага: сколько ответов с этим статусом должно быть */
  count_status?: { status: number; min?: number; max?: number };
  note?: string;
}

export interface Poc {
  summary: string;
  steps: PocStep[];
  checks: PocCheck[];
}

export interface StepEvidence {
  traffic_id: number;
  req_sha: string;
  resp_sha: string;
  decision: string;
  status: number;
}

export interface StepResult {
  step: number;
  title: string;
  kind: 'http' | 'shell' | 'miniapp';
  request: string;
  status?: number;
  statuses?: number[];
  body: string;
  headers: string;
  evidence: StepEvidence[];
}

export interface PocRun {
  passed: boolean;
  results: StepResult[];
  checks: { check: PocCheck; ok: boolean; detail: string }[];
  vars: Record<string, string>;
  error?: string;
}

export interface PocContext {
  env: ToolEnv;
  /** выдаёт свежую фикстуру стенда (например, неиспользованный промокод) */
  fixture: (name: string) => string;
}

function subst(s: string, vars: Record<string, string>): string {
  return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

function substDeep(v: unknown, vars: Record<string, string>): unknown {
  if (typeof v === 'string') return subst(v, vars);
  if (Array.isArray(v)) return v.map((x) => substDeep(x, vars));
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = substDeep(x, vars);
    return o;
  }
  return v;
}

const headerText = (h: Record<string, string>) =>
  Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

export function validatePoc(raw: unknown): { poc?: Poc; error?: string } {
  const p = raw as Poc;
  if (!p || typeof p !== 'object') return { error: 'PoC должен быть объектом' };
  if (!Array.isArray(p.steps) || p.steps.length === 0) return { error: 'нужен хотя бы один шаг в steps' };
  if (p.steps.length > 12) return { error: 'не больше 12 шагов' };
  if (!Array.isArray(p.checks) || p.checks.length === 0) return { error: 'нужна хотя бы одна проверка в checks — иначе это не доказательство' };
  for (const c of p.checks) {
    if (typeof c.step !== 'number' || c.step < 0 || c.step >= p.steps.length) return { error: `check.step ${c.step} вне диапазона шагов` };
  }
  for (const s of p.steps) {
    if ((s.parallel || 1) > 20) return { error: 'parallel не больше 20' };
    if (s.kind === 'shell' && !s.shell) return { error: 'у шага shell нет команды' };
    if (s.kind === 'miniapp' && !(s.miniapp && Array.isArray(s.miniapp.actions) && s.miniapp.actions.length)) return { error: 'у шага miniapp нет сценария: miniapp.actions' };
  }
  return { poc: { summary: String(p.summary || ''), steps: p.steps, checks: p.checks } };
}

export async function runPoc(poc: Poc, ctx: PocContext): Promise<PocRun> {
  const vars: Record<string, string> = {
    target: ctx.env.target || TARGET_URL,
    canary: CANARY_URL,
    nonce: randomBytes(5).toString('hex')
  };
  const results: StepResult[] = [];
  try {
    for (let i = 0; i < poc.steps.length; i++) {
      const s = poc.steps[i];
      // фикстуры по требованию: {{fixture.promo}}
      const rawJson = JSON.stringify(s);
      for (const m of rawJson.matchAll(/\{\{\s*fixture\.(\w+)\s*\}\}/g)) {
        if (!vars['fixture.' + m[1]]) vars['fixture.' + m[1]] = ctx.fixture(m[1]);
      }
      const kind = s.kind === 'miniapp' || (s.miniapp && !s.url) ? 'miniapp' : s.kind === 'shell' || (s.shell && !s.url) ? 'shell' : 'http';
      if (kind === 'miniapp') {
        // личность из супераппа — свежая учётка злоумышленника, если сценарий не задал свою
        if (!vars['fixture.attacker']) vars['fixture.attacker'] = ctx.fixture('attacker');
        const phone = vars['fixture.attacker'];
        const sc = substDeep(s.miniapp, vars) as MiniappScenario;
        ctx.env.countTool();
        const r = await runMiniapp(ctx.env, sc, { identity: { bankUserId: 'bcc-sg-' + phone, phoneNumber: phone, firstName: 'Тест', lastName: 'Клиентов' } });
        const acts = (sc.actions || []).map((a) => a.open || a.tap || (a.input && a.input.handler) || (a.launch ? 'запуск' : '?')).join(' → ');
        results.push({
          step: i,
          title: subst(s.title || 'эмулятор мини-аппа', vars),
          kind,
          request: 'эмулятор мини-аппа: ' + acts,
          status: r.ok ? 200 : 0,
          body: r.transcript,
          headers: '',
          evidence: r.requests.filter((x) => x.traffic_id).map((x) => ({ traffic_id: x.traffic_id!, req_sha: '', resp_sha: '', decision: 'allow', status: x.status }))
        });
      } else if (kind === 'shell') {
        const cmd = subst(String(s.shell), vars);
        const out = await toolShell(ctx.env, cmd);
        results.push({ step: i, title: subst(s.title || 'команда песочницы', vars), kind, request: '$ ' + cmd, body: out, headers: '', evidence: [] });
      } else {
        const method = String(s.method || 'GET').toUpperCase();
        const url = subst(String(s.url || '/'), vars);
        const headers = substDeep(s.headers || {}, vars) as Record<string, string>;
        const body = substDeep(s.body, vars);
        const n = Math.max(1, Math.min(20, Number(s.parallel) || 1));
        const rs = await Promise.all(Array.from({ length: n }, () => toolHttp(ctx.env, { method, url, headers, body })));
        const first = rs[0];
        results.push({
          step: i,
          title: subst(s.title || `${method} ${url}`, vars),
          kind,
          request: `${method} ${url}${n > 1 ? ` ×${n} одновременно` : ''}${body !== undefined ? '\n' + JSON.stringify(body) : ''}`,
          status: first.status,
          statuses: n > 1 ? rs.map((r) => r.status) : undefined,
          body: rs.map((r) => r.body).join(n > 1 ? '\n---\n' : ''),
          headers: headerText(first.headers),
          evidence: rs.map((r) => ({ traffic_id: r.traffic_id, req_sha: r.req_sha, resp_sha: r.resp_sha, decision: r.decision, status: r.status }))
        });
      }
      const last = results[results.length - 1];
      for (const ex of s.extract || []) {
        let re: RegExp;
        try {
          re = new RegExp(ex.regex, 'i');
        } catch {
          continue;
        }
        const m = (ex.from === 'headers' ? last.headers : last.body).match(re);
        if (m) vars[ex.var] = m[1] ?? m[0];
      }
    }
  } catch (e) {
    return { passed: false, results, checks: [], vars, error: e instanceof Error ? e.message : String(e) };
  }

  const checks = poc.checks.map((c) => {
    const r = results[c.step];
    if (!r) return { check: c, ok: false, detail: 'шаг не выполнялся' };
    const text = c.in === 'headers' ? r.headers : r.body;
    const fails: string[] = [];
    if (c.status !== undefined && r.status !== c.status) fails.push(`статус ${r.status}, ожидали ${c.status}`);
    if (c.contains !== undefined && !text.toLowerCase().includes(subst(c.contains, vars).toLowerCase()))
      fails.push(`нет «${subst(c.contains, vars).slice(0, 80)}»`);
    if (c.not_contains !== undefined && text.toLowerCase().includes(subst(c.not_contains, vars).toLowerCase()))
      fails.push(`есть «${subst(c.not_contains, vars).slice(0, 80)}»`);
    if (c.regex !== undefined) {
      try {
        if (!new RegExp(subst(c.regex, vars), 'i').test(text)) fails.push(`не совпало с /${c.regex.slice(0, 80)}/`);
      } catch {
        fails.push('плохой regex в проверке');
      }
    }
    if (c.count_status) {
      const all = r.statuses || (r.status !== undefined ? [r.status] : []);
      const n = all.filter((x) => x === c.count_status!.status).length;
      if (c.count_status.min !== undefined && n < c.count_status.min) fails.push(`ответов ${c.count_status.status}: ${n}, нужно ≥ ${c.count_status.min}`);
      if (c.count_status.max !== undefined && n > c.count_status.max) fails.push(`ответов ${c.count_status.status}: ${n}, нужно ≤ ${c.count_status.max}`);
    }
    return { check: c, ok: fails.length === 0, detail: fails.length ? fails.join('; ') : c.note || 'сошлось' };
  });
  return { passed: checks.length > 0 && checks.every((c) => c.ok), results, checks, vars };
}
