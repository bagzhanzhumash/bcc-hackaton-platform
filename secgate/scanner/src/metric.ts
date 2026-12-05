// Метрика на тестовом стенде: сколько заложенных уязвимостей нашёл движок.
// ground truth лежит вне пакета мини-аппа — агенты его не видят.
// Каждая находка засчитывается ровно одной заложенной уязвимости — ближайшей по коду,
// чтобы одна находка не «закрывала» две соседние проблемы.
import { readFileSync } from 'node:fs';
import type { Finding, Metric, MetricRow, Severity } from './types';
import type { Workspace } from './workspace';
import { counts } from './merge';

interface TruthItem {
  id: string;
  title: string;
  severity: Severity;
  expected: string;
  locations: { file: string; snippet: string }[];
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const MAX_DIST = 3;

export function computeMetric(truthPath: string, ws: Workspace, findings: Finding[]): Metric {
  const truth = JSON.parse(readFileSync(truthPath, 'utf8')) as { items: TruthItem[] };
  const live = findings.filter(counts);

  const locs = truth.items.map((item) =>
    item.locations
      .map((l) => {
        if (!ws.has(l.file)) return null;
        const idx = ws.lines(l.file).findIndex((x) => norm(x).includes(norm(l.snippet)));
        return idx >= 0 ? { file: l.file, line: idx + 1 } : null;
      })
      .filter((x): x is { file: string; line: number } => x !== null)
  );

  // находка → ближайшая заложенная уязвимость (по основному месту, затем по связанным)
  const assigned = new Map<string, number>();
  for (const f of live) {
    let best = -1;
    let bestDist = Infinity;
    const places = [{ file: f.file, line: f.line, penalty: 0 }, ...f.related.map((r) => ({ ...r, penalty: 0.5 }))];
    locs.forEach((list, gi) => {
      for (const l of list) {
        for (const p of places) {
          if (p.file !== l.file) continue;
          const d = Math.abs(p.line - l.line) + p.penalty;
          if (d <= MAX_DIST && d < bestDist) {
            bestDist = d;
            best = gi;
          }
        }
      }
    });
    if (best >= 0) assigned.set(f.id, best);
  }

  const rows: MetricRow[] = truth.items.map((item, gi) => {
    const matched = live.filter((f) => assigned.get(f.id) === gi);
    const by = new Set<string>();
    for (const f of matched) for (const who of f.confirmed_by) by.add(who);
    return {
      id: item.id,
      title: item.title,
      severity: item.severity,
      expected: item.expected,
      found: matched.length > 0,
      by: [...by],
      finding_ids: matched.map((f) => f.id)
    };
  });

  const found = rows.filter((r) => r.found).length;
  return {
    planted: rows.length,
    found,
    recall: rows.length ? Math.round((found / rows.length) * 100) : 0,
    extra: live.filter((f) => !assigned.has(f.id)).length,
    rows
  };
}
