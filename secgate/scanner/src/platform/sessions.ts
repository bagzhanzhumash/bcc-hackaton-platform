// Сессии агентов: главный агент и субагенты. Каждое сообщение, вызов инструмента и ответ пишутся в БД сразу —
// интерфейс показывает их вживую. В модель уходит не вся история, а только нужное (см. compact в agents.ts),
// полный текст всегда можно достать из БД по ссылке.
import { createHash } from 'node:crypto';
import { one, q } from './db';
import { embed, toPgVector } from './embed';
import type { Usage } from '../types';

const USAGE_KEYS = ['deepseek_input', 'deepseek_output', 'claude_input', 'claude_output', 'llm_calls', 'deepseek_cache'] as const;

export const emptyUsage = (): Usage => ({ deepseek_input: 0, deepseek_output: 0, claude_input: 0, claude_output: 0, llm_calls: 0, deepseek_cache: 0 });

/** Счётчик токенов сессии, который одновременно пополняет общий счётчик проверки (`usage.x += n` работает как обычно) */
function teeUsage(own: Usage, parent: Usage): Usage {
  const o = {} as Usage;
  for (const k of USAGE_KEYS) {
    Object.defineProperty(o, k, {
      enumerable: true,
      get: () => own[k] || 0,
      set: (v: number) => {
        const d = v - (own[k] || 0);
        own[k] = v;
        parent[k] = (parent[k] || 0) + d;
      }
    });
  }
  return o;
}

export type SessionRole = 'root' | 'planner' | 'skeptic' | 'worker' | 'reviewer' | 'verifier';
export type MsgRole = 'system' | 'user' | 'assistant' | 'tool' | 'note' | 'operator';
export type MsgKind = 'prompt' | 'reasoning' | 'text' | 'tool_call' | 'tool_result' | 'summary' | 'compacted' | 'skill' | 'note';

const seq = new Map<string, number>();

export class AgentSession {
  readonly own: Usage = emptyUsage();
  readonly usage: Usage;
  compactions = 0;
  constructor(
    readonly id: string,
    readonly scanId: string,
    readonly role: SessionRole,
    parentUsage: Usage
  ) {
    this.usage = teeUsage(this.own, parentUsage);
  }

  /** Запись в транскрипт. Возвращает id сообщения — по нему агент может достать полный текст (ctx_get). */
  async msg(role: MsgRole, kind: MsgKind, content: string, name?: string, ok?: boolean): Promise<number> {
    const text = String(content ?? '');
    const r = await one<{ id: number }>(
      'INSERT INTO agent_messages (session_id, scan_id, role, kind, name, content, size, ok) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [this.id, this.scanId, role, kind, name || null, text.slice(0, 60_000), text.length, ok ?? null]
    );
    await this.flush();
    return Number(r?.id || 0);
  }

  async flush() {
    const u = this.own;
    await q('UPDATE agent_sessions SET tok_in = $2, tok_cache = $3, tok_out = $4, calls = $5, compactions = $6 WHERE id = $1', [
      this.id,
      (u.deepseek_input || 0) + (u.claude_input || 0),
      u.deepseek_cache || 0,
      (u.deepseek_output || 0) + (u.claude_output || 0),
      u.llm_calls || 0,
      this.compactions
    ]);
  }

  async finish(status: 'done' | 'failed' | 'gave_up' | 'skipped', summary: string) {
    await this.flush();
    await q('UPDATE agent_sessions SET status = $2, summary = $3, finished_at = now() WHERE id = $1', [this.id, status, summary.slice(0, 2000)]);
    live.delete(this.id);
  }
}

/** Живые сессии: чтобы два места (оркестратор и вопрос оператора) не перезаписывали счётчики друг друга */
const live = new Map<string, AgentSession>();

/** Подключиться к существующей сессии (например, к главному агенту завершённой проверки) */
export async function attachSession(id: string, parentUsage: Usage): Promise<AgentSession | null> {
  const hit = live.get(id);
  if (hit) return hit;
  const r = await one<{ scan_id: string; role: SessionRole; tok_in: number; tok_cache: number; tok_out: number; calls: number; compactions: number }>(
    'SELECT scan_id, role, tok_in, tok_cache, tok_out, calls, compactions FROM agent_sessions WHERE id = $1',
    [id]
  );
  if (!r) return null;
  const s = new AgentSession(id, r.scan_id, r.role, parentUsage);
  Object.assign(s.own, { deepseek_input: r.tok_in, deepseek_cache: r.tok_cache, deepseek_output: r.tok_out, llm_calls: r.calls });
  s.compactions = r.compactions;
  return s;
}

export async function startSession(
  scanId: string,
  o: { role: SessionRole; title: string; parent?: string | null; hypothesis?: string | null; model?: string; parentUsage: Usage }
): Promise<AgentSession> {
  const n = (seq.get(scanId) || 0) + 1;
  seq.set(scanId, n);
  const id = `${scanId}/A-${String(n).padStart(2, '0')}`;
  await q('INSERT INTO agent_sessions (id, scan_id, parent_id, role, title, hypothesis_id, model) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    id,
    scanId,
    o.parent || null,
    o.role,
    o.title,
    o.hypothesis || null,
    o.model || null
  ]);
  const s = new AgentSession(id, scanId, o.role, o.parentUsage);
  live.set(id, s);
  return s;
}

