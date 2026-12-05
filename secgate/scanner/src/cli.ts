// Запуск проверки из терминала.
//   npm run demo          — тестовый стенд целиком (правила + агенты)
//   npm run demo:rules    — только правила, без LLM
//   npm run scan -- --target <папка> [--submission заявка.json] [--truth ground-truth.json] [--no-llm]
import { config, SCANNER_ROOT } from './env';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { newScanId, runScan, type ScanEvent } from './pipeline';
import { orchestratorName } from './llm/orchestrator';
import { mountsFromTarget, type Mount } from './workspace';
import type { Submission } from './types';

const C = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  b: (s: string) => `\x1b[1m${s}\x1b[0m`,
  g: (s: string) => `\x1b[32m${s}\x1b[0m`,
  y: (s: string) => `\x1b[33m${s}\x1b[0m`,
  r: (s: string) => `\x1b[31m${s}\x1b[0m`,
  c: (s: string) => `\x1b[36m${s}\x1b[0m`,
  m: (s: string) => `\x1b[35m${s}\x1b[0m`
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes('--' + name);

const target = arg('target');
const clientDir = arg('client');
const serverDir = arg('server');
if (!target && !clientDir) {
  console.error('Укажите --target <папка> или --client <папка> [--server <папка>]');
  process.exit(2);
}

let mounts: Mount[];
if (target) mounts = mountsFromTarget(resolve(target));
else {
  mounts = [{ prefix: 'client', dir: resolve(clientDir!) }];
  if (serverDir) mounts.push({ prefix: 'server', dir: resolve(serverDir) });
}

const submissionPath = arg('submission');
const parsed: Partial<Submission> = submissionPath ? JSON.parse(readFileSync(resolve(submissionPath), 'utf8')) : {};
const submission: Submission = {
  ...parsed,
  app_id: parsed.app_id || 'unknown',
  version: parsed.version || '0.0.0',
  declared_domains: parsed.declared_domains || []
};

const truthPath = arg('truth') ? resolve(arg('truth')!) : undefined;
if (truthPath && !existsSync(truthPath)) {
  console.error('Нет файла ground truth: ' + truthPath);
  process.exit(2);
}

const noLlm = flag('no-llm');
const outDir = resolve(arg('out') || join(SCANNER_ROOT, '..', 'runs'));
const scanId = newScanId();

const SEV_COLOR: Record<string, (s: string) => string> = { critical: C.r, high: C.y, medium: C.c, low: C.dim, info: C.dim };

console.log('');
console.log(C.b('  BCC SecGate · проверка мини-аппа перед допуском на площадку'));
console.log(
  C.dim(
    `  ${submission.application_id ? 'Заявка ' + submission.application_id + ' · ' : ''}${submission.app_id} ${submission.version}${
      submission.partner ? ' · ' + submission.partner : ''
    }`
  )
);
const llmOn = !noLlm && config.hasDeepseek();
if (llmOn) {
  const orch = orchestratorName();
  console.log(
    C.dim(
      `  Оркестратор: ${orch === 'claude' ? 'Claude (' + config.claudeModel() + ')' : 'DeepSeek — нет ключа Claude'} · Рабочие агенты: DeepSeek (${config.deepseekModel()})`
    )
  );
} else {
  console.log(C.y(`  Только правила: ${noLlm ? 'флаг --no-llm' : 'нет DEEPSEEK_API_KEY в scanner/.env'}`));
}
console.log(C.dim(`  Проверка ${scanId}`));
console.log('');

const order: ScanEvent['stage'][] = ['inventory', 'rules', 'plan', 'hunt', 'verify', 'report'];
const t0 = new Map<string, number>();

const result = await runScan({
  scanId,
  mounts,
  submission,
  outDir,
  truthPath,
  noLlm,
  onEvent: (e) => {
    const n = order.indexOf(e.stage) + 1;
    if (e.kind === 'start') {
      t0.set(e.stage, Date.now());
      return;
    }
    if (e.kind === 'done') {
      const ms = Date.now() - (t0.get(e.stage) || Date.now());
      const time = ms < 1000 ? `${ms} мс` : `${(ms / 1000).toFixed(1)} с`;
      console.log(`  ${C.g('✓')} ${C.b(`[${n}/6] ${e.title}`)}  ${e.note || ''}  ${C.dim(time)}`);
      return;
    }
    if (e.stage === 'plan') console.log(C.dim(`        ${e.note}`));
    else if (e.stage === 'hunt') console.log(C.dim(`        ${C.m(e.title)} › ${e.note}`));
  }
});

const r = result.result;
const live = r.findings.filter((f) => f.verdict !== 'rejected');
const count = (s: string) => live.filter((f) => f.severity === s).length;

console.log('');
console.log(C.b('  Находки'));
for (const f of r.findings) {
  const sev = SEV_COLOR[f.severity](f.severity.padEnd(8));
  const who = f.confirmed_by.join('+');
  const att = f.needs_attention ? C.y(' ⚑') : '';
  const rej = f.verdict === 'rejected' ? C.dim(' (отклонено проверяющим)') : '';
  console.log(`  ${C.dim(f.id)} ${sev} ${f.title}${att}${rej}`);
  console.log(C.dim(`           ${f.file}:${f.line} · ${who}`));
}

console.log('');
const riskColor = r.risk_score >= 60 ? C.r : r.risk_score >= 25 ? C.y : C.g;
console.log(
  `  ${C.b('Риск')} ${riskColor(C.b(String(r.risk_score)))}/100 · ${
    r.verdict_hint === 'rework' ? C.r('рекомендация: на доработку') : C.g('рекомендация: одобрить')
  }`
);
console.log(
  `  critical ${C.r(String(count('critical')))} · high ${C.y(String(count('high')))} · medium ${C.c(String(count('medium')))} · low ${count('low')}`
);
if (r.engine.mode === 'full') {
  console.log(
    C.dim(
      `  Агенты: кандидатов ${r.stats.agent_candidates}, отброшено сверкой цитат ${r.stats.evidence_rejected}; проверяющий: подтвердил ${r.stats.verifier_confirmed}, отклонил ${r.stats.verifier_rejected}`
    )
  );
  const tokens = r.usage.deepseek_input + r.usage.deepseek_output + r.usage.claude_input + r.usage.claude_output;
  console.log(C.dim(`  LLM: ${r.usage.llm_calls} вызовов, ${tokens.toLocaleString('ru-RU')} токенов`));
}
if (r.metric) {
  console.log('');
  console.log(
    `  ${C.b('Метрика стенда:')} найдено ${C.b(String(r.metric.found))} из ${r.metric.planted} заложенных (${r.metric.recall}%), сверх списка: ${r.metric.extra}`
  );
  const missed = r.metric.rows.filter((m) => !m.found);
  for (const m of missed) console.log(C.r(`    ✗ ${m.id} ${m.title} (${m.expected})`));
}
console.log('');
console.log(`  Отчёт:  ${C.c(pathToFileURL(result.htmlPath).href)}`);
console.log(C.dim(`  JSON:   ${result.jsonPath}`));
console.log('');
