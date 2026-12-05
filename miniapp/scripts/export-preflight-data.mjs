// Выгружает демо-данные Preflight из API платформы в мини-апп: src/shared/preflight/data.ts.
// Запуск: API платформы на :8787 (npm run dev -w apps/api из platform/), затем
//   node scripts/export-preflight-data.mjs [http://127.0.0.1:8787]
// Мини-апп работает без бэкенда: данные встраиваются в пакет. Секреты и внутренние заметки не выгружаются.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = (process.argv[2] || 'http://127.0.0.1:8787').replace(/\/$/, '') + '/api';
const OUT = fileURLToPath(new URL('../src/shared/preflight/data.ts', import.meta.url));
const SEV = ['critical', 'high', 'medium', 'low'];
const mask = (s) => String(s || '').replace(/\b([a-z]{2}_(?:live|test)_|AKIA|ghp_|xox[bp]-)([A-Za-z0-9]{2})[A-Za-z0-9_\-]{4,}/g, '$1$2…');

async function get(path) {
  const r = await fetch(API + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

function service(run, svc) {
  const checks = run.checks.filter((c) => c.service === svc);
  const findings = run.findings
    .filter((f) => f.service === svc)
    .sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));
  const counts = Object.fromEntries(SEV.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  return {
    total: checks.length,
    passed: checks.filter((c) => c.status === 'passed').length,
    skipped: checks.filter((c) => c.status === 'skipped').length,
    counts,
    findings: findings.slice(0, 6).map((f) => ({
      id: f.id,
      severity: f.severity,
      title: mask(f.title),
      impact: mask(f.impact),
      fix: mask(f.recommendation),
      ref: f.guidelineRef || '',
      where: f.codeLocation ? `${f.codeLocation.file}:${f.codeLocation.line}` : '',
      platforms: f.platforms || [],
    })),
  };
}

const list = await get('/submissions');
const out = [];
for (const item of list) {
  if (item.status === 'draft') continue;
  const d = await get(`/submissions/${item.id}`);
  const s = d.submission;
  const run = d.currentRun;
  out.push({
    id: s.id,
    appName: s.appName,
    partner: s.partnerName,
    version: s.versions[s.versions.length - 1]?.version || '',
    source: s.sourceType,
    status: s.status,
    updatedAt: s.updatedAt,
    history: s.history.map((h) => ({ at: h.at, status: h.status })),
    decision: s.decision
      ? { outcome: s.decision.outcome, reviewer: s.decision.reviewer, decidedAt: s.decision.decidedAt, risks: s.decision.acceptedRisks.length }
      : null,
    run: run && run.state === 'done'
      ? { number: run.number, verdict: run.verdict, counts: run.counts, security: service(run, 'security'), qa: service(run, 'qa') }
      : null,
  });
}

const banner = `// Сгенерировано scripts/export-preflight-data.mjs из API платформы Preflight (${new Date().toISOString().slice(0, 16)}).\n// Не править руками: перегенерируйте скриптом.\n`;
writeFileSync(OUT, `${banner}import type { PfSubmission } from './types';\n\nexport const SUBMISSIONS: PfSubmission[] = ${JSON.stringify(out, null, 2)};\n`);
console.log(`Заявок: ${out.length} → ${OUT}`);
