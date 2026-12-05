import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, CircleDashed, CircleMinus, CircleX, Timer } from 'lucide-react';
import { SERVICE_LABEL, type CheckResult, type CheckRun, type ServiceKind } from '@preflight/shared';
import { api } from '../api/client';
import { cn } from '../utils/cn';
import { formatDuration, formatTime, PLATFORM_LABEL } from '../utils/format';
import { SERVICE_ICON, SERVICE_SHORT, ServiceProgress } from './ServiceProgress';
import { VerdictHero } from './VerdictHero';
import { Callout } from './ui/Callout';
import { Skeleton } from './ui/Skeleton';
import { Spinner } from './ui/Spinner';
import { Tag } from './ui/Tag';

export interface LiveRunProps {
  runId: string;
  /** Вызывается один раз, когда прогон завершён (state=done), в т.ч. если он уже был завершён при открытии. */
  onDone?: (run: CheckRun) => void;
  /** Каждое обновление прогона (например, чтобы обновить статус в шапке). */
  onUpdate?: (run: CheckRun) => void;
  /** Клик по проваленной проверке (например, прокрутить к FindingCard: document.getElementById(`finding-${findingId}`)). */
  onCheckClick?: (check: CheckResult) => void;
  /** Интервал опроса, мс (по умолчанию 1000). */
  intervalMs?: number;
  /** Источник данных (по умолчанию api.getRun). Портал партнёра: (id) => api.getRun(id, DEMO_PARTNER). Витрина — createRunSimulator(). */
  fetchRun?: (runId: string) => Promise<CheckRun>;
  /** Показывать вердикт по завершении (по умолчанию да). */
  showVerdict?: boolean;
  /** Слот действий в вердикте по завершении (например, «Открыть отчёт»). */
  verdictActions?: ReactNode;
  className?: string;
}

const SERVICES: ServiceKind[] = ['security', 'qa'];

const STATUS_TITLE: Record<CheckResult['status'], string> = {
  passed: 'Пройдена', failed: 'Провалена', running: 'Выполняется', skipped: 'Пропущена', pending: 'Ожидает',
};

function StatusIcon({ status }: { status: CheckResult['status'] }) {
  switch (status) {
    case 'passed': return <CircleCheck size={16} className="text-ok" />;
    case 'failed': return <CircleX size={16} className="text-critical" />;
    case 'running': return <Spinner size={14} className="text-cobalt" />;
    case 'skipped': return <CircleMinus size={16} className="text-ink-3" />;
    default: return <CircleDashed size={16} className="text-ink-3/60" />;
  }
}

const ROW: Record<CheckResult['status'], string> = {
  passed: 'border-transparent bg-sunken',
  failed: 'border-critical/30 bg-critical-soft',
  running: 'border-cobalt/30 bg-cobalt-soft',
  skipped: 'border-dashed border-line-strong bg-transparent text-ink-3',
  pending: 'border-transparent bg-sunken/60 text-ink-3',
};

function CheckRow({ c, onCheckClick }: { c: CheckResult; onCheckClick?: (c: CheckResult) => void }) {
  const clickable = Boolean(onCheckClick && c.status === 'failed' && c.findingId);
  const showDuration = c.durationMs !== undefined && (c.status === 'passed' || c.status === 'failed');
  const content = (
    <>
      <span className="shrink-0">
        <StatusIcon status={c.status} />
      </span>
      <span className={cn('min-w-0 flex-1 leading-[18px]', c.status === 'failed' && 'font-semibold text-critical-ink')}>{c.title}</span>
      {c.platform && <span className="shrink-0 text-xs text-ink-3">{PLATFORM_LABEL[c.platform]}</span>}
      {showDuration && <span className="tabular shrink-0 text-xs text-ink-3">{formatDuration(c.durationMs)}</span>}
    </>
  );
  const cls = cn('flex min-h-9 items-center gap-2.5 rounded border px-2.5 py-1.5 text-sm transition-colors duration-300', ROW[c.status]);
  const title = `${STATUS_TITLE[c.status]}: ${c.title}`;
  if (clickable) {
    return (
      <button type="button" onClick={() => onCheckClick!(c)} title={`${title}. Открыть находку`} className={cn(cls, 'w-full text-left hover:border-critical/60')} data-pw={`check-${c.id}`} data-status={c.status}>
        {content}
      </button>
    );
  }
  return <div className={cls} title={title} data-pw={`check-${c.id}`} data-status={c.status}>{content}</div>;
}

