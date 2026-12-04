/**
 * «Проигрывание» импортированного прогона QA по времени: проверки и находки раскрываются постепенно
 * за отведённое время (PREFLIGHT_RUN_SECONDS), чтобы живой экран работал так же, как с моком.
 * elapsedMs = Infinity — завершённый прогон (для сида).
 */
import type { CheckResult, Finding, ServiceProgress } from '@preflight/shared';
import { SEVERITY_LABEL } from '@preflight/shared';
import { iso, PLATFORM_LABEL } from '../../lib/util.js';
import type { ProviderStatus, TimelineEntry } from '../types.js';
import type { QaImport } from './mapping.js';

interface Slot {
  start: number;
  end: number;
}

export interface QaPlayback {
  imp: QaImport;
  slots: Slot[];
  totalMs: number;
}

/** Разложить проверки последовательно на [0, durationMs * 0.96] пропорционально реальной длительности. */
export function layoutPlayback(imp: QaImport, durationMs: number): QaPlayback {
  const total = imp.realTotalMs || 1;
  const k = (durationMs * 0.96) / total;
  let t = 0;
  const slots = imp.steps.map((s) => {
    const start = t;
    t += s.weightMs * k;
    return { start: Math.round(start), end: Math.round(t) };
  });
  return { imp, slots, totalMs: slots.at(-1)?.end ?? 0 };
}

export function simulatePlayback(pb: QaPlayback, elapsedMs: number, startedAtMs: number): ProviderStatus {
  const { imp } = pb;
  const at = (offset: number) => iso(startedAtMs + offset);
  const timeline: TimelineEntry[] = [];
  const checks: CheckResult[] = [];
  const findings: Finding[] = [];
  let passed = 0;
  let failed = 0;
  let completed = 0;
  let currentActivity: string | undefined;

  timeline.push({
    at: at(0),
    service: 'qa',
    level: 'info',
    message: `Сервис QA (QA Preflight): импорт прогона ${imp.qaRunId} — ${imp.target}; проверок — ${imp.steps.length}`,
  });

  imp.steps.forEach((step, i) => {
    const slot = pb.slots[i];
    const final = step.check;
    const base: CheckResult = { id: final.id, service: 'qa', category: final.category, title: final.title, status: 'pending', platform: final.platform };
    if (elapsedMs < slot.start) {
      checks.push(base);
      return;
    }
    if (final.status !== 'skipped') timeline.push({ at: at(slot.start), service: 'qa', level: 'info', message: step.activity });
    if (elapsedMs < slot.end) {
      checks.push({ ...base, status: 'running' });
      currentActivity = step.activity;
      return;
    }
    completed++;
    checks.push(final);
    if (final.status === 'passed') passed++;
    if (final.status === 'failed') {
      failed++;
      const f = final.findingId ? imp.findings.get(final.findingId) : undefined;
      if (f && !findings.includes(f)) {
        findings.push(f);
        timeline.push({
          at: at(slot.end),
          service: 'qa',
          level: f.severity === 'critical' ? 'error' : 'warn',
          message: `Находка (${SEVERITY_LABEL[f.severity]}): ${f.title}${final.platform ? ` — ${PLATFORM_LABEL[final.platform]}` : ''}`,
        });
      } else if (!f) {
        timeline.push({ at: at(slot.end), service: 'qa', level: 'warn', message: `Проверка провалена без бага в отчёте QA: ${final.title}` });
      }
    }
  });

  const done = elapsedMs >= pb.totalMs;
  if (done) {
    const end = at(pb.totalMs);
    findings.push(...imp.observations);
    if (imp.observations.length) {
      timeline.push({ at: end, service: 'qa', level: 'info', message: `Наблюдения QA (низкая серьёзность): ${imp.observations.length}` });
    }
    for (const text of imp.notCovered) timeline.push({ at: end, service: 'qa', level: 'warn', message: `Не покрыто QA: ${text}` });
    if (imp.verdictText) timeline.push({ at: end, service: 'qa', level: 'info', message: `Вывод QA-сервиса: ${imp.verdictText}` });
    timeline.push({
      at: end,
      service: 'qa',
      level: findings.length ? 'warn' : 'info',
      message: `Сервис QA завершил проверку: пройдено ${passed} из ${imp.steps.length}, находок — ${findings.length}`,
    });
  }
  timeline.sort((x, y) => x.at.localeCompare(y.at));

  const progress: ServiceProgress = {
    service: 'qa',
    state: done ? 'done' : 'running',
    total: imp.steps.length,
    completed,
    passed,
    failed,
    currentActivity: done ? undefined : currentActivity ?? `Загрузка прогона QA ${imp.qaRunId}`,
  };
  return { progress, checks, findings, timeline, done };
}
