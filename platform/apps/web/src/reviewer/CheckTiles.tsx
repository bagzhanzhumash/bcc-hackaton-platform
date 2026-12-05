import { SEVERITY_LABEL, type CheckResult, type CheckRun, type Finding, type ServiceKind, type Severity } from '@preflight/shared';
import { worstSeverity } from './helpers';
import './tiles.css';

/** Состояние одной клетки: пройдена, провалена с серьёзностью находки, пропущена, ещё идёт. */
export type TileState = 'passed' | Severity | 'skipped' | 'pending';

export function tileState(check: CheckResult, findingsById: Map<string, Finding>): TileState {
  if (check.status === 'passed') return 'passed';
  if (check.status === 'skipped') return 'skipped';
  if (check.status === 'failed') return (check.findingId && findingsById.get(check.findingId)?.severity) || 'medium';
  return 'pending';
}

const TILE_LABEL: Record<TileState, string> = {
  passed: 'пройдена',
  skipped: 'пропущена',
  pending: 'выполняется',
  critical: `провалена, ${SEVERITY_LABEL.critical.toLowerCase()}`,
  high: `провалена, ${SEVERITY_LABEL.high.toLowerCase()}`,
  medium: `провалена, ${SEVERITY_LABEL.medium.toLowerCase()}`,
  low: `провалена, ${SEVERITY_LABEL.low.toLowerCase()}`,
};

export interface TileRow {
  category: string;
  checks: { id: string; title: string; state: TileState }[];
  passed: number;
  /** Проверок без пропущенных. */
  counted: number;
  worst?: Severity;
}

/** Проверки сервиса, сгруппированные по категориям: сначала категории с худшими находками. */
export function tileRows(run: CheckRun, service: ServiceKind): TileRow[] {
  const byId = new Map(run.findings.map((f) => [f.id, f]));
  const checks = run.checks.filter((c) => c.service === service);
  const cats = Array.from(new Set(checks.map((c) => c.category)));
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, none: 4 };
  return cats
    .map((category) => {
      const list = checks.filter((c) => c.category === category);
      const fs = list.map((c) => (c.findingId ? byId.get(c.findingId) : undefined)).filter(Boolean) as Finding[];
      return {
        category,
        checks: list.map((c) => ({ id: c.id, title: c.title, state: tileState(c, byId) })),
        passed: list.filter((c) => c.status === 'passed').length,
        counted: list.filter((c) => c.status !== 'skipped').length,
        worst: worstSeverity(fs),
      };
    })
    .sort((a, b) => rank[a.worst ?? 'none'] - rank[b.worst ?? 'none']);
}

/** Полоса клеток: каждая клетка — одна проверка. Цвет клетки — результат, у проваленных — серьёзность находки. */
export function TileStrip({ checks, size = 'sm' }: { checks: TileRow['checks']; size?: 'xs' | 'sm' | 'lg' }) {
  return (
    <span className={`ct-strip ct-strip--${size}`} role="list">
      {checks.map((c) => (
        <span
          key={c.id}
          role="listitem"
          className={`ct-tile ct-tile--${c.state}`}
          title={`${c.title}: ${TILE_LABEL[c.state]}`}
          aria-label={`${c.title}: ${TILE_LABEL[c.state]}`}
        />
      ))}
    </span>
  );
}

/** Легенда цветов клеток. */
export function TileLegend({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const items: { s: TileState; label: string }[] = [
    { s: 'passed', label: 'Пройдена' },
    { s: 'critical', label: 'Критичная' },
    { s: 'high', label: 'Высокая' },
    { s: 'medium', label: 'Средняя' },
    { s: 'low', label: 'Низкая' },
    { s: 'skipped', label: 'Пропущена' },
  ];
  return (
    <ul className={`ct-legend ct-legend--${size}`}>
      {items.map((i) => (
        <li key={i.s}><span className={`ct-tile ct-tile--${i.s}`} aria-hidden />{i.label}</li>
      ))}
    </ul>
  );
}
