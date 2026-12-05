import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { SEVERITY_ORDER, type Finding, type PartnerFinding, type Severity } from '@preflight/shared';
import { cn } from '../utils/cn';
import { countLabel } from '../utils/format';
import { EmptyState } from './EmptyState';
import { FindingCard, type FindingAudience } from './FindingCard';
import { SeverityBadge, SEVERITY_HINT } from './SeverityBadge';

export interface FindingsBySeverityProps<F extends Finding | PartnerFinding = Finding | PartnerFinding> {
  findings: F[];
  audience: FindingAudience;
  /** Действия в шапке каждой карточки. */
  renderActions?: (finding: F) => ReactNode;
  /** Слот под каждой карточкой. */
  renderFooter?: (finding: F) => ReactNode;
  /** Какие уровни раскрыты сразу (остальные — свёрнуты в строку-заголовок). По умолчанию critical и high. */
  expandedSeverities?: Severity[];
  /** Карточки сворачиваемые (раскрыты только критичные). Удобно для длинных списков. */
  collapsibleCards?: boolean;
  /** Не показывать доказательства в карточках. */
  hideEvidence?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

function GroupHead({ sev, count, open, onToggle }: { sev: Severity; count: number; open?: boolean; onToggle?: () => void }) {
  const inner = (
    <>
      <SeverityBadge severity={sev} size="md" pluralLabel />
      <span className="tabular text-base font-semibold text-ink">{countLabel(count, ['находка', 'находки', 'находок'])}</span>
      <span className="text-sm text-ink-3">{SEVERITY_HINT[sev]}</span>
      {onToggle && <ChevronDown size={18} className={cn('ml-auto text-ink-3 transition-transform duration-200', open && 'rotate-180')} />}
    </>
  );
  if (!onToggle) return <div className="mb-3 flex flex-wrap items-center gap-3">{inner}</div>;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-left transition-colors hover:bg-sunken">
      {inner}
    </button>
  );
}

/**
 * Находки по SEVERITY_ORDER с заголовками-счётчиками. Критичные и высокие раскрыты, средние и низкие свёрнуты.
 * data-pw="findings-by-severity", группы — data-pw="severity-group-<severity>".
 */
export function FindingsBySeverity<F extends Finding | PartnerFinding>({
  findings,
  audience,
  renderActions,
  renderFooter,
  expandedSeverities = ['critical', 'high'],
  collapsibleCards = false,
  hideEvidence,
  emptyTitle = 'Находок нет',
  emptyDescription = 'Автопроверка не обнаружила проблем.',
  className,
}: FindingsBySeverityProps<F>) {
  const [open, setOpen] = useState<Record<string, boolean>>({});

  if (findings.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} type="ok" size="sm" />;

  const card = (f: F) => (
    <FindingCard
      key={f.id}
      finding={f}
      audience={audience}
      actions={renderActions?.(f)}
      footer={renderFooter?.(f)}
      collapsible={collapsibleCards}
      defaultExpanded={!collapsibleCards || f.severity === 'critical'}
      hideEvidence={hideEvidence}
    />
  );

  return (
    <div className={cn('flex flex-col gap-8', className)} data-pw="findings-by-severity">
      {SEVERITY_ORDER.map((sev) => {
        const list = findings.filter((f) => f.severity === sev);
        if (list.length === 0) return null;

        if (expandedSeverities.includes(sev)) {
          return (
            <section key={sev} data-pw={`severity-group-${sev}`}>
              <GroupHead sev={sev} count={list.length} />
              <div className="flex flex-col gap-4">{list.map(card)}</div>
            </section>
          );
        }

        const isOpen = !!open[sev];
        return (
          <section key={sev} className="panel" data-pw={`severity-group-${sev}`}>
            <GroupHead sev={sev} count={list.length} open={isOpen} onToggle={() => setOpen((o) => ({ ...o, [sev]: !o[sev] }))} />
            {isOpen && <div className="flex flex-col gap-4 border-t border-line bg-sunken/60 p-4">{list.map(card)}</div>}
          </section>
        );
      })}
    </div>
  );
}