/** Полный текст сообщения по ссылке — только своей проверки */
export async function messageById(scanId: string, id: number): Promise<string | null> {
  const r = await one<{ content: string }>('SELECT content FROM agent_messages WHERE id = $1 AND scan_id = $2', [id, scanId]);
  return r ? r.content : null;
}

// ---------- Факты проверки: общий контекст субагентов ----------
export async function saveFact(scanId: string, sessionId: string | null, text: string) {
  const t = text.trim().slice(0, 600);
  if (!t) return;
  const vec = toPgVector(embed(t));
  const dup = await one<{ sim: number }>('SELECT 1 - (embedding <=> $1) AS sim FROM facts WHERE scan_id = $2 ORDER BY embedding <=> $1 LIMIT 1', [vec, scanId]);
  if (dup && Number(dup.sim) > 0.95) return;
  await q('INSERT INTO facts (scan_id, session_id, text, embedding) VALUES ($1,$2,$3,$4)', [scanId, sessionId, t, vec]);
}

export async function searchFacts(scanId: string, query: string, k = 6): Promise<string[]> {
  const rows = await q<{ text: string; sim: number }>(
    'SELECT text, 1 - (embedding <=> $1) AS sim FROM facts WHERE scan_id = $2 ORDER BY embedding <=> $1 LIMIT $3',
    [toPgVector(embed(query)), scanId, k]
  );
  return rows.filter((r) => Number(r.sim) > 0.1).map((r) => r.text);
}

export async function allFacts(scanId: string, limit = 40): Promise<string[]> {
  return (await q<{ text: string }>('SELECT text FROM facts WHERE scan_id = $1 ORDER BY id DESC LIMIT $2', [scanId, limit])).map((r) => r.text);
}

// ---------- Указания оператора ----------
export async function addDirective(scanId: string, text: string) {
  await q('INSERT INTO operator_directives (scan_id, text) VALUES ($1,$2)', [scanId, text.slice(0, 1000)]);
}

export async function directives(scanId: string): Promise<string[]> {
  return (await q<{ text: string }>('SELECT text FROM operator_directives WHERE scan_id = $1 ORDER BY id', [scanId])).map((r) => r.text);
}

// ---------- Кеш вердиктов: не перепроверять то же самое на том же коде ----------
const METHOD_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+/i;
const PARAM_SEG = /^(:\w+|\{[^}]+\}|<[^>]+>|\[[^\]]+\]|\$\{[^}]+\}|\d+|[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{24,})$/i;

/** «POST https://host/api/Orders/42/pay?x=1» и «post /api/orders/:id/pay/» — один эндпоинт: POST /api/orders/:p/pay */
export function normEndpoint(endpoint: string): string {
  const s = String(endpoint || '').trim();
  const m = s.match(METHOD_RE);
  const method = m ? m[1].toUpperCase() + ' ' : '';
  const raw = (m ? s.slice(m[0].length) : s).replace(/^https?:\/\/[^/]+/i, '').split(/[?#\s]/)[0];
  const path = raw
    .split('/')
    .map((seg) => (PARAM_SEG.test(seg) ? ':p' : seg.toLowerCase()))
    .join('/')
    .replace(/\/+$/, '');
  return method + (path || '/');
}

/**
 * Ключ повторной проверки: класс атаки + нормализованный эндпоинт + хеш кода обработчика.
 * Строка, на которую сослался планировщик, в ключ не входит: она меняется от прогона к прогону.
 */
export function fingerprint(cls: string, endpoint: string, codeKey: string): string {
  return createHash('sha256').update(`v2\n${cls}\n${normEndpoint(endpoint)}\n${codeKey}`).digest('hex');
}

export function codeHash(text: string): string {
  return createHash('sha256').update(text.replace(/\s+/g, ' ')).digest('hex').slice(0, 24);
}

export interface CachedVerdict {
  outcome: 'confirmed' | 'not_confirmed' | 'killed';
  note: string;
  scan_id: string;
  poc: unknown;
  steps_budget: number | null;
}

export async function cachedVerdict(fp: string): Promise<CachedVerdict | undefined> {
  return one<CachedVerdict>('SELECT outcome, note, scan_id, poc, steps_budget FROM verdict_cache WHERE fingerprint = $1', [fp]);
}

export async function rememberVerdict(
  fp: string,
  cls: string,
  endpoint: string,
  outcome: CachedVerdict['outcome'],
  note: string,
  scanId: string,
  poc?: unknown,
  stepsBudget?: number
) {
  await q(
    `INSERT INTO verdict_cache (fingerprint, class, endpoint, outcome, note, scan_id, poc, steps_budget) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (fingerprint) DO UPDATE SET outcome = $4, note = $5, scan_id = $6, poc = $7, steps_budget = $8, at = now()`,
    [fp, cls, normEndpoint(endpoint), outcome, note.slice(0, 500), scanId, poc ? JSON.stringify(poc) : null, stepsBudget ?? null]
  );
}
