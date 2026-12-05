// Сквозные выборки для интерфейса: трафик, вызовы инструментов, записи LLM, ассеты, уведомления, файлы пакета.
// Только чтение. Пути к файлам пакета проверяются: выйти за папку проверки нельзя.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, relative, sep } from 'node:path';
import { one, q } from './db';

const num = <T extends Record<string, unknown>>(rows: T[]) => rows.map((r) => ({ ...r, id: Number(r.id) }));

export async function globalTraffic(filter: string | null, scan: string | null) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter === 'blocked') where.push("t.decision = 'deny'");
  if (filter === 'target') where.push("t.actor = 'цель'");
  if (scan) {
    args.push(scan);
    where.push(`t.scan_id = $${args.length}`);
  }
  const rows = await q(
    `SELECT t.id, t.scan_id, t.at, t.actor, t.method, t.url, t.host, t.port, t.decision, t.reason, t.status, t.ms, t.req_sha, t.resp_sha, t.req_size, t.resp_size, s.app_name
       FROM traffic t LEFT JOIN scans s ON s.id = t.scan_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.id DESC LIMIT 400`,
    args
  );
  const totals = await one(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE decision = 'deny')::int AS blocked,
            count(*) FILTER (WHERE actor = 'цель')::int AS target, count(DISTINCT host)::int AS hosts FROM traffic`
  );
  return { rows: num(rows), totals };
}

export async function toolCalls(name: string | null, scan: string | null) {
  const where = ["c.kind = 'tool_call'"];
  const args: unknown[] = [];
  if (name) {
    args.push(name);
    where.push(`c.name = $${args.length}`);
  }
  if (scan) {
    args.push(scan);
    where.push(`c.scan_id = $${args.length}`);
  }
  const rows = await q(
    `SELECT c.id, c.scan_id, c.session_id, c.at, c.name, left(c.content, 4000) AS args, a.title AS session_title, a.role,
            r.ok, r.size AS result_size, left(r.content, 6000) AS result, r.at AS result_at
       FROM agent_messages c
       LEFT JOIN agent_sessions a ON a.id = c.session_id
       LEFT JOIN LATERAL (SELECT ok, size, content, at FROM agent_messages x
                           WHERE x.session_id = c.session_id AND x.kind = 'tool_result' AND x.id > c.id AND x.name = c.name ORDER BY x.id LIMIT 1) r ON true
      WHERE ${where.join(' AND ')} ORDER BY c.id DESC LIMIT 300`,
    args
  );
  const stats = await q(
    `SELECT name, count(*)::int AS calls,
            (SELECT count(*)::int FROM agent_messages r WHERE r.kind = 'tool_result' AND r.name = m.name AND r.ok = false) AS failed
       FROM agent_messages m WHERE kind = 'tool_call' GROUP BY name ORDER BY calls DESC`
  );
  return { rows: num(rows), stats };
}

export async function llmSessions(scan: string | null) {
  const args: unknown[] = [];
  let where = '';
  if (scan) {
    args.push(scan);
    where = 'WHERE a.scan_id = $1';
  }
  const rows = await q(
    `SELECT a.id, a.scan_id, a.parent_id, a.role, a.title, a.hypothesis_id, a.status, a.model, a.tok_in, a.tok_cache, a.tok_out, a.calls, a.compactions,
            left(a.summary, 400) AS summary, a.started_at, a.finished_at, s.app_name, s.version,
            (SELECT count(*)::int FROM agent_messages x WHERE x.session_id = a.id) AS messages
       FROM agent_sessions a LEFT JOIN scans s ON s.id = a.scan_id ${where} ORDER BY a.started_at DESC, a.id DESC LIMIT 400`,
    args
  );
  const totals = await one(
    `SELECT count(*)::int AS sessions, coalesce(sum(tok_in),0)::bigint AS tok_in, coalesce(sum(tok_cache),0)::bigint AS tok_cache,
            coalesce(sum(tok_out),0)::bigint AS tok_out, coalesce(sum(calls),0)::int AS calls, coalesce(sum(compactions),0)::int AS compactions FROM agent_sessions`
  );
  const byModel = await q(
    `SELECT coalesce(model,'—') AS model, count(*)::int AS sessions, coalesce(sum(tok_in),0)::bigint AS tok_in, coalesce(sum(tok_cache),0)::bigint AS tok_cache, coalesce(sum(tok_out),0)::bigint AS tok_out
       FROM agent_sessions GROUP BY model ORDER BY sessions DESC`
  );
  const reused = await one<{ n: number }>('SELECT count(*)::int AS n FROM verdict_cache');
  const facts = await one<{ n: number }>('SELECT count(*)::int AS n FROM facts');
  return {
    rows,
    totals: { ...totals, verdict_cache: reused?.n || 0, facts: facts?.n || 0 },
    by_model: byModel.map((m) => ({ ...m, tok_in: Number(m.tok_in), tok_cache: Number(m.tok_cache), tok_out: Number(m.tok_out) }))
  };
}

export async function assets(testbeds: { name: string; app_id?: string; app_name: string; partner: string; version: string; has_lab: boolean }[]) {
  const rows = await q(
    `SELECT s.app_id, max(s.app_name) AS app_name, max(s.partner) AS partner, count(*)::int AS scans,
            array_agg(DISTINCT s.version) AS versions, max(s.created_at) AS last_scan,
            (array_agg(s.id ORDER BY s.created_at DESC))[1] AS last_scan_id,
            (array_agg(s.risk_score ORDER BY s.created_at DESC))[1] AS last_risk,
            (array_agg(s.status ORDER BY s.created_at DESC))[1] AS last_status,
            (array_agg(s.decision ORDER BY s.created_at DESC))[1] AS last_decision,
            (SELECT count(*)::int FROM findings f JOIN scans x ON x.id = f.scan_id WHERE x.app_id = s.app_id AND f.severity IN ('critical','high')) AS high,
            (SELECT count(*)::int FROM findings f JOIN scans x ON x.id = f.scan_id WHERE x.app_id = s.app_id) AS findings,
            (SELECT count(*)::int FROM mpaas_submissions m WHERE m.app_id = s.app_id) AS submissions,
            (SELECT array_agg(DISTINCT host) FROM traffic t JOIN scans x ON x.id = t.scan_id WHERE x.app_id = s.app_id AND t.decision = 'allow') AS hosts
       FROM scans s GROUP BY s.app_id ORDER BY max(s.created_at) DESC`
  );
  const known = new Set(rows.map((r) => r.app_id));
  const pending = testbeds
    .filter((t) => !t.app_id || !known.has(t.app_id))
    .map((t) => ({ app_id: t.app_id || t.name, app_name: t.app_name, partner: t.partner, scans: 0, versions: [t.version], findings: 0, high: 0, submissions: 0, hosts: [], testbed: t.name }));
  const labs = new Map(testbeds.map((t) => [t.app_id || t.name, t]));
  return [...rows.map((r) => ({ ...r, has_lab: Boolean(labs.get(String(r.app_id))?.has_lab) })), ...pending.map((p) => ({ ...p, has_lab: Boolean(labs.get(p.app_id)?.has_lab) }))];
}

const NOTIFY_KINDS = ['confirmed', 'rejected', 'error', 'target-down', 'decision', 'wave2', 'root-summary', 'reuse'];

export async function notifications(after: number) {
  const rows = await q(
    `SELECT t.id, t.scan_id, t.at, t.actor, t.kind, t.text, s.app_name, s.version
       FROM timeline t LEFT JOIN scans s ON s.id = t.scan_id
      WHERE t.kind = ANY($1) AND t.id > $2 ORDER BY t.id DESC LIMIT 200`,
    [NOTIFY_KINDS, after]
  );
  const waiting = await q(
    `SELECT id, app_name, version, risk_score, verdict_hint, finished_at FROM scans WHERE status = 'awaiting_decision' ORDER BY finished_at DESC NULLS LAST`
  );
  return { rows: num(rows), waiting };
}

// ---------- файлы пакета (Workspace) ----------
const SKIP = new Set(['node_modules', '.git', '.idea', '.vscode', 'dist', 'build']);
const MAX_FILES = 3000;

async function scanDir(id: string): Promise<string | null> {
  const s = await one<{ target_dir: string | null }>('SELECT target_dir FROM scans WHERE id = $1', [id]);
  return s?.target_dir && existsSync(s.target_dir) ? normalize(s.target_dir) : null;
}

export async function packageFiles(id: string) {
  const root = await scanDir(id);
  if (!root) return null;
  const out: { path: string; size: number }[] = [];
  const walk = (dir: string) => {
    if (out.length >= MAX_FILES) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (out.length >= MAX_FILES) return;
      if (e.isSymbolicLink()) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(full);
      } else if (e.isFile()) out.push({ path: relative(root, full).split(sep).join('/'), size: statSync(full).size });
    }
  };
  walk(root);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return { files: out, truncated: out.length >= MAX_FILES };
}

export async function packageFile(id: string, rel: string) {
  const root = await scanDir(id);
  if (!root) return null;
  const full = normalize(join(root, rel));
  if (!full.startsWith(root + sep) || !existsSync(full) || !statSync(full).isFile()) return null;
  const size = statSync(full).size;
  const buf = readFileSync(full).subarray(0, 400_000);
  const binary = buf.subarray(0, 4000).includes(0);
  return { path: rel, size, binary, truncated: size > buf.length, content: binary ? '' : buf.toString('utf8') };
}
