// Весь проход проверки: инвентаризация → правила → план → охота → проверка → отчёт.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './env';
import { buildInventory, inventoryBrief } from './inventory';
import { runRules, RULES_VERSION } from './rules';
import { mergeFindings, riskScore, sortAndNumber, verdictHint } from './merge';
import { computeMetric } from './metric';
import { renderHtml } from './report/html';
import { makePlan, type PlanTask } from './agent/planner';
import { runHunter } from './agent/hunter';
import { verifyFindings } from './agent/verifier';
import { orchestratorName } from './llm/orchestrator';
import { Workspace, type Mount } from './workspace';
import type { Finding, HunterTrace, ScanResult, StageInfo, Submission, Usage } from './types';

export interface ScanEvent {
  stage: 'inventory' | 'rules' | 'plan' | 'hunt' | 'verify' | 'report';
  kind: 'start' | 'done' | 'step';
  title: string;
  note?: string;
  progress: number;
  task?: PlanTask;
}

export interface ScanOptions {
  scanId: string;
  mounts: Mount[];
  submission: Submission;
  outDir: string;
  truthPath?: string;
  noLlm?: boolean;
  onEvent?: (e: ScanEvent) => void;
}

export interface ScanOutput {
  result: ScanResult;
  jsonPath: string;
  htmlPath: string;
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function runScan(o: ScanOptions): Promise<ScanOutput> {
  const emit = o.onEvent || (() => {});
  const startedAt = new Date();
  const usage: Usage = { deepseek_input: 0, deepseek_output: 0, claude_input: 0, claude_output: 0, llm_calls: 0 };
  const pipeline: StageInfo[] = [];
  const llm = !o.noLlm && config.hasDeepseek();
  const orchestrator = llm ? orchestratorName() : 'none';
  const verifierName = orchestrator === 'claude' ? 'claude' : 'deepseek-review';

  const stage = async <T>(
    name: ScanEvent['stage'],
    title: string,
    progress: number,
    fn: () => Promise<{ value: T; note: string }>
  ): Promise<T> => {
    emit({ stage: name, kind: 'start', title, progress });
    const t0 = Date.now();
    const { value, note } = await fn();
    const ms = Date.now() - t0;
    pipeline.push({ name, title, ms, note });
    emit({ stage: name, kind: 'done', title, note, progress });
    return value;
  };

  // 1. Инвентаризация
  const { ws, inv, brief } = await stage('inventory', 'Инвентаризация пакета', 0.05, async () => {
    const ws = new Workspace(o.mounts);
    const inv = buildInventory(ws, o.submission);
    const brief = inventoryBrief(inv, o.submission);
    return {
      value: { ws, inv, brief },
      note: `файлов: ${inv.files}, страниц: ${inv.pages}, эндпоинтов: ${inv.server_endpoints}, доменов вне заявки: ${inv.undeclared_domains.length}`
    };
  });
  const versionHash = ws.hash();

  // 2. Правила
  const ruleFindings = await stage('rules', 'Правила площадки', 0.1, async () => {
    const list = runRules(ws, inv);
    return { value: list, note: `срабатываний: ${list.length}` };
  });

  let agentFindings: Finding[] = [];
  const hunters: HunterTrace[] = [];

  if (llm) {
    // 3. План
    const plan = await stage('plan', `План проверки (${orchestrator === 'claude' ? 'Claude' : 'DeepSeek'})`, 0.15, async () => {
      const p = await makePlan(ws, brief, ruleFindings, usage);
      return {
        value: p.tasks,
        note: `задач: ${p.tasks.length}${p.fallback ? ` (план по умолчанию: ${p.error})` : ''}`
      };
    });
    for (const t of plan) emit({ stage: 'plan', kind: 'step', title: 'задача', note: `${t.id} ${t.title} · ${t.checklist} · ${t.files.length} файлов`, progress: 0.15, task: t });

    // 4. Охота
    agentFindings = await stage('hunt', `Охота (DeepSeek ×${Math.min(config.huntersParallel(), plan.length)})`, 0.2, async () => {
      let finished = 0;
      const results = await pool(plan, config.huntersParallel(), async (task) => {
        const r = await runHunter(task, ws, brief, ruleFindings, usage, (note) =>
          emit({ stage: 'hunt', kind: 'step', title: task.id, note, progress: 0.2 + (0.55 * finished) / plan.length, task })
        );
        finished++;
        emit({
          stage: 'hunt',
          kind: 'step',
          title: task.id,
          note: `готово: находок ${r.trace.reported}, отклонено сверкой ${r.trace.evidence_rejected}${r.trace.error ? ', ошибка: ' + r.trace.error : ''}`,
          progress: 0.2 + (0.55 * finished) / plan.length,
          task
        });
        return r;
      });
      for (const r of results) hunters.push(r.trace);
      const all = results.flatMap((r) => r.findings);
      const rejected = hunters.reduce((n, h) => n + h.evidence_rejected, 0);
      return { value: all, note: `кандидатов: ${all.length}, отклонено сверкой цитат: ${rejected}` };
    });
  }

  // 5. Слияние и проверка
  const { merged, mergedCount } = mergeFindings([...ruleFindings, ...agentFindings]);
  if (llm) {
    await stage('verify', `Проверка находок (${verifierName === 'claude' ? 'Claude' : 'DeepSeek'})`, 0.8, async () => {
      await verifyFindings(ws, merged, usage, verifierName, (done, total) =>
        emit({ stage: 'verify', kind: 'step', title: 'проверка', note: `${done}/${total}`, progress: 0.8 + (0.15 * done) / total })
      );
      const c = merged.filter((f) => f.verdict === 'confirmed').length;
      const r = merged.filter((f) => f.verdict === 'rejected').length;
      const u = merged.length - c - r;
      return { value: null, note: `подтверждено ${c}, отклонено ${r}, под вопросом ${u}` };
    });
  }

  // 6. Отчёт
  const output = await stage('report', 'Отчёт', 0.97, async () => {
    const findings = sortAndNumber(merged);
    const result: ScanResult = {
      scan_id: o.scanId,
      status: 'done',
      app_id: o.submission.app_id,
      version: o.submission.version,
      version_hash: versionHash,
      engine: {
        orchestrator,
        workers: llm ? 'deepseek' : 'none',
        rules_version: RULES_VERSION,
        mode: llm ? 'full' : 'rules-only'
      },
      started_at: startedAt.toISOString(),
      finished_at: new Date().toISOString(),
      risk_score: riskScore(findings),
      verdict_hint: verdictHint(findings),
      inventory: inv,
      findings,
      submission: o.submission,
      pipeline,
      hunters,
      stats: {
        rule_hits: ruleFindings.length,
        agent_candidates: agentFindings.length,
        evidence_rejected: hunters.reduce((n, h) => n + h.evidence_rejected, 0),
        merged: mergedCount,
        verifier_confirmed: findings.filter((f) => f.verdict === 'confirmed').length,
        verifier_rejected: findings.filter((f) => f.verdict === 'rejected').length,
        verifier_uncertain: findings.filter((f) => f.verdict === 'uncertain' || (llm && f.verdict === 'unverified')).length
      },
      usage
    };
    if (o.truthPath) result.metric = computeMetric(o.truthPath, ws, findings);

    const dir = join(o.outDir, o.scanId);
    mkdirSync(dir, { recursive: true });
    const jsonPath = join(dir, 'result.json');
    const htmlPath = join(dir, 'report.html');
    // время отчёта — в самом конце
    pipeline.push({ name: 'report', title: 'Отчёт', ms: 0, note: 'result.json и report.html' });
    writeFileSync(jsonPath, JSON.stringify(result, null, 2), 'utf8');
    writeFileSync(htmlPath, renderHtml(result, ws), 'utf8');
    pipeline.pop();
    return { value: { result, jsonPath, htmlPath }, note: `находок: ${findings.length}, риск ${result.risk_score}/100` };
  });

  return output;
}

export function newScanId(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `S-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
