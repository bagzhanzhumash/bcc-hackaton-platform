import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Skeleton, Tag } from 'bcc-design';
import { SERVICE_LABEL, type CheckResult, type CheckRun, type ServiceKind } from '@preflight/shared';
import { api } from '../api/client';
import { ServiceProgressCard } from './ServiceProgressCard';
import { VerdictBanner } from './VerdictBanner';
import { formatDuration, formatTime, PLATFORM_LABEL } from './format';
import { IconCheckCircle, IconChecklist, IconClock, IconMinusCircle, IconShield, IconXCircle } from './icons';

export interface RunLiveViewProps {
  runId: string;
  /** Вызывается один раз, когда прогон завершён (state=done), в т.ч. если он уже был завершён при открытии. */
  onDone?: (run: CheckRun) => void;
  /** Клик по проваленной проверке (например, прокрутить к FindingCard: document.getElementById(`finding-${findingId}`)). */
  onCheckClick?: (check: CheckResult) => void;
  /** Интервал опроса, мс (по умолчанию 1000). */
  intervalMs?: number;
  /** Источник данных (по умолчанию api.getRun). Для витрин — createRunSimulator() из fixtures. */
  fetchRun?: (runId: string) => Promise<CheckRun>;
  /** Показывать вердикт по завершении (по умолчанию да). */
  showVerdict?: boolean;
  /** Слот действий в баннере вердикта по завершении (например, «Открыть отчёт»). */
  verdictActions?: ReactNode;
  className?: string;
}

const SERVICES: ServiceKind[] = ['security', 'qa'];

function CheckStatusIcon({ status }: { status: CheckResult['status'] }) {
  switch (status) {
    case 'passed': return <IconCheckCircle size={18} />;
    case 'failed': return <IconXCircle size={18} />;
    case 'running': return <span className="pf-spin" />;
    case 'skipped': return <IconMinusCircle size={18} />;
    default: return <IconClock size={16} />;
  }
}

const STATUS_TITLE: Record<CheckResult['status'], string> = {
  passed: 'Пройдена', failed: 'Провалена', running: 'Выполняется', skipped: 'Пропущена', pending: 'Ожидает',
};

