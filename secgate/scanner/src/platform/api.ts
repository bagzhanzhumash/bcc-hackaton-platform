// API и веб-интерфейс оператора. Только 127.0.0.1; изменяющие запросы — только с JSON (чужой сайт не отправит без preflight).
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { config } from '../env';
import { paths, ports, DEFAULT_BUDGET } from './config';
import { one, q } from './db';
import { getEvidence } from './evidence-store';
import { askRoot, decide, listTestbeds, replayFinding, reproReport, runningScan, startScan, startScanDir, stopScan } from './orchestrator';
import { deleteSkill, getSkill, listSkills, skillStats, uploadSkills, upsertSkill } from './skill-library';
import { publicSettings, rotateWebhookToken, testProvider, updateSettings } from './settings';
import { checkToken, intake, linkScan, listSubmissions, submissionStatus } from './mpaas';
import { memSearch } from './tools';
import { scopeCounters } from './scope-proxy';
import { audit } from './events';
import { assets, globalTraffic, llmSessions, notifications, packageFile, packageFiles, toolCalls } from './explorer';
import { toolRegistry } from './agents';
import { remoteTarget, validateDast } from './target';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const short = (id: unknown) => String(id || '').split('/').pop() || '';

function isLocal(req: http.IncomingMessage) {
  const a = String(req.socket.remoteAddress || '');
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

/** Пакет из интерфейса или из конвейера mPaaS → распаковка → проверка */
async function acceptPackage(b: Record<string, unknown>, source: 'upload' | 'webhook') {
  const b64 = String(b.package_base64 || '');
  if (!b64) throw new Error('нужен package_base64 — zip-архив мини-приложения в base64');
  // dev-сервер партнёра для живой проверки: проверяем до распаковки, чтобы не принять заявку наполовину
  const target = b.dast ? remoteTarget(validateDast(b.dast)) : null;
  const zip = Buffer.from(b64, 'base64');
  const domains = Array.isArray(b.declared_domains)
    ? (b.declared_domains as unknown[]).map(String)
    : String(b.declared_domains || '').split(/[\s,;]+/).filter(Boolean);
  const r = await intake(zip, {
    app_id: String(b.app_id || ''),
    version: String(b.version || ''),
    app_name: b.app_name ? String(b.app_name) : undefined,
    partner: b.partner ? String(b.partner) : undefined,
    application_id: b.application_id ? String(b.application_id) : undefined,
    declared_domains: domains,
    callback_url: b.callback_url ? String(b.callback_url) : undefined,
    source
  });
  const scanId = await startScanDir(r.targetDir, r.submission, target, {
    useLlm: b.use_llm === undefined ? true : Boolean(b.use_llm),
    operator: source === 'webhook' ? 'mpaas (вебхук)' : 'operator (веб)'
  }, `mPaaS ${r.submissionId}`);
  await linkScan(r.submissionId, scanId);
  return { submissionId: r.submissionId, scanId };
}

function json(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req: http.IncomingMessage, limit = 1024 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > limit) throw new Error('слишком большой запрос');
    chunks.push(c as Buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

async function scanDetail(id: string) {
  const scan = await one('SELECT * FROM scans WHERE id = $1', [id]);
  if (!scan) return null;
  const hypotheses = (await q('SELECT * FROM hypotheses WHERE scan_id = $1 ORDER BY id', [id])).map((h) => ({ ...h, id: short(h.id) }));
  const findings = (await q('SELECT * FROM findings WHERE scan_id = $1 ORDER BY id', [id])).map((f) => ({
    ...f,
    id: short(f.id),
    hypothesis_id: f.hypothesis_id ? short(f.hypothesis_id) : null
  }));
  const scope = await q('SELECT actor, host, port, note FROM scope_rules WHERE scan_id = $1 ORDER BY id', [id]);
  const traffic = await one<{ total: number; blocked: number; target: number; blocked_target: number }>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE decision = 'deny')::int AS blocked,
            count(*) FILTER (WHERE actor = 'цель')::int AS target,
            count(*) FILTER (WHERE actor = 'цель' AND decision = 'deny')::int AS blocked_target
       FROM traffic WHERE scan_id = $1`,
    [id]
  );
  const auditCount = await one<{ n: number }>('SELECT count(*)::int AS n FROM audit WHERE scan_id = $1', [id]);
  return { scan, hypotheses, findings, scope, traffic, audit_count: auditCount?.n || 0, live: scopeCounters(id) };
}

async function route(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url || '/', 'http://localhost');
  const p = url.pathname;
  const method = req.method || 'GET';

  if (method === 'POST' && !String(req.headers['content-type'] || '').includes('application/json'))
    return json(res, 415, { error: 'нужен application/json' });

  // ---- вебхук mPaaS: единственное, что доступно не с этой машины (если SECGATE_BIND открыт), и только по токену ----
  if (p.startsWith('/api/integrations/mpaas/')) {
    if (!checkToken(req.headers.authorization)) return json(res, 401, { error: 'нужен заголовок Authorization: Bearer <токен интеграции>' });
    if (p === '/api/integrations/mpaas/submissions' && method === 'POST') {
      try {
        const b = await body(req, 45 * 1024 * 1024);
        const r = await acceptPackage(b, 'webhook');
        return json(res, 202, { submission_id: r.submissionId, scan_id: r.scanId, status_url: `/api/integrations/mpaas/submissions/${r.submissionId}` });
      } catch (e) {
        return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    const sm = p.match(/^\/api\/integrations\/mpaas\/submissions\/([\w-]+)$/);
    if (sm && method === 'GET') {
      const st = await submissionStatus(sm[1]);
      return st ? json(res, 200, st) : json(res, 404, { error: 'нет такой заявки' });
    }
    return json(res, 404, { error: 'нет такого метода' });
  }

  // всё остальное — только с этой машины (и защита от DNS-rebinding)
  const host = String(req.headers.host || '');
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host) || !isLocal(req)) return json(res, 403, { error: 'только локальный доступ' });

  if (p === '/api/health') return json(res, 200, { ok: true });

  if (p === '/api/settings' && method === 'GET') return json(res, 200, publicSettings());
  if (p === '/api/settings' && method === 'POST') {
    try {
      const changed = updateSettings(await body(req));
      await audit(null, 'operator (веб)', 'settings.update', changed.join(', '));
      return json(res, 200, publicSettings());
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (p === '/api/settings/test' && method === 'POST') {
    const b = await body(req);
    return json(res, 200, await testProvider(String(b.provider)));
  }
  if (p === '/api/settings/mpaas-token' && method === 'POST') {
    const token = rotateWebhookToken();
    await audit(null, 'operator (веб)', 'settings.mpaas_token', 'выпущен новый токен');
    return json(res, 200, { token });
  }
  if (p === '/api/mpaas/submissions' && method === 'GET') return json(res, 200, await listSubmissions());
  if (p === '/api/packages' && method === 'POST') {
    try {
      const b = await body(req, 45 * 1024 * 1024);
      const r = await acceptPackage(b, 'upload');
      return json(res, 202, { submission_id: r.submissionId, id: r.scanId });
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  if (p === '/api/overview' && method === 'GET') {
    const totals = await one(
      `SELECT (SELECT count(*)::int FROM scans) AS scans,
              (SELECT count(*)::int FROM findings WHERE status = 'reproduced') AS reproduced,
              (SELECT count(*)::int FROM traffic WHERE decision = 'deny') AS blocked,
              (SELECT count(*)::int FROM memory) AS memory,
              (SELECT count(*)::int FROM evidence_blobs) AS evidence`
    );
    return json(res, 200, {
      engine: {
        deepseek: config.hasDeepseek(),
        claude: config.hasClaude(),
        deepseek_model: config.deepseekModel(),
        claude_model: config.claudeModel()
      },
      ports,
      running: runningScan(),
      testbeds: listTestbeds(),
      default_budget: DEFAULT_BUDGET,
      totals
    });
  }

  if (p === '/api/scans' && method === 'GET') {
    const rows = await q(
      `SELECT s.id, s.app_name, s.app_id, s.partner, s.version, s.application_id, s.status, s.stage, s.mode, s.risk_score, s.verdict_hint, s.decision,
              s.created_at, s.finished_at, s.stats, s.spent,
              (SELECT count(*)::int FROM hypotheses h WHERE h.scan_id = s.id) AS hyp_total,
              (SELECT count(*)::int FROM hypotheses h WHERE h.scan_id = s.id AND h.status IN ('confirmed','not_confirmed','not_reproduced','killed','skipped')) AS hyp_done,
              (SELECT count(*)::int FROM hypotheses h WHERE h.scan_id = s.id AND h.status = 'confirmed') AS hyp_confirmed,
              (SELECT count(*)::int FROM agent_sessions a WHERE a.scan_id = s.id) AS sessions
         FROM scans s ORDER BY s.created_at DESC LIMIT 100`
    );
    return json(res, 200, rows);
  }

  if (p === '/api/scans' && method === 'POST') {
    const b = await body(req);
    try {
      const id = await startScan({
        testbed: String(b.testbed || 'zerno-coffee'),
        useLlm: Boolean(b.use_llm),
        reuse: b.reuse === undefined ? true : Boolean(b.reuse),
        budget: (b.budget as Record<string, number>) || {},
        operator: 'operator (веб)'
      });
      return json(res, 202, { id });
    } catch (e) {
      return json(res, 409, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  let m = p.match(/^\/api\/scans\/([\w-]+)$/);
  if (m && method === 'GET') {
    const d = await scanDetail(m[1]);
    return d ? json(res, 200, d) : json(res, 404, { error: 'нет такой проверки' });
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/timeline$/);
  if (m && method === 'GET') {
    const after = Number(url.searchParams.get('after') || 0);
    const rows = await q('SELECT id, at, actor, kind, text, data FROM timeline WHERE scan_id = $1 AND id > $2 ORDER BY id LIMIT 500', [m[1], after]);
    return json(res, 200, rows.map((r) => ({ ...r, id: Number(r.id) })));
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/traffic$/);
  if (m && method === 'GET') {
    const filter = url.searchParams.get('filter');
    const where = filter === 'blocked' ? "AND decision = 'deny'" : filter === 'target' ? "AND actor = 'цель'" : '';
    const rows = await q(
      `SELECT id, at, actor, method, url, host, port, decision, reason, status, ms, req_sha, resp_sha FROM traffic WHERE scan_id = $1 ${where} ORDER BY id DESC LIMIT 300`,
      [m[1]]
    );
    return json(res, 200, rows.map((r) => ({ ...r, id: Number(r.id) })));
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/audit$/);
  if (m && method === 'GET') {
    const rows = await q('SELECT id, at, actor, action, target, detail, ok FROM audit WHERE scan_id = $1 ORDER BY id DESC LIMIT 400', [m[1]]);
    return json(res, 200, rows.map((r) => ({ ...r, id: Number(r.id) })));
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/decision$/);
  if (m && method === 'POST') {
    const b = await body(req);
    const d = String(b.decision);
    if (d !== 'approve' && d !== 'rework') return json(res, 400, { error: 'decision: approve или rework' });
    try {
      await decide(m[1], d, String(b.note || '').slice(0, 2000), 'operator (веб)');
      return json(res, 200, { ok: true });
    } catch (e) {
      return json(res, 409, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/stop$/);
  if (m && method === 'POST') {
    const ok = stopScan(m[1]);
    if (ok) await audit(m[1], 'operator (веб)', 'scan.stop', m[1]);
    return json(res, ok ? 200 : 409, ok ? { ok } : { error: 'эта проверка не идёт' });
  }

  // ---- сессии агентов ----
  m = p.match(/^\/api\/scans\/([\w-]+)\/sessions$/);
  if (m && method === 'GET') {
    const rows = await q(
      `SELECT id, parent_id, role, title, hypothesis_id, status, model, tok_in, tok_cache, tok_out, calls, compactions, summary, started_at, finished_at,
              (SELECT count(*)::int FROM agent_messages x WHERE x.session_id = a.id) AS messages
         FROM agent_sessions a WHERE scan_id = $1 ORDER BY id`,
      [m[1]]
    );
    const skills = await q<{ n: number }>('SELECT count(*)::int AS n FROM skill_calls WHERE scan_id = $1', [m[1]]);
    const facts = await q<{ n: number }>('SELECT count(*)::int AS n FROM facts WHERE scan_id = $1', [m[1]]);
    return json(res, 200, { sessions: rows, skill_calls: skills[0]?.n || 0, facts: facts[0]?.n || 0 });
  }

  m = p.match(/^\/api\/sessions\/([\w-]+\/A-\d+)\/messages$/);
  if (m && method === 'GET') {
    const after = Number(url.searchParams.get('after') || 0);
    const rows = await q(
      'SELECT id, at, role, kind, name, content, size, ok FROM agent_messages WHERE session_id = $1 AND id > $2 ORDER BY id LIMIT 400',
      [m[1], after]
    );
    return json(res, 200, rows.map((r) => ({ ...r, id: Number(r.id), content: String(r.content || '').slice(0, 20_000) })));
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/ask$/);
  if (m && method === 'POST') {
    const b = await body(req);
    const text = String(b.text || '').trim();
    if (!text) return json(res, 400, { error: 'пустое сообщение' });
    try {
      return json(res, 200, { answer: await askRoot(m[1], text, b.directive !== false) });
    } catch (e) {
      return json(res, 409, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  if (p === '/api/findings' && method === 'GET') {
    const rows = await q(
      `SELECT f.id, f.scan_id, f.title, f.severity, f.category, f.side, f.file, f.line, f.status, f.source, f.created_at, s.app_name, s.version, s.partner
         FROM findings f JOIN scans s ON s.id = f.scan_id ORDER BY f.created_at DESC, f.id LIMIT 400`
    );
    return json(res, 200, rows.map((r) => ({ ...r, id: String(r.id).split('/').pop() })));
  }

  // ---- сквозные страницы: Traffic, Tool Execution, LLM Recording, Assets, Notifications, Workspace, Agent, Tools ----
  if (p === '/api/traffic' && method === 'GET') return json(res, 200, await globalTraffic(url.searchParams.get('filter'), url.searchParams.get('scan')));
  if (p === '/api/tool-calls' && method === 'GET') return json(res, 200, await toolCalls(url.searchParams.get('name'), url.searchParams.get('scan')));
  if (p === '/api/llm' && method === 'GET') return json(res, 200, await llmSessions(url.searchParams.get('scan')));
  if (p === '/api/assets' && method === 'GET') return json(res, 200, await assets(listTestbeds()));
  if (p === '/api/notifications' && method === 'GET') return json(res, 200, await notifications(Number(url.searchParams.get('after') || 0)));
  if (p === '/api/tools' && method === 'GET') return json(res, 200, toolRegistry());
  if (p === '/api/agents' && method === 'GET') {
    const roles = ['root', 'planner', 'skeptic', 'worker', 'reviewer'];
    const brain = config.hasClaude() ? config.claudeModel() : config.hasDeepseek() ? config.deepseekModel() : null;
    const skills = await listSkills();
    const stats = await q<{ role: string; sessions: number; tok: number }>(
      'SELECT role, count(*)::int AS sessions, coalesce(sum(tok_in + tok_out),0)::int AS tok FROM agent_sessions GROUP BY role'
    );
    return json(res, 200, {
      roles: roles.map((r) => ({
        role: r,
        model: r === 'worker' || r === 'reviewer' ? (config.hasDeepseek() ? config.deepseekModel() : null) : brain,
        skills: skills.filter((s) => s.enabled && (s.agents || []).includes(r)).length,
        sessions: stats.find((x) => x.role === r)?.sessions || 0,
        tokens: stats.find((x) => x.role === r)?.tok || 0
      })),
      budget: DEFAULT_BUDGET
    });
  }
  m = p.match(/^\/api\/scans\/([\w-]+)\/repro$/);
  if (m && method === 'GET') {
    const r = await reproReport(m[1]);
    return r ? json(res, 200, r) : json(res, 404, { error: 'scan not found' });
  }
  m = p.match(/^\/api\/scans\/([\w-]+)\/findings\/([\w-]+)\/replay$/);
  if (m && method === 'POST') {
    try {
      return json(res, 200, await replayFinding(m[1], m[2], 'operator (web)'));
    } catch (e) {
      return json(res, 409, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  m = p.match(/^\/api\/scans\/([\w-]+)\/files$/);
  if (m && method === 'GET') {
    const r = await packageFiles(m[1]);
    return r ? json(res, 200, r) : json(res, 404, { error: 'package folder not found' });
  }
  m = p.match(/^\/api\/scans\/([\w-]+)\/file$/);
  if (m && method === 'GET') {
    const r = await packageFile(m[1], String(url.searchParams.get('path') || ''));
    return r ? json(res, 200, r) : json(res, 404, { error: 'file not found' });
  }

  m = p.match(/^\/api\/scans\/([\w-]+)\/facts$/);
  if (m && method === 'GET') {
    return json(res, 200, await q('SELECT id, session_id, text, at FROM facts WHERE scan_id = $1 ORDER BY id', [m[1]]));
  }

  // ---- скиллы ----
  if (p === '/api/skills' && method === 'GET') return json(res, 200, await listSkills());
  if (p === '/api/skills/stats' && method === 'GET') return json(res, 200, await skillStats());
  if (p === '/api/skills' && method === 'POST') {
    try {
      const name = await upsertSkill(await body(req));
      await audit(null, 'operator (веб)', 'skill.save', name);
      return json(res, 200, { name });
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (p === '/api/skills/upload' && method === 'POST') {
    try {
      const b = await body(req, 8 * 1024 * 1024);
      const names = await uploadSkills(String(b.filename || 'SKILL.md'), Buffer.from(String(b.content_base64 || ''), 'base64'));
      await audit(null, 'operator (веб)', 'skill.upload', names.join(', '));
      return json(res, 200, { names });
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  m = p.match(/^\/api\/skills\/([a-z0-9-]+)$/);
  if (m && method === 'GET') {
    const s = await getSkill(m[1]);
    return s ? json(res, 200, s) : json(res, 404, { error: 'нет такого скилла' });
  }
  m = p.match(/^\/api\/skills\/([a-z0-9-]+)\/delete$/);
  if (m && method === 'POST') {
    try {
      await deleteSkill(m[1]);
      await audit(null, 'operator (веб)', 'skill.delete', m[1]);
      return json(res, 200, { ok: true });
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  m = p.match(/^\/api\/evidence\/([a-f0-9]{64})$/);
  if (m && method === 'GET') {
    const buf = getEvidence(m[1]);
    if (!buf) return json(res, 404, { error: 'нет такого доказательства или хеш не сошёлся' });
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" });
    return res.end(buf);
  }

  if (p === '/api/memory' && method === 'GET') {
    const query = String(url.searchParams.get('q') || '').trim();
    if (query) return json(res, 200, await memSearch(null, query, 12));
    const rows = await q('SELECT id, scan_id, kind, text, tags, created_at FROM memory ORDER BY id DESC LIMIT 60');
    return json(res, 200, rows.map((r) => ({ ...r, id: Number(r.id) })));
  }

  if (p.startsWith('/api/')) return json(res, 404, { error: 'нет такого метода' });

  // статика интерфейса
  const rel = p === '/' || !extname(p) ? 'index.html' : p.replace(/^\/+/, '');
  const file = normalize(join(paths.ui, rel));
  if (!file.startsWith(normalize(paths.ui)) || !existsSync(file)) return json(res, 404, { error: 'не найдено' });
  res.writeHead(200, {
    'content-type': MIME[extname(file)] || 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
  });
  res.end(readFileSync(file));
}

export function startApi(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    route(req, res).catch((e) => {
      try {
        json(res, 500, { error: e instanceof Error ? e.message : String(e) });
      } catch {
        /* ответ уже ушёл */
      }
    });
  });
  // SECGATE_BIND=0.0.0.0 — чтобы конвейер mPaaS мог дойти до вебхука; интерфейс всё равно только локальный
  return new Promise((resolve) => server.listen(ports.ui, process.env.SECGATE_BIND || '127.0.0.1', () => resolve(server)));
}
