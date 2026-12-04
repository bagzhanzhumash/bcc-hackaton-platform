import { useState, type ReactNode } from 'react';
import { Tag } from 'bcc-design';
import { SERVICE_LABEL, type Finding, type PartnerFinding } from '@preflight/shared';
import { SeverityTag } from './StatusTag';
import { EvidenceViewer } from './EvidenceViewer';
import { CodeBlock } from './CodeBlock';
import { PLATFORM_LABEL } from './format';
import { IconBlock, IconBook, IconBulb, IconChecklist, IconChevronRight, IconLock, IconShield } from './icons';

export type FindingAudience = 'reviewer' | 'partner';

export interface FindingCardProps {
  finding: Finding | PartnerFinding;
  /** reviewer — видит internalNote («Только для банка»); partner — никогда. */
  audience: FindingAudience;
  /** Слот действий справа в шапке (например, «Принять риск»). */
  actions?: ReactNode;
  /** Слот под карточкой (форма принятия риска, комментарий и т.п.). */
  footer?: ReactNode;
  /** Сворачиваемая карточка: в свёрнутом виде — заголовок, мета и описание. */
  collapsible?: boolean;
  /** Начальное состояние при collapsible (по умолчанию раскрыта). */
  defaultExpanded?: boolean;
  className?: string;
}

function isPartnerFinding(f: Finding | PartnerFinding): f is PartnerFinding {
  return 'mustFix' in f;
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="pf-section-label">{label}</p>
      {children}
    </div>
  );
}

/**
 * Карточка находки: серьёзность, сервис, платформы, описание, «Чем грозит», шаги воспроизведения,
 * место в коде, рекомендация, требование, доказательства. Для критичной — плашка блокера.
 * DOM id: `finding-<id>` — можно скроллить из сетки проверок.
 */
export function FindingCard({ finding: f, audience, actions, footer, collapsible, defaultExpanded = true, className }: FindingCardProps) {
  const [expanded, setExpanded] = useState(!collapsible || defaultExpanded);
  const critical = f.severity === 'critical';
  const partner = isPartnerFinding(f) ? f : null;
  const internalNote = audience === 'reviewer' && 'internalNote' in f ? f.internalNote : undefined;

  return (
    <article id={`finding-${f.id}`} className={`pf-panel pf-finding ${critical ? 'pf-finding--critical' : ''} ${className ?? ''}`} data-pw={`finding-${f.id}`}>
      {critical && (
        <div className="pf-finding__blocker">
          <IconBlock size={18} /> Блокер: публикация невозможна до исправления
        </div>
      )}

      <div className="pf-finding__head">
        <div className="pf-finding__head-main">
          <div className="pf-row">
            <SeverityTag severity={f.severity} />
            {partner && (
              <Tag size="sm" color={partner.mustFix ? 'error' : 'neutral'} type="tertiary">
                {partner.mustFix ? 'Обязательно исправить' : 'Можно исправить позже'}
              </Tag>
            )}
          </div>
          <h3 className="pf-finding__title">{f.title}</h3>
          <div className="pf-finding__meta">
            <span className="pf-row" style={{ gap: 4 }}>
              {f.service === 'security' ? <IconShield size={14} /> : <IconChecklist size={14} />}
              {SERVICE_LABEL[f.service]}
            </span>
            {f.platforms.length > 0 && <span className="pf-finding__meta-sep" />}
            {f.platforms.map((p) => (
              <Tag key={p} size="xs" color="neutral" type="secondary">{PLATFORM_LABEL[p]}</Tag>
            ))}
            {f.persona && (<><span className="pf-finding__meta-sep" /><span>{f.persona}</span></>)}
            <span className="pf-finding__meta-sep" />
            <span className="pf-mono" style={{ fontSize: 12 }}>{f.checkId}</span>
          </div>
        </div>
        {actions && <div className="pf-finding__actions">{actions}</div>}
      </div>

      <div className="pf-finding__body">
        <p className="pf-finding__text">{f.description}</p>

        {expanded && (
          <>
            <div className={`pf-finding__impact ${f.severity === 'medium' || f.severity === 'low' ? 'pf-finding__impact--soft' : ''}`}>
              <p className="pf-section-label" style={{ color: 'var(--b-color-red-600)' }}>Чем грозит</p>
              <p className="pf-finding__text">{f.impact}</p>
            </div>

            <div className="pf-finding__cols">
              {f.reproSteps.length > 0 && (
                <Section label="Шаги воспроизведения">
                  <ol className="pf-finding__steps">
                    {f.reproSteps.map((s, i) => <li key={i}>{s}</li>)}
                  </ol>
                </Section>
              )}
              {f.codeLocation && (
                <Section label="Место в коде">
                  <CodeBlock code={f.codeLocation.snippet} file={f.codeLocation.file} startLine={f.codeLocation.line} />
                </Section>
              )}
            </div>

            <div className="pf-finding__rec">
              <span className="pf-finding__rec-icon"><IconBulb /></span>
              <div>
                <p className="pf-section-label" style={{ color: 'var(--b-color-text-success-strong-600)' }}>Как исправить</p>
                <p className="pf-finding__text">{f.recommendation}</p>
                {f.guidelineRef && (
                  <span className="pf-finding__guideline" style={{ marginTop: 8 }}>
                    <IconBook size={14} /> Требование: <b style={{ fontWeight: 600 }}>{f.guidelineRef}</b>
                  </span>
                )}
              </div>
            </div>

            {f.evidence.length > 0 && (
              <Section label={`Доказательства · ${f.evidence.length}`}>
                <EvidenceViewer evidence={f.evidence} />
              </Section>
            )}

            {internalNote && (
              <div className="pf-finding__internal" data-pw="internal-note">
                <span style={{ color: 'var(--b-color-icon-warning-strong-600)', flexShrink: 0 }}><IconLock /></span>
                <div>
                  <div className="pf-finding__internal-label">Только для банка · партнёр не видит</div>
                  <p className="pf-finding__text" style={{ marginTop: 2 }}>{internalNote}</p>
                </div>
              </div>
            )}
          </>
        )}

        {collapsible && (
          <button type="button" className="pf-finding__toggle" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
            {expanded ? 'Свернуть' : 'Подробнее: доказательства, шаги, рекомендация'}
            <span style={{ display: 'inline-flex', transform: expanded ? 'rotate(-90deg)' : 'rotate(90deg)', transition: 'transform .15s' }}>
              <IconChevronRight size={16} />
            </span>
          </button>
        )}
      </div>

      {footer && <div className="pf-finding__footer">{footer}</div>}
    </article>
  );
}