function ChecksMatrix({ checks, onCheckClick }: { checks: CheckResult[]; onCheckClick?: (c: CheckResult) => void }) {
  return (
    <div className="space-y-6">
      {SERVICES.map((svc) => {
        const list = checks.filter((c) => c.service === svc);
        if (!list.length) return null;
        const categories = Array.from(new Set(list.map((c) => c.category)));
        const failed = list.filter((c) => c.status === 'failed').length;
        return (
          <div key={svc}>
            <p className="mb-3 flex items-center gap-2 text-md font-semibold">
              <span className="text-ink-2">{SERVICE_ICON[svc](16)}</span>
              {SERVICE_LABEL[svc]}
              {failed > 0 && <Tag tone="critical" size="xs">{failed} провал.</Tag>}
            </p>
            <div className="space-y-4">
              {categories.map((cat) => (
                <div key={cat}>
                  <p className="mb-1.5 text-sm text-ink-3">{cat}</p>
                  <div className="grid grid-cols-1 gap-1.5 xl:grid-cols-2">
                    {list.filter((c) => c.category === cat).map((c) => <CheckRow key={c.id} c={c} onCheckClick={onCheckClick} />)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const LEVEL_DOT: Record<CheckRun['timeline'][number]['level'], string> = {
  info: 'bg-cobalt',
  warn: 'bg-medium',
  error: 'bg-critical',
};

function Timeline({ items }: { items: CheckRun['timeline'] }) {
  const sorted = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (!sorted.length) return <p className="text-sm text-ink-3">События появятся после старта сервисов.</p>;
  return (
    <ol className="relative space-y-0" data-pw="run-timeline">
      <span aria-hidden className="absolute bottom-2 left-[71px] top-2 w-px bg-line" />
      {sorted.map((t, i) => (
        <li key={`${t.at}-${i}-${t.message}`} className="relative flex gap-3 py-1.5 animate-fade-in">
          <span className="tabular w-[58px] shrink-0 pt-px text-xs text-ink-3">{formatTime(t.at)}</span>
          <span className={cn('relative z-[1] mt-[5px] h-2 w-2 shrink-0 rounded-full ring-[3px] ring-surface', LEVEL_DOT[t.level])} />
          <span className={cn('min-w-0 flex-1 text-sm leading-[18px]', t.level === 'error' ? 'font-medium text-critical-ink' : 'text-ink')}>
            {t.message}
            <span className="ml-1.5 align-[1px] text-2xs font-semibold text-ink-3">{SERVICE_SHORT[t.service]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Загрузка прогона">
      <Skeleton className="h-12 w-full rounded-lg" />
      <div className="grid gap-5 md:grid-cols-2">
        <Skeleton className="h-[232px] rounded-lg" />
        <Skeleton className="h-[232px] rounded-lg" />
      </div>
      <Skeleton className="h-[360px] rounded-lg" />
    </div>
  );
}

/**
 * Живой экран прогона: опрашивает прогон раз в intervalMs, пока state=running.
 * Карточки ИБ/QA, матрица проверок, лента событий; по завершении — вердикт и onDone(run).
 * data-pw="run-live-view" (data-state=running|done), лента — "run-timeline", проверки — "check-<id>".
 */
export function LiveRun({
  runId,
  onDone,
  onUpdate,
  onCheckClick,
  intervalMs = 1000,
  fetchRun = api.getRun,
  showVerdict = true,
  verdictActions,
  className,
}: LiveRunProps) {
  const [run, setRun] = useState<CheckRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const doneFired = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const fetchRef = useRef(fetchRun);
  fetchRef.current = fetchRun;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    doneFired.current = false;
    setRun(null);
    setError(null);

    const tick = async () => {
      try {
        const r = await fetchRef.current(runId);
        if (cancelled) return;
        setRun(r);
        setError(null);
        onUpdateRef.current?.(r);
        if (r.state === 'done') {
          if (!doneFired.current) { doneFired.current = true; onDoneRef.current?.(r); }
          return; // опрос остановлен
        }
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Не удалось получить состояние прогона');
      }
      timer = setTimeout(tick, intervalMs);
    };
    tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [runId, intervalMs]);

  if (!run) {
    return (
      <div className={className}>
        {error && <Callout tone="danger" title="Нет связи с сервером проверки" className="mb-4">{error}. Повторяем попытку…</Callout>}
        <LoadingSkeleton />
      </div>
    );
  }

  const running = run.state === 'running';
  const totalChecks = run.checks.length;
  const doneChecks = run.checks.filter((c) => c.status !== 'pending' && c.status !== 'running').length;
  const finishedMs = run.finishedAt ? Date.parse(run.finishedAt) - Date.parse(run.startedAt) : undefined;

  return (
    <div className={cn('flex flex-col gap-5', className)} data-pw="run-live-view" data-state={run.state}>
      {error && <Callout tone="warning" title="Связь с сервером прервалась">Показаны последние данные, повторяем попытку…</Callout>}

      {showVerdict && !running && (
        <VerdictHero verdict={run.verdict} counts={run.counts} eyebrow={`Прогон №${run.number}, версия ${run.version}`} actions={verdictActions} />
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
        <span className="text-md font-semibold">Прогон №{run.number}</span>
        <span className="text-sm text-ink-3">версия {run.version}</span>
        {running ? (
          <Tag tone="cobalt" size="sm" icon={<Spinner size={11} />}>Идёт проверка: {doneChecks} из {totalChecks}</Tag>
        ) : (
          <Tag tone="neutral" size="sm" icon={<Timer size={13} />}>Завершён{finishedMs !== undefined ? ` за ${formatDuration(finishedMs)}` : ''}</Tag>
        )}
        <span className="tabular ml-auto text-sm text-ink-3">Старт {formatTime(run.startedAt)}</span>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {SERVICES.map((s) => {
          const p = run.progress.find((x) => x.service === s);
          return p ? <ServiceProgress key={s} progress={p} /> : null;
        })}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel min-w-0 p-5">
          <h3 className="mb-4 text-lg font-semibold">Проверки</h3>
          <ChecksMatrix checks={run.checks} onCheckClick={onCheckClick} />
        </section>
        <section className="panel p-5 lg:sticky lg:top-20">
          <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            {running && (
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cobalt opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cobalt" />
              </span>
            )}
            Лента событий
          </h3>
          <div className="scroll-thin -mr-2 max-h-[560px] overflow-y-auto pr-2">
            <Timeline items={run.timeline} />
          </div>
        </section>
      </div>
    </div>
  );
}
