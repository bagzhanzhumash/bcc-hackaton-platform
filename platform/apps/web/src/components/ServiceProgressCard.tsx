import { ProgressBar, Tag } from 'bcc-design';
import { SERVICE_LABEL, type ServiceProgress } from '@preflight/shared';
import { IconCheckCircle, IconChecklist, IconClock, IconShield, IconXCircle } from './icons';
import { plural } from './format';

const STATE_TAG: Record<ServiceProgress['state'], { label: string; color: 'neutral' | 'info' | 'success' | 'error' }> = {
  queued: { label: 'В очереди', color: 'neutral' },
  running: { label: 'Идёт проверка', color: 'info' },
  done: { label: 'Завершено', color: 'success' },
  error: { label: 'Ошибка сервиса', color: 'error' },
};

const SERVICE_SUB: Record<ServiceProgress['service'], string> = {
  security: 'Секреты, ПДн, трафик, изоляция клиентов',
  qa: 'Мосты, агенты-персоны, профили, темы',
};

export interface ServiceProgressCardProps {
  progress: ServiceProgress;
  className?: string;
}

/** Карточка прогресса сервиса ИБ или QA: состояние, прогресс-бар, пройдено/провалено, текущее действие. */
export function ServiceProgressCard({ progress, className }: ServiceProgressCardProps) {
  const { service, state, total, completed, passed, failed, currentActivity } = progress;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const tag = STATE_TAG[state];
  // Во время прогона полоса синяя (провалы видны в счётчиках), по завершении — красная при провалах, иначе зелёная.
  const barType = state === 'error' ? 'error' : state === 'done' ? (failed > 0 ? 'error' : 'success') : 'info';
  const done = state === 'done';
  const failedDone = done && failed > 0;

  return (
    <div className={`pf-panel pf-svc ${className ?? ''}`} data-pw={`service-${service}`}>
      <div className="pf-svc__head">
        <div className={`pf-svc__icon pf-svc__icon--${service}`}>
          {service === 'security' ? <IconShield size={22} /> : <IconChecklist size={22} />}
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="pf-svc__title">{SERVICE_LABEL[service]}</div>
          <div className="pf-svc__sub">{SERVICE_SUB[service]}</div>
        </div>
        <div className="pf-svc__state">
          <Tag size="sm" color={failedDone ? 'error' : tag.color} type="secondary">
            {failedDone ? `Завершено · ${failed} ${plural(failed, ['провал', 'провала', 'провалов'])}` : tag.label}
          </Tag>
        </div>
      </div>

      <ProgressBar
        progress={pct}
        type={barType}
        enableInfiniteLoad={state === 'queued'}
        title={done ? 'Проверки выполнены' : state === 'queued' ? 'Ожидает запуска' : 'Выполнено проверок'}
        valueDisplay={`${completed} из ${total}`}
      />

      <div className="pf-svc__stats">
        <span className="pf-svc__stat" style={{ color: 'var(--b-color-icon-success-strong-500)' }}>
          <IconCheckCircle size={16} /><span className="pf-muted">Пройдено</span> <b>{passed}</b>
        </span>
        <span className="pf-svc__stat" style={{ color: failed ? 'var(--b-color-icon-error-strong-500)' : 'var(--b-color-icon-neutral-weak-400)' }}>
          <IconXCircle size={16} /><span className="pf-muted">Провалено</span> <b>{failed}</b>
        </span>
        <span className="pf-svc__stat" style={{ color: 'var(--b-color-icon-neutral-weak-500)' }}>
          <IconClock size={16} /><span className="pf-muted">Осталось</span> <b>{Math.max(0, total - completed)}</b>
        </span>
      </div>

      {state === 'running' && (
        <div className="pf-svc__activity" aria-live="polite">
          <span className="pf-spin" />
          <span>{currentActivity ?? 'Выполняется проверка…'}</span>
        </div>
      )}
      {state === 'queued' && <div className="pf-svc__activity pf-svc__activity--idle">Сервис ожидает свободного окружения</div>}
      {state === 'error' && <div className="pf-svc__activity" style={{ color: 'var(--b-color-text-error-strong-500)' }}>Сервис не ответил. Повторите прогон позже.</div>}
    </div>
  );
}
