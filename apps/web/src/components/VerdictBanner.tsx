import type { ReactNode } from 'react';
import { SEVERITY_LABEL, SEVERITY_ORDER, VERDICT_LABEL, type CheckRun, type RunVerdict, type Severity } from '@preflight/shared';
import { IconAlert, IconBlock, IconCheckCircle, IconClock } from './icons';

const VERDICT_TEXT: Record<RunVerdict, string> = {
  blocked: 'Есть критичные находки. Публикация невозможна, пока они не исправлены.',
  ready_with_warnings: 'Критичных находок нет. Есть замечания — их стоит исправить в ближайших версиях.',
  ready: 'Автопроверка не нашла проблем. Окончательное решение принимает проверяющий банка.',
};

const COUNT_LABEL: Record<Severity, string> = {
  critical: 'Критичные',
  high: 'Высокие',
  medium: 'Средние',
  low: 'Низкие',
};

export interface VerdictBannerProps {
  /** Вердикт платформы. Если не задан — показывается состояние «Проверка идёт». */
  verdict?: RunVerdict;
  /** Счётчики из CheckRun.counts. */
  counts?: CheckRun['counts'];
  /** Надзаголовок, например «Прогон №3 · версия 1.0.3». */
  eyebrow?: ReactNode;
  /** Свой поясняющий текст вместо стандартного. */
  text?: ReactNode;
  /** Правый слот (кнопки). */
  actions?: ReactNode;
  /** Компактный вариант без счётчиков — для шапки карточки заявки. */
  compact?: boolean;
  className?: string;
}

/** Крупный вердикт автопроверки и счётчики находок по серьёзности + пройденные проверки. */
export function VerdictBanner({ verdict, counts, eyebrow, text, actions, compact, className }: VerdictBannerProps) {
  const mod = verdict ?? 'pending';
  const icon =
    verdict === 'blocked' ? <IconBlock size={compact ? 22 : 30} /> :
    verdict === 'ready_with_warnings' ? <IconAlert size={compact ? 22 : 30} /> :
    verdict === 'ready' ? <IconCheckCircle size={compact ? 22 : 30} /> :
    <IconClock size={compact ? 22 : 30} />;

  return (
    <section className={`pf-verdict pf-verdict--${mod} ${compact ? 'pf-verdict--compact' : ''} ${className ?? ''}`} data-pw="verdict-banner">
      <div className="pf-verdict__icon">{icon}</div>
      <div style={{ minWidth: 0 }}>
        {eyebrow && <p className="pf-verdict__eyebrow">{eyebrow}</p>}
        <h2 className="pf-verdict__title">{verdict ? VERDICT_LABEL[verdict] : 'Автопроверка идёт'}</h2>
        {!compact && <p className="pf-verdict__text">{text ?? (verdict ? VERDICT_TEXT[verdict] : 'Сервисы ИБ и QA проверяют мини-приложение. Вердикт появится по завершении.')}</p>}
      </div>
      {actions ? <div className="pf-verdict__actions">{actions}</div> : <span />}
      {!compact && counts && (
        <div className="pf-verdict__counts">
          {SEVERITY_ORDER.map((s) => (
            <div key={s} className={`pf-count pf-count--${s} ${counts[s] === 0 ? 'pf-count--zero' : ''}`} title={SEVERITY_LABEL[s]}>
              <span className="pf-count__value">{counts[s]}</span>
              <span className="pf-count__label"><span className={`pf-count__dot pf-sev-dot--${s}`} />{COUNT_LABEL[s]}</span>
            </div>
          ))}
          <div className="pf-count pf-count--passed">
            <span className="pf-count__value">
              {counts.passed}
              <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--b-color-text-neutral-strong-600)' }}> / {counts.total}</span>
            </span>
            <span className="pf-count__label"><span className="pf-count__dot pf-sev-dot--passed" />Проверок пройдено</span>
          </div>
        </div>
      )}
    </section>
  );
}