function ChecksGrid({ checks, onCheckClick }: { checks: CheckResult[]; onCheckClick?: (c: CheckResult) => void }) {
  return (
    <>
      {SERVICES.map((svc) => {
        const list = checks.filter((c) => c.service === svc);
        if (!list.length) return null;
        const categories = Array.from(new Set(list.map((c) => c.category)));
        return (
          <div key={svc} className="pf-checks__group">
            <p className="pf-checks__service">
              {svc === 'security' ? <IconShield size={16} /> : <IconChecklist size={16} />}
              {SERVICE_LABEL[svc]}
            </p>
            {categories.map((cat) => (
              <div key={cat}>
                <p className="pf-checks__cat">{cat}</p>
                <div className="pf-checks__grid">
                  {list.filter((c) => c.category === cat).map((c) => {
                    const clickable = Boolean(onCheckClick && c.status === 'failed' && c.findingId);
                    return (
                      <div
                        key={c.id}
                        className={`pf-check pf-check--${c.status} ${clickable ? 'pf-check--clickable' : ''}`}
                        title={`${STATUS_TITLE[c.status]}: ${c.title}`}
                        onClick={clickable ? () => onCheckClick!(c) : undefined}
                        role={clickable ? 'button' : undefined}
                        data-pw={`check-${c.id}`}
                      >
                        <span className="pf-check__icon"><CheckStatusIcon status={c.status} /></span>
                        <span className="pf-check__title">{c.title}</span>
                        {c.platform && <span className="pf-check__meta">{PLATFORM_LABEL[c.platform]}</span>}
                        {c.durationMs !== undefined && c.status !== 'pending' && c.status !== 'running' && c.status !== 'skipped' && (
                          <span className="pf-check__meta">{formatDuration(c.durationMs)}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}

function Timeline({ items }: { items: CheckRun['timeline'] }) {
  const sorted = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (!sorted.length) return <p className="pf-muted" style={{ margin: 0, fontSize: 14 }}>События появятся после старта сервисов.</p>;
  return (
    <ol className="pf-timeline" data-pw="run-timeline">
      {sorted.map((t, i) => (
        <li key={`${t.at}-${i}-${t.message}`} className="pf-timeline__item">
          <span className="pf-timeline__time">{formatTime(t.at)}</span>
          <span className={`pf-timeline__dot pf-timeline__dot--${t.level}`} />
          <span className="pf-timeline__msg">
            {t.message}
            <span className="pf-timeline__svc">{t.service === 'security' ? 'ИБ' : 'QA'}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function LoadingSkeleton() {
  return (
    <div className="pf-live">
      <div className="pf-live__services">
        <Skeleton visible br={16} style={{ height: 210 }} />
        <Skeleton visible br={16} style={{ height: 210 }} />
      </div>
      <Skeleton visible br={16} style={{ height: 360 }} />
    </div>
  );
}

/**
 * Живой экран прогона: опрашивает прогон раз в intervalMs, пока state=running.
 * Карточки ИБ/QA, сетка проверок со статусами, лента событий; по завершении — вердикт и onDone(run).
 */
export function RunLiveView({
  runId,
  onDone,
  onCheckClick,
  intervalMs = 1000,
  fetchRun = api.getRun,
  showVerdict = true,
  verdictActions,
  className,
}: RunLiveViewProps) {
  const [run, setRun] = useState<CheckRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const doneFired = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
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
        {error && <Alert autoCloseDelay={null} variant="error" title="Нет связи с сервером проверки" fullWidth styles={{ marginBottom: 16 }}>{error}. Повторяем попытку…</Alert>}
        <LoadingSkeleton />
      </div>
    );
  }

  const running = run.state === 'running';
  const totalChecks = run.checks.length;
  const doneChecks = run.checks.filter((c) => c.status !== 'pending' && c.status !== 'running').length;
  const finishedMs = run.finishedAt ? Date.parse(run.finishedAt) - Date.parse(run.startedAt) : undefined;

  return (
    <div className={`pf-live ${className ?? ''}`} data-pw="run-live-view" data-state={run.state}>
      {error && <Alert autoCloseDelay={null} variant="warning" title="Связь с сервером прервалась" fullWidth>Показаны последние данные, повторяем попытку…</Alert>}

      {showVerdict && !running && (
        <VerdictBanner verdict={run.verdict} counts={run.counts} eyebrow={`Прогон №${run.number} · версия ${run.version}`} actions={verdictActions} />
      )}

      <div className="pf-live__bar">
        <span className="pf-live__bar-title">Прогон №{run.number} · версия {run.version}</span>
        {running ? (
          <Tag size="sm" color="info" type="secondary">Идёт проверка · {doneChecks} из {totalChecks}</Tag>
        ) : (
          <Tag size="sm" color="neutral" type="secondary">Завершён{finishedMs !== undefined ? ` за ${formatDuration(finishedMs)}` : ''}</Tag>
        )}
        <span className="pf-muted" style={{ fontSize: 13 }}>Старт {formatTime(run.startedAt)}</span>
      </div>

      <div className="pf-live__services">
        {SERVICES.map((s) => {
          const p = run.progress.find((x) => x.service === s);
          return p ? <ServiceProgressCard key={s} progress={p} /> : null;
        })}
      </div>

      <div className="pf-live__body">
        <section className="pf-panel pf-live__panel">
          <h3 className="pf-live__panel-title">Проверки</h3>
          <ChecksGrid checks={run.checks} onCheckClick={onCheckClick} />
        </section>
        <section className="pf-panel pf-live__panel">
          <h3 className="pf-live__panel-title">{running && <span className="pf-live__pulse" />}Лента событий</h3>
          <Timeline items={run.timeline} />
        </section>
      </div>
    </div>
  );
}
