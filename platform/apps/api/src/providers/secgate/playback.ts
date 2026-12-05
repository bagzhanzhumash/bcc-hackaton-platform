/**
 * «Проигрывание» ответа SecGate по времени: правила раскрываются по очереди за отведённое время
 * (PREFLIGHT_RUN_SECONDS), находка появляется, когда завершается её проверка — как у preflightQa/playback.ts.
 * elapsedMs = Infinity — завершённый прогон (для сида и для живого ответа SecGate).
 */
import type { CheckResult, Finding, ServiceProgress } from '@preflight/shared';
import { SEVERITY_LABEL } from '@preflight/shared';
import { iso } from '../../lib/util.js';
import type { ProviderStatus, TimelineEntry } from '../types.js';
import type { SecgateImport } from './mapping.js';

export interface SecgatePlayback {
  imp: SecgateImport;
  slots: { start: number; end: number }[];
  totalMs: number;
  /** Подпись источника в ленте: «запись S-… (coffee-go 1.0.3)» или «живая проверка S-…». */
  sourceLabel: string;
}

/** Разложить проверки последовательно на [0, durationMs * 0.96] пропорционально весам. */
export function layoutPlayback(imp: SecgateImport, durationMs: number, sourceLabel: string): SecgatePlayback {
  const total = imp.steps.reduce((s, x) => s + x.weight, 0) || 1;
  const k = (durationMs * 0.96) / total;
  let t = 0;
  const slots = imp.steps.map((s) => {
    const start = t;
    t += s.weight * k;
    return { start: Math.round(start), end: Math.round(t) };
  });
  return { imp, slots, totalMs: slots.at(-1)?.end ?? 0, sourceLabel };
}

export function simulatePlayback(pb: SecgatePlayback, elapsedMs: number, startedAtMs: number): ProviderStatus {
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
    service: 'security',
    level: 'info',
    message: `Сервис ИБ (SecGate): ${pb.sourceLabel}; проверок — ${imp.steps.length}`,
  });
  if (imp.inventoryNote) timeline.push({ at: at(0), service: 'security', level: 'info', message: imp.inventoryNote });

  imp.steps.forEach((step, i) => {
    const slot = pb.slots[i];
    const final = step.check;
    const base: CheckResult = { id: final.id, service: 'security', category: final.category, title: final.title, status: 'pending' };
    if (elapsedMs < slot.start) {
      checks.push(base);
      return;
    }
    if (elapsedMs < slot.end) {
      checks.push({ ...base, status: 'running' });
      currentActivity = step.activity;
      return;
    }
    completed++;
    checks.push({ ...final, durationMs: Math.max(1, slot.end - slot.start) });
    if (final.status === 'passed') passed++;
    if (final.status === 'failed') {
      failed++;
      const f = final.findingId ? imp.findings.get(final.findingId) : undefined;
      if (f) {
        findings.push(f);
        timeline.push({
          at: at(slot.end),
          service: 'security',
          level: f.severity === 'critical' ? 'error' : 'warn',
          message: `Находка (${SEVERITY_LABEL[f.severity]}): ${f.title}`,
        });
      }
    }
  });

  const done = elapsedMs >= pb.totalMs;
  if (done) {
    const end = at(pb.totalMs);
    if (imp.summary) timeline.push({ at: end, service: 'security', level: 'info', message: imp.summary });
    timeline.push({
      at: end,
      service: 'security',
      level: findings.length ? 'warn' : 'info',
      message: `Сервис ИБ завершил проверку: пройдено ${passed} из ${imp.steps.length}, находок — ${findings.length}`,
    });
  }
  timeline.sort((x, y) => x.at.localeCompare(y.at));

  const progress: ServiceProgress = {
    service: 'security',
    state: done ? 'done' : 'running',
    total: imp.steps.length,
    completed,
    passed,
    failed,
    currentActivity: done ? undefined : currentActivity ?? 'SecGate: инвентаризация пакета',
  };
  return { progress, checks, findings, timeline, done };
}
