import type { ReactNode } from 'react';
import { CircleCheck, CircleX, Clock3, ListChecks, ShieldCheck } from 'lucide-react';
import { SERVICE_LABEL, type ServiceKind, type ServiceProgress as ServiceProgressData } from '@preflight/shared';
import { cn } from '../utils/cn';
import { plural } from '../utils/format';
import { Spinner } from './ui/Spinner';
import { Tag, type TagTone } from './ui/Tag';

export const SERVICE_ICON: Record<ServiceKind, (size: number) => ReactNode> = {
  security: (s) => <ShieldCheck size={s} />,
  qa: (s) => <ListChecks size={s} />,
};

/** Короткое название сервиса для плотных мест. */
export const SERVICE_SHORT: Record<ServiceKind, string> = { security: 'ИБ', qa: 'QA' };

export const SERVICE_SUB: Record<ServiceKind, string> = {
  security: 'Секреты, ПДн, трафик, изоляция клиентов',
  qa: 'Мосты, агенты-персоны, профили, темы',
};

const STATE: Record<ServiceProgressData['state'], { label: string; tone: TagTone }> = {
  queued: { label: 'В очереди', tone: 'neutral' },
  running: { label: 'Идёт проверка', tone: 'cobalt' },
  done: { label: 'Завершено', tone: 'ok' },
  error: { label: 'Ошибка сервиса', tone: 'critical' },
};

/**
 * Шкала-«линейка»: по сегменту на проверку (до 60), пройденные — зелёные, проваленные — красные, остальные — пустые.
 * При большом числе проверок — сплошная составная полоса.
 */
function Gauge({ total, passed, failed, completed, running }: { total: number; passed: number; failed: number; completed: number; running: boolean }) {
  const skipped = Math.max(0, completed - passed - failed);
  if (total <= 0) return <div className="h-2.5 rounded-xs bg-ink/[0.07]" />;
  if (total > 60) {
    const pct = (n: number) => `${(n / total) * 100}%`;
    return (
      <div className="flex h-2.5 overflow-hidden rounded-xs bg-ink/[0.07]">
        <span className="bg-ok transition-[width] duration-500" style={{ width: pct(passed) }} />
        <span className="bg-critical transition-[width] duration-500" style={{ width: pct(failed) }} />
        <span className="bg-ink-3/40 transition-[width] duration-500" style={{ width: pct(skipped) }} />
      </div>
    );
  }
  return (
    <div className="flex h-2.5 gap-[3px]" aria-hidden>
      {Array.from({ length: total }, (_, i) => {
        const cls =
          i < passed ? 'bg-ok' :
          i < passed + failed ? 'bg-critical' :
          i < completed ? 'bg-ink-3/40' :
          i === completed && running ? 'bg-cobalt/50 animate-beat' :
          'bg-ink/[0.08]';
        return <span key={i} className={cn('flex-1 rounded-[2px] transition-colors duration-300', cls)} />;
      })}
    </div>
  );
}

export interface ServiceProgressProps {
  progress: ServiceProgressData;
  className?: string;
}

/**
 * Прогресс сервиса ИБ или QA: состояние, «N из M», линейка проверок, пройдено/провалено/осталось
 * и текущее действие (aria-live). data-pw="service-<service>".
 */
export function ServiceProgress({ progress, className }: ServiceProgressProps) {
  const { service, state, total, completed, passed, failed, currentActivity } = progress;
  const st = STATE[state];
  const failedDone = state === 'done' && failed > 0;

  return (
    <div className={cn('panel flex flex-col gap-4 p-5', className)} data-pw={`service-${service}`} data-state={state}>
      <div className="flex items-start gap-3">
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-md', service === 'security' ? 'bg-board text-board-ink' : 'bg-cobalt-soft text-cobalt-ink')}>
          {SERVICE_ICON[service](20)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-md font-semibold leading-5">{SERVICE_LABEL[service]}</p>
          <p className="mt-0.5 text-sm text-ink-3">{SERVICE_SUB[service]}</p>
        </div>
        <Tag tone={failedDone ? 'critical' : st.tone} size="sm" icon={state === 'running' ? <Spinner size={11} /> : undefined}>
          {failedDone ? `Завершено, ${failed} ${plural(failed, ['провал', 'провала', 'провалов'])}` : st.label}
        </Tag>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-ink-3">{state === 'done' ? 'Проверки выполнены' : state === 'queued' ? 'Ожидает запуска' : 'Выполнено проверок'}</span>
          <span className="tabular text-sm font-semibold text-ink">
            <span className="text-lg">{completed}</span> <span className="text-ink-3">из {total}</span>
          </span>
        </div>
        <Gauge total={total} passed={passed} failed={failed} completed={completed} running={state === 'running'} />
      </div>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div className="flex items-center gap-1.5">
          <CircleCheck size={15} className="text-ok" />
          <dt className="text-ink-3">Пройдено</dt>
          <dd className="tabular ml-auto font-semibold text-ink sm:ml-0">{passed}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <CircleX size={15} className={failed ? 'text-critical' : 'text-ink-3/60'} />
          <dt className="text-ink-3">Провалено</dt>
          <dd className={cn('tabular ml-auto font-semibold sm:ml-0', failed ? 'text-critical-ink' : 'text-ink')}>{failed}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock3 size={15} className="text-ink-3" />
          <dt className="text-ink-3">Осталось</dt>
          <dd className="tabular ml-auto font-semibold text-ink sm:ml-0">{Math.max(0, total - completed)}</dd>
        </div>
      </dl>

      {state === 'running' && (
        <div className="flex min-h-[40px] items-center gap-2.5 rounded bg-cobalt-soft/60 px-3 py-2 text-sm text-cobalt-ink" aria-live="polite">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cobalt opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-cobalt" />
          </span>
          <span className="min-w-0">{currentActivity ?? 'Выполняется проверка…'}</span>
        </div>
      )}
      {state === 'queued' && <div className="rounded bg-sunken px-3 py-2 text-sm text-ink-3">Сервис ожидает свободного окружения</div>}
      {state === 'error' && <div className="rounded bg-critical-soft px-3 py-2 text-sm text-critical-ink">Сервис не ответил. Повторите прогон позже.</div>}
    </div>
  );
}
