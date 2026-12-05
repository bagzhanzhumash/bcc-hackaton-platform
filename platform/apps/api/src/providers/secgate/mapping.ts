/**
 * Маппинг ответа SecGate (ScanResult) → контракт packages/shared. Решение — issue #18, см. apps/api/README.md.
 *
 *  правило без находок         → CheckResult { id: rule_id, status 'passed' }
 *  каждая находка правила      → CheckResult { id: rule_id (или rule_id-N при нескольких), status 'failed', findingId }
 *  категория проверки          → русское название category правила (SECGATE_CATEGORY)
 *  finding.title/impact/fix    → Finding.title / impact / recommendation
 *  file/line/evidence          → codeLocation + одно доказательство kind 'code' (секреты маскируются для партнёра
 *                                в services/submissions.ts)
 *  rule_id                     → guidelineRef «SecGate MA-SEC-001»
 *  confidence/source/verdict   → internalNote (только для банка)
 *  severity                    → 1:1, info → low; платформы — iOS и Android (код мини-аппа общий)
 */
import type { CheckResult, Finding, Platform, Severity } from '@preflight/shared';
import { SECGATE_CATEGORY, SECGATE_RULES, type SgFinding, type SgRule, type SgScanResult } from './source.js';

const PLATFORMS: Platform[] = ['ios', 'android'];

export function mapSeverity(s: string): Severity {
  return s === 'critical' || s === 'high' || s === 'medium' ? s : 'low';
}

export interface SecgateStep {
  check: CheckResult;
  /** Вес шага при проигрывании (в SecGate правила работают миллисекунды — веса условные). */
  weight: number;
  activity: string;
}

/** Готовый к проигрыванию импорт ответа SecGate. */
export interface SecgateImport {
  scanId: string;
  /** «coffee-go 1.0.3» — что реально сканировал SecGate. */
  scanned: string;
  steps: SecgateStep[];
  findings: Map<string, Finding>;
  /** Итог SecGate (риск и рекомендация) — только если показаны все находки записи. */
  summary?: string;
  /** Инвентаризация пакета — только если показан весь скан (у подмножества она описывает чужое приложение). */
  inventoryNote?: string;
}

export interface ImportOptions {
  /** Показать только эти находки записи (по id находки SecGate, «F-005»). */
  pick?: string[];
  /** Заметка для банка: запись переиспользована для другой заявки. */
  reuseNote?: string;
}

const sideLabel = (side: string) => (side === 'server' ? 'серверный код партнёра' : 'код мини-приложения');

function partnerDescription(f: SgFinding): string {
  return `${f.title}. Где: ${f.file}:${f.line} (${sideLabel(f.side)}).`;
}

function internalNote(f: SgFinding, scan: SgScanResult, reuseNote?: string): string {
  const parts = [
    `SecGate ${scan.scan_id} (${scan.app_id} ${scan.version}, режим ${scan.engine?.mode ?? 'н/д'}): правило ${f.rule_id}, находка ${f.id}.`,
    `Уверенность ${Math.round((f.confidence ?? 0) * 100)}%, источник ${f.source}${f.confirmed_by?.length ? ` (подтвердили: ${f.confirmed_by.join(', ')})` : ''}, вердикт верификатора: ${f.verdict}.`,
  ];
  if (f.severity === 'info') parts.push('Серьёзность у SecGate: info → low.');
  if (f.verifier_note) parts.push(`Заметка верификатора: ${f.verifier_note}`);
  if (f.needs_attention) parts.push('SecGate просит ручной разбор.');
  if (reuseNote) parts.push(reuseNote);
  return parts.join(' ');
}

/**
 * Построить импорт. findingPrefix — id прогона Preflight, чтобы находки разных прогонов не совпадали:
 * «RUN-1001-7-MA-SEC-001», «RUN-1008-1-MA-NET-002-3».
 */
export function buildSecgateImport(scan: SgScanResult, findingPrefix: string, opts: ImportOptions = {}): SecgateImport {
  const shown = opts.pick ? scan.findings.filter((f) => opts.pick!.includes(f.id)) : scan.findings;
  // Правила площадки + правила, которых нет в списке (агентские находки полного режима и т. п.)
  const rules: SgRule[] = [...SECGATE_RULES];
  for (const f of shown) {
    if (!rules.some((r) => r.id === f.rule_id)) rules.push({ id: f.rule_id, title: f.title, severity: f.severity, category: f.category });
  }

  const findings = new Map<string, Finding>();
  const steps: SecgateStep[] = [];
  for (const rule of rules) {
    const category = SECGATE_CATEGORY[rule.category] ?? 'Прочее';
    const hits = shown.filter((f) => f.rule_id === rule.id);
    if (!hits.length) {
      steps.push({
        check: { id: rule.id, service: 'security', category, title: rule.title, status: 'passed' },
        weight: 1,
        activity: `Правило ${rule.id}: ${rule.title}`,
      });
      continue;
    }
    hits.forEach((f, i) => {
      const checkId = hits.length > 1 ? `${rule.id}-${i + 1}` : rule.id;
      const id = `${findingPrefix}-${checkId}`;
      findings.set(id, {
        id,
        checkId,
        service: 'security',
        severity: mapSeverity(f.severity),
        title: f.title,
        description: partnerDescription(f),
        impact: f.impact,
        platforms: [...PLATFORMS],
        evidence: [{ kind: 'code', caption: `Фрагмент кода: ${f.file}, строка ${f.line}`, content: f.evidence }],
        reproSteps: [`Откройте ${f.file} и перейдите к строке ${f.line}.`, 'Сверьте фрагмент кода из доказательства с рекомендацией и исправьте.'],
        codeLocation: { file: f.file, line: f.line, snippet: f.evidence },
        recommendation: f.fix,
        guidelineRef: `SecGate ${f.rule_id}`,
        internalNote: internalNote(f, scan, opts.reuseNote),
      });
      steps.push({
        check: { id: checkId, service: 'security', category, title: rule.title, status: 'failed', findingId: id },
        weight: 1.5,
        activity: `Правило ${rule.id}: ${rule.title} — ${f.file}`,
      });
    });
  }

  const inv = scan.inventory;
  return {
    scanId: scan.scan_id,
    scanned: `${scan.app_id} ${scan.version}`,
    steps,
    findings,
    summary: opts.pick ? undefined : `Итог SecGate: риск ${scan.risk_score}/100, рекомендация — ${scan.verdict_hint === 'approve' ? 'одобрить' : 'доработать'}`,
    inventoryNote: opts.pick ? undefined : `Инвентаризация пакета: файлов ${inv?.files ?? 0}, строк ${inv?.lines ?? 0}, доменов вне заявки ${inv?.undeclared_domains?.length ?? 0}`,
  };
}
