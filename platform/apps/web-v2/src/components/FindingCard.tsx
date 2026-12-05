import { useState, type ReactNode } from 'react';
import { BookOpen, ChevronDown, Lightbulb, Lock, OctagonX, Siren, UserRound } from 'lucide-react';
import { SERVICE_LABEL, type Finding, type PartnerFinding } from '@preflight/shared';
import { cn } from '../utils/cn';
import { PLATFORM_LABEL, countLabel } from '../utils/format';
import { CodeBlock } from './CodeBlock';
import { EvidenceViewer } from './EvidenceViewer';
import { SeverityBadge } from './SeverityBadge';
import { SERVICE_ICON } from './ServiceProgress';
import { Tag } from './ui/Tag';

export type FindingAudience = 'reviewer' | 'partner';

export interface FindingCardProps {
  finding: Finding | PartnerFinding;
  /** reviewer — видит internalNote («Только для банка»); partner — никогда. */
  audience: FindingAudience;
  /** Слот действий справа в шапке (например, «Принять риск»). */
  actions?: ReactNode;
  /** Слот под карточкой (форма принятия риска, отметка «Исправлено»). */
  footer?: ReactNode;
  /** Сворачиваемая карточка: в свёрнутом виде — заголовок, мета и описание. */
  collapsible?: boolean;
  /** Начальное состояние при collapsible (по умолчанию раскрыта). */
  defaultExpanded?: boolean;
  /** Не показывать доказательства (например, если они вынесены в отдельную вкладку). */
  hideEvidence?: boolean;
  className?: string;
}

function isPartnerFinding(f: Finding | PartnerFinding): f is PartnerFinding {
  return 'mustFix' in f;
}

const IMPACT_TONE: Record<Finding['severity'], string> = {
  critical: 'border-critical bg-critical-soft/70',
  high: 'border-high bg-high-soft/70',
  medium: 'border-medium bg-medium-soft/60',
  low: 'border-line-strong bg-sunken',
};

const EDGE: Record<Finding['severity'], string> = {
  critical: 'before:bg-critical',
  high: 'before:bg-high',
  medium: 'before:bg-medium',
  low: 'before:bg-line-strong',
};

/**
 * Карточка находки: серьёзность, сервис, платформы, описание, «Чем грозит», шаги воспроизведения,
 * место в коде, рекомендация, требование, доказательства. Критичная — с плашкой блокера.
 * Внутренняя заметка — только audience="reviewer", с пометкой «Только для банка» (data-pw="internal-note").
 * DOM id: `finding-<id>`, data-pw="finding-<id>".
 */
