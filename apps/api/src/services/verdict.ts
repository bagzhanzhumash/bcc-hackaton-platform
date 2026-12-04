/**
 * Правила вердикта прогона (docs/research/checks-catalog.md §4):
 *  - есть critical → blocked;
 *  - иначе есть high или medium → ready_with_warnings;
 *  - только low или ничего → ready;
 *  - пропущенная проверка с серьёзностью critical (не из-за незаявленного разрешения)
 *    или сервис в состоянии error → не выше ready_with_warnings.
 */
import type { CheckResult, CheckRun, Finding, RunVerdict, ServiceProgress, Severity } from '@preflight/shared';
import { findCatalogCheckByResultId } from '../catalog/checks.js';

export function computeCounts(checks: CheckResult[], findings: Finding[]): NonNullable<CheckRun['counts']> {
  const counts: NonNullable<CheckRun['counts']> = {
    critical: 0, high: 0, medium: 0, low: 0,
    passed: checks.filter((c) => c.status === 'passed').length,
    total: checks.length,
  };
  for (const f of findings) counts[f.severity as Severity]++;
  return counts;
}

/** Пропущенные критичные проверки, которые нельзя игнорировать (сломался сканер/вход клиента B и т.п.). */
export function suspiciousSkips(checks: CheckResult[], permissions: string[]): CheckResult[] {
  return checks.filter((c) => {
    if (c.status !== 'skipped') return false;
    const cat = findCatalogCheckByResultId(c.id);
    if (!cat || cat.defaultSeverity !== 'critical') return false;
    // Пропуск из-за незаявленного разрешения на вердикт не влияет.
    return !(cat.requiresPermission && !permissions.includes(cat.requiresPermission));
  });
}

export function computeVerdict(findings: Finding[], checks: CheckResult[], progress: ServiceProgress[], permissions: string[]): RunVerdict {
  if (findings.some((f) => f.severity === 'critical')) return 'blocked';
  if (findings.some((f) => f.severity === 'high' || f.severity === 'medium')) return 'ready_with_warnings';
  if (progress.some((p) => p.state === 'error')) return 'ready_with_warnings';
  if (suspiciousSkips(checks, permissions).length) return 'ready_with_warnings';
  return 'ready';
}

const ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const SERVICE_ORDER = { security: 0, qa: 1 } as const;
/** Сортировка находок: по серьёзности, затем сначала ИБ, затем QA. */
export const bySeverity = (a: Finding, b: Finding) =>
  ORDER[a.severity] - ORDER[b.severity] || SERVICE_ORDER[a.service] - SERVICE_ORDER[b.service] || a.checkId.localeCompare(b.checkId);
