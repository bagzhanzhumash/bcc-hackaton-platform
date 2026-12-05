// Дедуп, риск-скор и подсказка вердикта — чистый код.
import { SEVERITIES, type Finding, type Severity } from './types';

const rank = (s: Severity) => SEVERITIES.indexOf(s);

function samePlace(a: Finding, b: Finding): boolean {
  if (a.file !== b.file) return false;
  const near = Math.abs(a.line - b.line) <= 3;
  if (!near) return false;
  if (a.rule_id === b.rule_id) return true;
  if (a.category === b.category) return true;
  // одна и та же строка кода — одна проблема, даже если правила назвали её по-разному
  return a.line === b.line;
}

/** Склеивает находки об одном месте. Тексты агента полезнее шаблонных текстов правил. */
export function mergeFindings(list: Finding[]): { merged: Finding[]; mergedCount: number } {
  const out: Finding[] = [];
  let mergedCount = 0;
  for (const f of list) {
    const twin = out.find((o) => samePlace(o, f));
    if (!twin) {
      out.push({ ...f, related: [...f.related], confirmed_by: [...f.confirmed_by] });
      continue;
    }
    mergedCount++;
    if (rank(f.severity) < rank(twin.severity)) twin.severity = f.severity;
    for (const who of f.confirmed_by) if (!twin.confirmed_by.includes(who)) twin.confirmed_by.push(who);
    for (const r of f.related) {
      if (!twin.related.some((x) => x.file === r.file && x.line === r.line)) twin.related.push(r);
    }
    if (f.source === 'agent' && twin.source === 'rules') {
      twin.title = f.title;
      twin.impact = f.impact;
      twin.fix = f.fix;
      twin.source = 'agent';
      twin.task_id = f.task_id;
      if (twin.rule_id.startsWith('LLM-') === false && f.rule_id.startsWith('LLM-')) {
        // оставляем id правила площадки — он стабилен между версиями
      }
    }
    twin.confidence = Math.max(twin.confidence, f.confidence);
  }
  return { merged: out, mergedCount };
}

export function sortAndNumber(list: Finding[]): Finding[] {
  const sorted = [...list].sort(
    (a, b) =>
      Number(a.needs_attention && a.verdict === 'rejected') - Number(b.needs_attention && b.verdict === 'rejected') ||
      rank(a.severity) - rank(b.severity) ||
      a.file.localeCompare(b.file) ||
      a.line - b.line
  );
  return sorted.map((f, i) => ({ ...f, id: `F-${String(i + 1).padStart(3, '0')}` }));
}

const WEIGHT: Record<Severity, number> = { critical: 40, high: 20, medium: 8, low: 2, info: 0 };

/** В риск идёт всё, что проверяющий не отклонил */
export function counts(f: Finding): boolean {
  return f.verdict !== 'rejected';
}

export function riskScore(list: Finding[]): number {
  return Math.min(100, list.filter(counts).reduce((s, f) => s + WEIGHT[f.severity], 0));
}

export function verdictHint(list: Finding[]): 'approve' | 'rework' {
  return list.some((f) => counts(f) && (f.severity === 'critical' || f.severity === 'high')) ? 'rework' : 'approve';
}