export function FindingCard({ finding: f, audience, actions, footer, collapsible, defaultExpanded = true, hideEvidence, className }: FindingCardProps) {
  const [expanded, setExpanded] = useState(!collapsible || defaultExpanded);
  const critical = f.severity === 'critical';
  const partner = isPartnerFinding(f) ? f : null;
  const internalNote = audience === 'reviewer' && 'internalNote' in f ? f.internalNote : undefined;

  return (
    <article
      id={`finding-${f.id}`}
      data-pw={`finding-${f.id}`}
      data-severity={f.severity}
      className={cn(
        'panel relative scroll-mt-24 overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-1',
        EDGE[f.severity],
        critical && 'border-critical/40',
        className,
      )}
    >
      {critical && (
        <div className="flex items-center gap-2 border-b border-critical/20 bg-critical-soft py-2 pl-6 pr-5 text-sm font-semibold text-critical-ink">
          <OctagonX size={16} />
          Блокер: публикация невозможна до исправления
        </div>
      )}

      <header className="flex flex-wrap items-start gap-x-4 gap-y-3 pb-3 pl-6 pr-5 pt-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={f.severity} />
            {partner && (
              <Tag tone={partner.mustFix ? 'critical' : 'neutral'} variant="outline" size="sm">
                {partner.mustFix ? 'Обязательно исправить' : 'Можно исправить позже'}
              </Tag>
            )}
            <span className="font-mono text-xs text-ink-3">{f.checkId}</span>
          </div>
          <h3 className="mt-2 text-xl font-semibold leading-[26px] tracking-[-0.01em]">{f.title}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-ink-3">{SERVICE_ICON[f.service](15)}</span>
              {SERVICE_LABEL[f.service]}
            </span>
            {f.platforms.length > 0 && (
              <span className="inline-flex items-center gap-1">
                {f.platforms.map((p) => <Tag key={p} size="xs">{PLATFORM_LABEL[p]}</Tag>)}
              </span>
            )}
            {f.persona && (
              <span className="inline-flex items-center gap-1.5">
                <UserRound size={14} className="text-ink-3" />
                {f.persona}
              </span>
            )}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>

      <div className="space-y-5 pb-5 pl-6 pr-5">
        <p className="max-w-[80ch] text-md leading-6 text-ink">{f.description}</p>

        {expanded && (
          <>
            <div className={cn('rounded-r-md border-l-[3px] px-4 py-3', IMPACT_TONE[f.severity])}>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Siren size={15} className={critical ? 'text-critical' : 'text-ink-2'} />
                Чем грозит
              </p>
              <p className="mt-1 max-w-[80ch] text-md leading-6 text-ink-2">{f.impact}</p>
            </div>

            {(f.reproSteps.length > 0 || f.codeLocation) && (
              <div className={cn('grid gap-5', f.reproSteps.length > 0 && f.codeLocation && 'lg:grid-cols-2')}>
                {f.reproSteps.length > 0 && (
                  <div>
                    <p className="section-label">Шаги воспроизведения</p>
                    <ol className="space-y-2">
                      {f.reproSteps.map((s, i) => (
                        <li key={i} className="flex gap-3 text-md leading-6 text-ink">
                          <span className="tabular mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-xs bg-ink/[0.07] text-2xs font-bold text-ink-2">{i + 1}</span>
                          <span className="min-w-0">{s}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {f.codeLocation && (
                  <div className="min-w-0">
                    <p className="section-label">Место в коде</p>
                    <CodeBlock code={f.codeLocation.snippet} file={f.codeLocation.file} startLine={f.codeLocation.line} />
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-3 rounded-md border border-ok/20 bg-ok-soft/70 px-4 py-3">
              <Lightbulb size={18} className="mt-0.5 shrink-0 text-ok" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ok-ink">Как исправить</p>
                <p className="mt-1 max-w-[80ch] text-md leading-6 text-ink">{f.recommendation}</p>
                {f.guidelineRef && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-sm bg-surface/80 px-2 py-1 text-sm text-ink-2 ring-1 ring-ok/15">
                    <BookOpen size={14} className="text-ok-ink" />
                    Требование: <b className="font-semibold text-ink">{f.guidelineRef}</b>
                  </p>
                )}
              </div>
            </div>

            {!hideEvidence && f.evidence.length > 0 && (
              <div>
                <p className="section-label">Доказательства, {countLabel(f.evidence.length, ['файл', 'файла', 'файлов'])}</p>
                <EvidenceViewer evidence={f.evidence} />
              </div>
            )}

            {internalNote && (
              <div className="flex gap-3 rounded-md border border-dashed border-high/60 bg-high-soft/50 px-4 py-3" data-pw="internal-note">
                <Lock size={17} className="mt-0.5 shrink-0 text-high-ink" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-high-ink">Только для банка · партнёр не видит</p>
                  <p className="mt-1 text-md leading-6 text-ink">{internalNote}</p>
                </div>
              </div>
            )}
          </>
        )}

        {collapsible && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1.5 rounded text-base font-semibold text-cobalt hover:text-cobalt-hover"
          >
            {expanded ? 'Свернуть' : 'Подробнее: доказательства, шаги, рекомендация'}
            <ChevronDown size={16} className={cn('transition-transform duration-200', expanded && 'rotate-180')} />
          </button>
        )}
      </div>

      {footer && <div className="border-t border-line bg-sunken pb-4 pl-6 pr-5 pt-4">{footer}</div>}
    </article>
  );
}
