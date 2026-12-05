import type { ReactNode } from 'react';
import { Accordion } from 'bcc-design';
import { SEVERITY_ORDER, type Finding, type PartnerFinding, type Severity } from '@preflight/shared';
import { FindingCard, type FindingAudience } from './FindingCard';
import { SeverityTag } from './StatusTag';
import { EmptyState } from './PageHeader';
import { plural } from './format';

const GROUP_TITLE: Record<Severity, string> = {
  critical: 'Критичные',
  high: 'Высокие',
  medium: 'Средние',
  low: 'Низкие',
};

const GROUP_HINT: Record<Severity, string> = {
  critical: 'Блокируют публикацию',
  high: 'Одобрение только с принятием риска',
  medium: 'Исправить в следующей версии',
  low: 'Рекомендации',
};

export interface FindingsBySeverityProps<F extends Finding | PartnerFinding = Finding | PartnerFinding> {
  findings: F[];
  audience: FindingAudience;
  /** Действия в шапке каждой карточки. */
  renderActions?: (finding: F) => ReactNode;
  /** Слот под каждой карточкой. */
  renderFooter?: (finding: F) => ReactNode;
  /** Какие уровни раскрыты (остальные — в свёрнутом Accordion). По умолчанию critical и high. */
  expandedSeverities?: Severity[];
  /** Карточки сворачиваемые (в свёрнутом виде — заголовок и описание). Удобно для длинных списков. */
  collapsibleCards?: boolean;
  /** Текст пустого состояния. */
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

/**
 * Находки, сгруппированные по SEVERITY_ORDER с заголовками-счётчиками.
 * Критичные и высокие раскрыты, средние и низкие — свёрнуты (Accordion из bcc-design).
 */
export function FindingsBySeverity<F extends Finding | PartnerFinding>({
  findings,
  audience,
  renderActions,
  renderFooter,
  expandedSeverities = ['critical', 'high'],
  collapsibleCards = false,
  emptyTitle = 'Находок нет',
  emptyDescription = 'Автопроверка не обнаружила проблем.',
  className,
}: FindingsBySeverityProps<F>) {
  if (findings.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} type="no-data" size="s" />;
  }

  const card = (f: F) => (
    <FindingCard
      key={f.id}
      finding={f}
      audience={audience}
      actions={renderActions?.(f)}
      footer={renderFooter?.(f)}
      collapsible={collapsibleCards}
      defaultExpanded={!collapsibleCards || f.severity === 'critical'}
    />
  );

  return (
    <div className={`pf-sev-groups ${className ?? ''}`} data-pw="findings-by-severity">
      {SEVERITY_ORDER.map((sev) => {
        const list = findings.filter((f) => f.severity === sev);
        if (list.length === 0) return null;
        const countText = `${list.length} ${plural(list.length, ['находка', 'находки', 'находок'])}`;

        if (expandedSeverities.includes(sev)) {
          return (
            <section key={sev} data-pw={`severity-group-${sev}`}>
              <div className="pf-sev-group__head">
                <SeverityTag severity={sev} size="md" />
                <h3 className="pf-sev-group__title">{GROUP_TITLE[sev]}</h3>
                <span className="pf-sev-group__count">{countText}</span>
                <span className="pf-sev-group__hint">{GROUP_HINT[sev]}</span>
              </div>
              <div className="pf-sev-group__list">{list.map(card)}</div>
            </section>
          );
        }

        return (
          <section key={sev} className="pf-panel pf-sev-acc" data-pw={`severity-group-${sev}`}>
            <Accordion
              items={[
                {
                  id: `sev-${sev}`,
                  title: (
                    <span className="pf-sev-acc__title">
                      <SeverityTag severity={sev} size="md" />
                      {GROUP_TITLE[sev]} <small>· {countText} · {GROUP_HINT[sev].toLowerCase()}</small>
                    </span>
                  ),
                  detail: <div className="pf-sev-group__list">{list.map(card)}</div>,
                },
              ]}
            />
          </section>
        );
      })}
    </div>
  );
}
